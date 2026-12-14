import { DataQualityIssue, TransformationLogItem } from '../types';
import { canonicalRowHash, parseInternationalNumber } from './numberParser';
import { parseDateDeterministic } from './calendarEngine';

export function auditDataQuality(
  rawRows: Record<string, any>[]
): {
  issues: DataQualityIssue[];
  qualityReport: {
    rowCount: number;
    columnCount: number;
    duplicateRowCount: number;
    duplicateIdsCount: number;
    overallNullPct: number;
    criticalIssues: number;
    warnings: number;
    healthScore: string;
    completenessScore: number;
    uniquenessScore: number;
    validityScore: number;
  };
} {
  if (!rawRows || rawRows.length === 0) {
    return {
      issues: [],
      qualityReport: {
        rowCount: 0,
        columnCount: 0,
        duplicateRowCount: 0,
        duplicateIdsCount: 0,
        overallNullPct: 0,
        criticalIssues: 0,
        warnings: 0,
        healthScore: 'NO DATA',
        completenessScore: 0,
        uniquenessScore: 0,
        validityScore: 0,
      },
    };
  }

  const columns = Object.keys(rawRows[0]);
  const rowCount = rawRows.length;
  const issues: DataQualityIssue[] = [];

  // 1. Exact duplicate rows using canonical signature (counts every duplicate after first occurrence)
  const rowHashes = new Map<string, number>();
  let duplicateRowCount = 0;
  for (const row of rawRows) {
    const hash = canonicalRowHash(row);
    const count = rowHashes.get(hash) || 0;
    if (count >= 1) duplicateRowCount++;
    rowHashes.set(hash, count + 1);
  }

  if (duplicateRowCount > 0) {
    issues.push({
      id: 'issue-dup-rows',
      column: 'All Columns',
      type: 'DUPLICATE_ROW',
      severity: 'WARNING',
      affectedRowsCount: duplicateRowCount,
      description: `${duplicateRowCount} canonical duplicate records identified in dataset.`,
      recommendation: 'Review duplicates against the table grain; remove rows only when they are confirmed duplicates.',
    });
  }

  // 2. ID Columns check for duplicate keys (preserve numeric 0 as a valid ID; separate distinct key count from extra affected rows)
  let duplicateIdsCount = 0;
  let duplicateIdAffectedRowsCount = 0;
  const idColumns = columns.filter(
    (c) => c.toLowerCase().includes('id') || c.toLowerCase().endsWith('_key') || c.toLowerCase().includes('code')
  );

  for (const idCol of idColumns) {
    const seenCounts = new Map<string, number>();
    const dupes = new Set<string>();
    let extraAffectedRows = 0;
    for (const r of rawRows) {
      const rawVal = r[idCol];
      if (rawVal === null || rawVal === undefined) continue;
      const val = String(rawVal).trim();
      if (val !== '') {
        const prev = seenCounts.get(val) || 0;
        if (prev >= 1) {
          dupes.add(val);
          extraAffectedRows++;
        }
        seenCounts.set(val, prev + 1);
      }
    }
    if (dupes.size > 0) {
      duplicateIdsCount += dupes.size;
      duplicateIdAffectedRowsCount += extraAffectedRows;
      issues.push({
        id: `issue-dupe-id-${idCol}`,
        column: idCol,
        type: 'DUPLICATE_ID',
        severity: 'CRITICAL',
        affectedRowsCount: extraAffectedRows,
        description: `Column "${idCol}" contains ${dupes.size} duplicated identifier value(s) affecting ${extraAffectedRows} extra record(s).`,
        recommendation: 'Verify if the table grain is at line-item level (e.g. Order ID + Line Item) rather than single header.',
        sampleProblemValues: Array.from(dupes).slice(0, 4),
      });
    }
  }

  // 3. Column-specific audits (Whitespace, Casing, Mixed Types, Negatives, Dates)
  const totalCells = rowCount * columns.length;
  let totalNulls = 0;

  for (const col of columns) {
    let whitespaceCount = 0;
    let mixedCurrencyCount = 0;
    let negativeMeasureCount = 0;
    let invalidDatesCount = 0;
    const casingMap = new Map<string, Set<string>>();

    const isDateCol =
      col.toLowerCase().includes('date') ||
      col.toLowerCase().includes('time') ||
      col.toLowerCase().endsWith('_dt');

    const isMeasureCol =
      col.toLowerCase().includes('sales') ||
      col.toLowerCase().includes('revenue') ||
      col.toLowerCase().includes('price') ||
      col.toLowerCase().includes('quantity') ||
      col.toLowerCase().includes('amount');

    for (const r of rawRows) {
      const val = r[col];
      if (val === null || val === undefined || String(val).trim() === '') {
        totalNulls++;
        continue;
      }

      const strVal = String(val);
      if (strVal !== strVal.trim()) {
        whitespaceCount++;
      }

      if (isDateCol) {
        const d = parseDateDeterministic(val);
        if (!d) invalidDatesCount++;
      }

      if (typeof val === 'string' && (val.includes('$') || val.includes('€') || val.includes('£') || val.includes('₹') || val.includes('%'))) {
        mixedCurrencyCount++;
      }

      if (isMeasureCol) {
        const numRes = parseInternationalNumber(val);
        if (numRes.isValid && numRes.value < 0) {
          negativeMeasureCount++;
        }
      }

      if (isNaN(Number(strVal)) && strVal.length < 50 && !strVal.includes('@')) {
        const lower = strVal.toLowerCase();
        if (!casingMap.has(lower)) casingMap.set(lower, new Set());
        casingMap.get(lower)!.add(strVal);
      }
    }

    if (whitespaceCount > 0) {
      issues.push({
        id: `issue-ws-${col}`,
        column: col,
        type: 'WHITESPACE',
        severity: 'INFO',
        affectedRowsCount: whitespaceCount,
        description: `Column "${col}" has ${whitespaceCount} rows with leading/trailing whitespace.`,
        recommendation: 'Trim extraneous whitespace to prevent key-mismatch in joins and grouping.',
      });
    }

    if (invalidDatesCount > 0) {
      issues.push({
        id: `issue-date-${col}`,
        column: col,
        type: 'INVALID_DATE',
        severity: 'CRITICAL',
        affectedRowsCount: invalidDatesCount,
        description: `Column "${col}" contains ${invalidDatesCount} unparseable temporal values.`,
        recommendation: 'Standardize date formatting to ISO (YYYY-MM-DD) for time intelligence.',
      });
    }

    if (mixedCurrencyCount > 0) {
      issues.push({
        id: `issue-currency-${col}`,
        column: col,
        type: 'MIXED_TYPE',
        severity: 'WARNING',
        affectedRowsCount: mixedCurrencyCount,
        description: `Column "${col}" contains raw currency or percentage symbols stored as text strings.`,
        recommendation: 'Cast to typed numeric floats for mathematical and DAX aggregations.',
      });
    }

    if (negativeMeasureCount > 0) {
      issues.push({
        id: `issue-neg-${col}`,
        column: col,
        type: 'NEGATIVE_MEASURE',
        severity: 'WARNING',
        affectedRowsCount: negativeMeasureCount,
        description: `Column "${col}" contains ${negativeMeasureCount} negative values.`,
        recommendation: 'Confirm whether negative values represent refunds, discounts, or data anomalies.',
      });
    }

    let casingIssuesCount = 0;
    casingMap.forEach((variants) => {
      if (variants.size > 1) casingIssuesCount += variants.size;
    });

    if (casingIssuesCount > 0) {
      issues.push({
        id: `issue-casing-${col}`,
        column: col,
        type: 'CASING',
        severity: 'INFO',
        affectedRowsCount: casingIssuesCount,
        description: `Column "${col}" exhibits inconsistent casing variations (e.g., "tech" vs "Tech").`,
        recommendation: 'Normalize to Title Case for clean categorical filtering and visual grouping.',
      });
    }
  }

  const overallNullPct = Number(((totalNulls / Math.max(1, totalCells)) * 100).toFixed(1));
  const criticalIssues = issues.filter((i) => i.severity === 'CRITICAL').length;
  const warnings = issues.filter((i) => i.severity === 'WARNING').length;

  const completenessScore = Math.max(0, Math.round(100 - overallNullPct));
  const uniquenessScore = Math.max(
    0,
    Math.round(100 - ((duplicateRowCount + duplicateIdAffectedRowsCount) / Math.max(1, rowCount)) * 100)
  );
  const validityScore = Math.max(0, Math.round(100 - (criticalIssues * 15 + warnings * 5)));

  let healthScore = 'EXCELLENT';
  if (criticalIssues > 0 || overallNullPct > 15 || validityScore < 70) {
    healthScore = 'REVIEW REQUIRED';
  } else if (warnings > 2 || overallNullPct > 5 || validityScore < 85) {
    healthScore = 'ACCEPTABLE';
  }

  return {
    issues,
    qualityReport: {
      rowCount,
      columnCount: columns.length,
      duplicateRowCount,
      duplicateIdsCount,
      overallNullPct,
      criticalIssues,
      warnings,
      healthScore,
      completenessScore,
      uniquenessScore,
      validityScore,
    },
  };
}

