import Papa from 'papaparse';
import type * as XLSXTypes from 'xlsx';
import { RawRow, DatasetState } from '../types';
import { parseDateDeterministic, formatDateKey } from './calendarEngine';

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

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
  obj: Record<string, any>,
  prefix = ''
): Record<string, any> {
  const result: Record<string, any> = {};

  for (const key of Object.keys(obj)) {
    const val = obj[key];
    const prefixedKey = prefix ? `${prefix}_${key}` : key;

    if (val !== null && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
      const nested = flattenObjectSafely(val, prefixedKey);
      Object.assign(result, nested);
    } else if (Array.isArray(val)) {
      // If primitive array, join with comma; if object array, summarize or stringify cleanly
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

/**
 * Inspect an Excel workbook to extract all available sheets and preview dimensions.
 */
export async function inspectExcelWorkbook(file: File): Promise<{
  sheetNames: string[];
  sheetsRecordCounts: Record<string, number>;
  workbook: XLSXTypes.WorkBook;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const XLSX = await import('xlsx');
        const buffer = e.target?.result as ArrayBuffer;
        const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', cellDates: true });
        const sheetNames = workbook.SheetNames;
        const sheetsRecordCounts: Record<string, number> = {};

        sheetNames.forEach((name) => {
          const sheet = workbook.Sheets[name];
          const range = XLSX.utils.decode_range(sheet['!ref'] || 'A1:A1');
          sheetsRecordCounts[name] = Math.max(0, range.e.r - range.s.r);
        });

        resolve({ sheetNames, sheetsRecordCounts, workbook });
      } catch (err: any) {
        reject(new Error(`Failed to inspect Excel workbook: ${err?.message || 'Invalid format'}`));
      }
    };
    reader.onerror = () => reject(new Error(`Failed to read file: ${file.name}`));
    reader.readAsArrayBuffer(file);
  });
}

/**
 * Parse a specific sheet from an inspected workbook.
 */
export function parseExcelSheet(
  workbook: XLSXTypes.WorkBook,
  sheetName: string
): Promise<RawRow[]> {
  return import('xlsx').then((XLSX) => {
  const worksheet = workbook.Sheets[sheetName];
  if (!worksheet) {
    throw new Error(`Sheet "${sheetName}" not found in workbook.`);
  }

  // Use raw: false or cellDates: true to preserve dates and formatted values
  const rawData = XLSX.utils.sheet_to_json<Record<string, any>>(worksheet, {
    defval: null,
    raw: false,
    dateNF: 'yyyy-mm-dd',
  });

  return rawData.map((row) => {
    const cleanRow: RawRow = {};
    for (const k of Object.keys(row)) {
      const cleanKey = k.trim().replace(/^\uFEFF/, '');
      let val = row[k];

      // Check if value is Excel serial date or formatted date
      if (typeof val === 'string' && val.match(/^\d{4}-\d{2}-\d{2}$/)) {
        cleanRow[cleanKey] = val;
      } else if (typeof val === 'number' && val > 25000 && val < 65000 && cleanKey.toLowerCase().includes('date')) {
        const d = parseDateDeterministic(val);
        cleanRow[cleanKey] = d ? formatDateKey(d) : val;
      } else {
        cleanRow[cleanKey] = val;
      }
    }
    return cleanRow;
  });
  });
}

/**
 * Universal file ingestion parser:
 * Supports CSV, TSV, Semicolon CSV, multi-sheet Excel (.xlsx/.xls), and flat/nested JSON.
 */
export async function parseUploadedFile(
  file: File,
  targetSheetName?: string
): Promise<{ filename: string; rows: RawRow[]; sheetNames?: string[] }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error(`File exceeds the 50 MB client-side limit. Split it into smaller files or connect a server-side ingestion service.`);
  }

  const extension = file.name.toLowerCase();
  if (!['.xlsx', '.xls', '.json', '.csv', '.tsv'].some((suffix) => extension.endsWith(suffix))) {
    throw new Error('Unsupported file type. Upload a CSV, TSV, XLS, XLSX, or JSON file.');
  }
  const isExcel = extension.endsWith('.xlsx') || extension.endsWith('.xls');
  const isJson = extension.endsWith('.json');

  if (isExcel) {
    const { sheetNames, workbook } = await inspectExcelWorkbook(file);
    const chosenSheet = targetSheetName && sheetNames.includes(targetSheetName)
      ? targetSheetName
      : sheetNames[0];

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
          const parsed = JSON.parse(text);

          let rawArray: any[] = [];
          if (Array.isArray(parsed)) {
            rawArray = parsed;
          } else if (parsed && typeof parsed === 'object') {
            // Find first array property (e.g. data, items, rows, results)
            const arrayKey = Object.keys(parsed).find((k) => Array.isArray(parsed[k]));
            if (arrayKey) {
              rawArray = parsed[arrayKey];
            } else {
              rawArray = [parsed];
            }
          }

          if (!rawArray || rawArray.length === 0) {
            return reject(new Error(`JSON in ${file.name} contains no records.`));
          }

          const flattenedRows = rawArray.map((item) =>
            typeof item === 'object' && item !== null ? flattenObjectSafely(item) : { value: item }
          );

          resolve({ filename: file.name, rows: flattenedRows });
        } catch (err: any) {
          reject(new Error(`JSON Parsing Error in ${file.name}: ${err?.message || 'Invalid syntax'}`));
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
      // Strip UTF-8 BOM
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
            // Filter out completely empty rows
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

  // Canonicalize column names (lowercase mapping -> canonical display name)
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

      // Map each column of r to its canonical name
      const rowLowerMap = new Map<string, any>();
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
 * Fast O(N + M) hash join supporting Left, Inner, Right, and Full joins.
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

  // Build index for right dataset on joinKey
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
