import Papa from 'papaparse';
import type { Sheet, SheetData } from 'read-excel-file/browser';
import { RawRow, DatasetState } from '../types';
import { parseDateDeterministic, formatDateKey } from './calendarEngine';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export interface ExcelWorkbookHandle {
  sheetNames: string[];
  sheetsByName: Record<string, SheetData>;
}

export interface ExcelWorkbookInfo {
  filename: string;
  sheetNames: string[];
  activeSheet: string;
  rows: RawRow[];
}

/**
 * Recursively flatten nested JSON objects safely into clean underscore-delimited column keys.
 * Never converts objects into "[object Object]".
 */
export function flattenObjectSafely(
  obj: Record<string, unknown>,
  prefix = ''
): Record<string, unknown> {
  const result: Record<string, unknown> = {};

  for (const key of Object.keys(obj)) {
    const val = obj[key];
    const prefixedKey = prefix ? `${prefix}_${key}` : key;

    if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const nested = flattenObjectSafely(val as Record<string, unknown>, prefixedKey);
      Object.assign(result, nested);
    } else if (Array.isArray(val)) {
      if (val.length > 0 && typeof val[0] === 'object') {
        result[prefixedKey] = JSON.stringify(val);
      } else {
        result[prefixedKey] = val.join(', ');
      }
    } else {
      result[prefixedKey] = val;
    }
  }

  return result;
}

function normalizeExcelCellValue(val: unknown, colName: string): unknown {
  if (val === null || val === undefined) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return formatDateKey(val);
  }
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  if (typeof val === 'number' && val > 25000 && val < 65000 && colName.toLowerCase().includes('date')) {
    const d = parseDateDeterministic(val);
    return d ? formatDateKey(d) : val;
  }
  return val;
}

/**
 * Inspect an Excel (.xlsx) workbook to extract all available sheets and row counts.
 */
export async function inspectExcelWorkbook(file: File): Promise<{
  sheetNames: string[];
  sheetsRecordCounts: Record<string, number>;
  workbook: ExcelWorkbookHandle;
}> {
  if (file.name.toLowerCase().endsWith('.xls')) {
    throw new Error(
      'Legacy binary .xls files are no longer supported for security reasons. Please re-save as .xlsx or .csv.'
    );
  }

  try {
    const { default: readXlsxFile } = await import('read-excel-file/browser');
    const sheets: Sheet[] = await readXlsxFile(file);
    const sheetNames: string[] = [];
    const sheetsRecordCounts: Record<string, number> = {};
    const sheetsByName: Record<string, SheetData> = {};

    for (const s of sheets) {
      sheetNames.push(s.sheet);
      sheetsByName[s.sheet] = s.data;
      sheetsRecordCounts[s.sheet] = Math.max(0, s.data.length - 1);
    }

    return {
      sheetNames,
      sheetsRecordCounts,
      workbook: { sheetNames, sheetsByName },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid format';
    throw new Error(`Failed to inspect Excel workbook: ${msg}`);
  }
}

/**
 * Parse a specific sheet from an inspected .xlsx workbook.
 */
export async function parseExcelSheet(
  workbook: ExcelWorkbookHandle,
  sheetName: string
): Promise<RawRow[]> {
  const grid = workbook.sheetsByName[sheetName];
  if (!grid) {
    throw new Error(`Sheet "${sheetName}" not found in workbook.`);
  }
  if (grid.length < 2) {
    return [];
  }

  const rawHeaders = grid[0];
  const headers: string[] = rawHeaders.map((cell: unknown, idx: number) => {
    const clean = cell === null || cell === undefined ? '' : String(cell).trim().replace(/^\uFEFF/, '');
    return clean || `Column_${idx + 1}`;
  });

  const result: RawRow[] = [];
  for (let r = 1; r < grid.length; r++) {
    const rowCells = grid[r];
    if (!rowCells || rowCells.every((v: unknown) => v === null || v === undefined || String(v).trim() === '')) {
      continue;
    }
    const cleanRow: RawRow = {};
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      cleanRow[colName] = normalizeExcelCellValue(rowCells[c], colName);
    }
    result.push(cleanRow);
  }

  return result;
}

/**
 * Universal file ingestion parser:
 * Supports CSV, TSV, Semicolon CSV, multi-sheet Excel (.xlsx), and flat/nested JSON.
 */