function toTitleCase(str: string): string {
  return str.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase());
}

export function cleanDataset(
  rawRows: Record<string, any>[],
  options?: {
    removeDuplicateRows?: boolean;
    removeDuplicateKeys?: boolean;
    keyColumn?: string;
  }
): {
  cleanedRows: Record<string, any>[];
  transformationLog: TransformationLogItem[];
  duplicatesRemovedCount: number;
} {
  if (!rawRows || rawRows.length === 0) {
    return { cleanedRows: [], transformationLog: [], duplicatesRemovedCount: 0 };
  }

  const columns = Object.keys(rawRows[0]);
  const transformationLog: TransformationLogItem[] = [];
  const cleanedRows: Record<string, any>[] = [];

  const resolvedKeyColumn =
    options?.keyColumn ||
    (options?.removeDuplicateKeys
      ? columns.find(
          (c) =>
            c.toLowerCase().includes('id') ||
            c.toLowerCase().endsWith('_key') ||
            c.toLowerCase().includes('code')
        )
      : undefined);

  const actualKeyCol = resolvedKeyColumn
    ? columns.find((c) => c.toLowerCase() === resolvedKeyColumn.toLowerCase()) || resolvedKeyColumn
    : undefined;

  const whitespaceTrimmedByCol = new Map<string, number>();
  const currencySanitizedByCol = new Map<string, number>();
  const casingNormalizedByCol = new Map<string, number>();
  let duplicateRowsCount = 0;
  let duplicateKeysCount = 0;

  const seenSignatures = new Set<string>();
  const seenKeys = new Set<string>();

  // Casing normalization pre-pass
  const columnCasingVariants = new Map<string, Map<string, string>>();
  for (const col of columns) {
    const variantMap = new Map<string, Set<string>>();
    for (const r of rawRows) {
      const v = String(r[col] || '').trim();
      if (v && isNaN(Number(v)) && !v.includes('@') && v.length < 50) {
        const lower = v.toLowerCase();
        if (!variantMap.has(lower)) variantMap.set(lower, new Set());
        variantMap.get(lower)!.add(v);
      }
    }
    const resolvedNorms = new Map<string, string>();
    variantMap.forEach((variants, lower) => {
      if (variants.size > 1) {
        resolvedNorms.set(lower, toTitleCase(lower));
      }
    });
    if (resolvedNorms.size > 0) {
      columnCasingVariants.set(col, resolvedNorms);
    }
  }

  for (const row of rawRows) {
    // Check if entire row is empty
    const values = Object.values(row);
    const isAllEmpty = values.every((v) => v === null || v === undefined || String(v).trim() === '');
    if (isAllEmpty) continue;

    const cleanedRow: Record<string, any> = {};

    for (const col of columns) {
      let val = row[col];

      if (val === null || val === undefined) {
        cleanedRow[col] = null;
        continue;
      }

      let strVal = String(val);

      // 1. Whitespace trim
      if (strVal !== strVal.trim()) {
        whitespaceTrimmedByCol.set(col, (whitespaceTrimmedByCol.get(col) || 0) + 1);
        strVal = strVal.trim();
      }

      // 2. Casing normalization
      const variantNorms = columnCasingVariants.get(col);
      if (variantNorms) {
        const lower = strVal.toLowerCase();
        if (variantNorms.has(lower)) {
          const normalized = variantNorms.get(lower)!;
          if (strVal !== normalized) {
            casingNormalizedByCol.set(col, (casingNormalizedByCol.get(col) || 0) + 1);
            strVal = normalized;
          }
        }
      }

      // 3. International numeric & currency parsing
      const isIdOrCode =
        col.toLowerCase().includes('id') ||
        col.toLowerCase().includes('zip') ||
        col.toLowerCase().includes('code') ||
        col.toLowerCase().includes('phone');

      if (!isIdOrCode) {
        const numRes = parseInternationalNumber(strVal);
        if (numRes.isValid && (numRes.isCurrency || numRes.isPercentage || typeof val === 'string')) {
          if (numRes.isCurrency || numRes.isPercentage) {
            currencySanitizedByCol.set(col, (currencySanitizedByCol.get(col) || 0) + 1);
          }
          cleanedRow[col] = numRes.value;
          continue;
        }
      }

      cleanedRow[col] = strVal;
    }

    // 4. Exact duplicate row elimination via canonical hash
    // Identical transaction lines can be legitimate. Preserve them unless a
    // caller explicitly requests deletion; the quality audit still reports them.
    if (options?.removeDuplicateRows === true) {
      const rowSig = canonicalRowHash(cleanedRow);
      if (seenSignatures.has(rowSig)) {
        duplicateRowsCount++;
        continue;
      }
      seenSignatures.add(rowSig);
    }

    // 5. Optional primary key deduplication
    if (options?.removeDuplicateKeys && actualKeyCol) {
      const rawVal = cleanedRow[actualKeyCol];
      if (rawVal !== null && rawVal !== undefined) {
        const keyVal = String(rawVal).trim();
        if (keyVal !== '') {
          if (seenKeys.has(keyVal)) {
            duplicateKeysCount++;
            continue;
          }
          seenKeys.add(keyVal);
        }
      }
    }

    cleanedRows.push(cleanedRow);
  }

  // Populate Transformation Log
  if (duplicateRowsCount > 0) {
    transformationLog.push({
      id: 'tf-dedup-rows',
      timestamp: new Date().toLocaleTimeString(),
      column: 'All Columns',
      transformation: `Purged ${duplicateRowsCount} canonical duplicate records`,
      rowsAffected: duplicateRowsCount,
      reason: 'Eliminated redundant records to prevent duplicate counting in revenue, volume, and metrics',
      risk: 'Low',
      applied: true,
    });
  }

  if (duplicateKeysCount > 0 && actualKeyCol) {
    transformationLog.push({
      id: 'tf-dedup-keys',
      timestamp: new Date().toLocaleTimeString(),
      column: actualKeyCol,
      transformation: `Deduplicated ${duplicateKeysCount} duplicate key records`,
      rowsAffected: duplicateKeysCount,
      reason: `Retained earliest transaction record for unique identifier in [${actualKeyCol}]`,
      risk: 'Medium',
      applied: true,
    });
  }

  whitespaceTrimmedByCol.forEach((count, col) => {
    transformationLog.push({
      id: `tf-ws-${col}`,
      timestamp: new Date().toLocaleTimeString(),
      column: col,
      transformation: `Trimmed whitespace in ${count} cells`,
      rowsAffected: count,
      reason: 'Sanitized trailing and leading whitespace to prevent grouping and join collisions',
      risk: 'Low',
      applied: true,
    });
  });

  currencySanitizedByCol.forEach((count, col) => {
    transformationLog.push({
      id: `tf-curr-${col}`,
      timestamp: new Date().toLocaleTimeString(),
      column: col,
      transformation: `Sanitized currency/percent format in ${count} cells`,
      rowsAffected: count,
      reason: 'Cast formatted strings to typed numeric floats for mathematical integrity',
      risk: 'Low',
      applied: true,
    });
  });

  casingNormalizedByCol.forEach((count, col) => {
    transformationLog.push({
      id: `tf-case-${col}`,
      timestamp: new Date().toLocaleTimeString(),
      column: col,
      transformation: `Standardized Title Case in ${count} records`,
      rowsAffected: count,
      reason: 'Normalized inconsistent casing variations to standard Title Case representation',
      risk: 'Low',
      applied: true,
    });
  });

  return {
    cleanedRows,
    transformationLog,
    duplicatesRemovedCount: duplicateRowsCount + duplicateKeysCount,
  };
}

export function purgeDuplicates(
  rows: Record<string, any>[],
  mode: 'exact' | 'primaryKey' = 'exact',
  keyColumn?: string
): { deduplicatedRows: Record<string, any>[]; removedCount: number } {
  if (!rows || rows.length === 0) return { deduplicatedRows: [], removedCount: 0 };

  const deduplicatedRows: Record<string, any>[] = [];
  const seenSignatures = new Set<string>();
  const seenKeys = new Set<string>();
  let removedCount = 0;

  for (const r of rows) {
    if (mode === 'primaryKey' && keyColumn) {
      const rawKey = r[keyColumn];
      const k = rawKey === null || rawKey === undefined ? '' : String(rawKey).trim();
      if (k !== '') {
        if (seenKeys.has(k)) {
          removedCount++;
          continue;
        }
        seenKeys.add(k);
      }
    } else {
      const sig = canonicalRowHash(r);
      if (seenSignatures.has(sig)) {
        removedCount++;
        continue;
      }
      seenSignatures.add(sig);
    }
    deduplicatedRows.push(r);
  }

  return { deduplicatedRows, removedCount };
}