export async function parseUploadedFile(
  file: File,
  targetSheetName?: string
): Promise<{ filename: string; rows: RawRow[]; sheetNames?: string[] }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(
      'File exceeds the 50 MB client-side limit. Split it into smaller files or connect a server-side ingestion service.'
    );
  }

  const extension = file.name.toLowerCase();
  if (extension.endsWith('.xls')) {
    throw new Error(
      'Legacy binary .xls files are not supported. Save the workbook as .xlsx or export as .csv and try again.'
    );
  }
  if (!['.xlsx', '.json', '.csv', '.tsv'].some((suffix) => extension.endsWith(suffix))) {
    throw new Error('Unsupported file type. Upload a CSV, TSV, XLSX, or JSON file.');
  }
  const isExcel = extension.endsWith('.xlsx');
  const isJson = extension.endsWith('.json');

  if (isExcel) {
    const { sheetNames, workbook } = await inspectExcelWorkbook(file);
    const chosenSheet =
      targetSheetName && sheetNames.includes(targetSheetName) ? targetSheetName : sheetNames[0];

    if (!chosenSheet) {
      throw new Error(`Excel file ${file.name} contains no readable sheets.`);
    }

    const rows = await parseExcelSheet(workbook, chosenSheet);
    if (!rows || rows.length === 0) {
      throw new Error(`Sheet "${chosenSheet}" in ${file.name} contains zero records.`);
    }

    return {
      filename: sheetNames.length > 1 ? `${file.name} (${chosenSheet})` : file.name,
      rows,
      sheetNames,
    };
  }

  if (isJson) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const text = e.target?.result as string;
          const parsed: unknown = JSON.parse(text);

          let rawArray: unknown[] = [];
          if (Array.isArray(parsed)) {
            rawArray = parsed;
          } else if (parsed && typeof parsed === 'object') {
            const record = parsed as Record<string, unknown>;
            const arrayKey = Object.keys(record).find((k) => Array.isArray(record[k]));
            if (arrayKey && Array.isArray(record[arrayKey])) {
              rawArray = record[arrayKey] as unknown[];
            } else {
              rawArray = [record];
            }
          }

          if (!rawArray || rawArray.length === 0) {
            return reject(new Error(`JSON in ${file.name} contains no records.`));
          }

          const flattenedRows: RawRow[] = rawArray.map((item) =>
            typeof item === 'object' && item !== null
              ? (flattenObjectSafely(item as Record<string, unknown>) as RawRow)
              : { value: item }
          );

          resolve({ filename: file.name, rows: flattenedRows });
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Invalid syntax';
          reject(new Error(`JSON Parsing Error in ${file.name}: ${msg}`));
        }
      };
      reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
      reader.readAsText(file);
    });
  }

  // Default: CSV / TSV / Semicolon Delimited via PapaParse
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      let text = (e.target?.result as string) || '';
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.substring(1);
      }

      if (!text.trim()) {
        return reject(new Error(`Empty CSV file: ${file.name}`));
      }

      Papa.parse(text, {
        header: true,
        dynamicTyping: true,
        skipEmptyLines: 'greedy',
        transformHeader: (h: string) => h.trim().replace(/^\uFEFF/, ''),
        complete: (results: Papa.ParseResult<RawRow>) => {
          if (results.data && results.data.length > 0) {
            const validRows = results.data.filter((r) => {
              return Object.values(r).some((v) => v !== null && v !== undefined && String(v).trim() !== '');
            });
            resolve({ filename: file.name, rows: validRows });
          } else {
            reject(new Error(`CSV file ${file.name} contains zero parsed records.`));
          }
        },
        error: (err: Error) => {
          reject(new Error(`CSV Parsing Error in ${file.name}: ${err.message}`));
        },
      });
    };
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.readAsText(file);
  });
}

/**
 * Union / Append (Stack Rows):
 * Merges multiple datasets into a single consolidated table.
 * Uses case-insensitive column matching and preserves provenance in `_source_file`.
 */
export function unionDatasets(
  selectedDatasets: DatasetState[],
  outputName?: string
): { filename: string; rows: RawRow[]; sourceFiles: string[] } {
  if (!selectedDatasets || selectedDatasets.length === 0) {
    throw new Error('At least one dataset must be selected for union.');
  }

  const sourceFiles = selectedDatasets.map((d) => d.filename);
  const defaultName =
    outputName && outputName.trim()
      ? outputName.trim()
      : `Merged_Union (${sourceFiles.slice(0, 2).join(' + ')}${sourceFiles.length > 2 ? ` + ${sourceFiles.length - 2} more` : ''})`;

  const canonicalColMap = new Map<string, string>();
  canonicalColMap.set('_source_file', '_source_file');

  selectedDatasets.forEach((d) => {
    d.rawRows.forEach((r) => {
      Object.keys(r).forEach((k) => {
        const lower = k.trim().toLowerCase();
        if (!canonicalColMap.has(lower)) {
          canonicalColMap.set(lower, k.trim());
        }
      });
    });
  });

  const mergedRows: RawRow[] = [];

  selectedDatasets.forEach((d) => {
    d.rawRows.forEach((r) => {
      const rowCopy: RawRow = { _source_file: d.filename };

      const rowLowerMap = new Map<string, unknown>();
      Object.keys(r).forEach((k) => {
        rowLowerMap.set(k.trim().toLowerCase(), r[k]);
      });

      canonicalColMap.forEach((canonicalName, lowerKey) => {
        if (lowerKey !== '_source_file') {
          rowCopy[canonicalName] = rowLowerMap.has(lowerKey) ? rowLowerMap.get(lowerKey) : null;
        }
      });

      mergedRows.push(rowCopy);
    });
  });

  return {
    filename: defaultName,
    rows: mergedRows,
    sourceFiles,
  };
}

/**
 * Relational Join (Indexed Hash Join on Key):
 * Fast O(N + M) hash join supporting Left, Inner, and Full joins.
 * Normalizes join keys and detects many-to-many row multiplication risks.
 */
export function joinDatasets(
  leftDataset: DatasetState,
  rightDataset: DatasetState,
  joinKey: string,
  joinType: 'left' | 'inner' | 'full' = 'left',
  outputName?: string
): { filename: string; rows: RawRow[]; sourceFiles: string[]; warning?: string } {
  const leftRows = leftDataset.rawRows;
  const rightRows = rightDataset.rawRows;
  const sourceFiles = [leftDataset.filename, rightDataset.filename];

  const defaultName =
    outputName && outputName.trim()
      ? outputName.trim()
      : `Joined (${leftDataset.filename} + ${rightDataset.filename} on ${joinKey})`;

  const rightIndex = new Map<string, RawRow[]>();
  let maxRightBucketSize = 0;

  rightRows.forEach((r) => {
    const rawVal = r[joinKey];
    if (rawVal !== undefined && rawVal !== null) {
      const key = String(rawVal).trim().toLowerCase();
      const existing = rightIndex.get(key) || [];
      existing.push(r);
      if (existing.length > maxRightBucketSize) maxRightBucketSize = existing.length;
      rightIndex.set(key, existing);
    }
  });

  let warning: string | undefined;
  if (maxRightBucketSize > 1) {
    warning = `Many-to-many join detected: Join key "${joinKey}" matches multiple rows in the right table (up to ${maxRightBucketSize} matches per key). Row counts may multiply.`;
  }

  const rightMatchedKeys = new Set<string>();
  const mergedRows: RawRow[] = [];

  const leftKeys = new Set(leftRows.length > 0 ? Object.keys(leftRows[0]) : []);
  const rightKeys = rightRows.length > 0 ? Object.keys(rightRows[0]) : [];

  leftRows.forEach((lRow) => {
    const rawKey = lRow[joinKey];
    const key = rawKey !== undefined && rawKey !== null ? String(rawKey).trim().toLowerCase() : '';
    const matches = key ? rightIndex.get(key) : undefined;

    if (matches && matches.length > 0) {
      rightMatchedKeys.add(key);
      matches.forEach((rRow) => {
        const combined: RawRow = { ...lRow };
        rightKeys.forEach((rk) => {
          if (rk !== joinKey) {
            const targetColName = leftKeys.has(rk) ? `Right_${rk}` : rk;
            combined[targetColName] = rRow[rk];
          }
        });
        mergedRows.push(combined);
      });
    } else if (joinType === 'left' || joinType === 'full') {
      const combined: RawRow = { ...lRow };
      rightKeys.forEach((rk) => {
        if (rk !== joinKey) {
          const targetColName = leftKeys.has(rk) ? `Right_${rk}` : rk;
          combined[targetColName] = null;
        }
      });
      mergedRows.push(combined);
    }
  });

  if (joinType === 'full') {
    rightRows.forEach((rRow) => {
      const rawKey = rRow[joinKey];
      const key = rawKey !== undefined && rawKey !== null ? String(rawKey).trim().toLowerCase() : '';
      if (!key || !rightMatchedKeys.has(key)) {
        const combined: RawRow = {};
        leftKeys.forEach((lk) => {
          combined[lk] = lk === joinKey ? rRow[joinKey] : null;
        });
        rightKeys.forEach((rk) => {
          if (rk !== joinKey) {
            const targetColName = leftKeys.has(rk) ? `Right_${rk}` : rk;
            combined[targetColName] = rRow[rk];
          }
        });
        mergedRows.push(combined);
      }
    });
  }

  return {
    filename: defaultName,
    rows: mergedRows,
    sourceFiles,
    warning,
  };
}
