import type { DatasetState, RawRow } from '../../types';
import type { AggregationType } from '../../components/dashboard/types';
import { parseInternationalNumber, detectColumnCurrencies } from '../numberParser';
import { parseDateDeterministic } from '../calendarEngine';

export type SemanticRole =
  | 'date'
  | 'measure'
  | 'ratio'
  | 'currency'
  | 'id'
  | 'dimension'
  | 'entity'
  | 'status'
  | 'text';

export interface SemanticColumn {
  name: string;
  label: string;
  role: SemanticRole;
  confidence: number; // 0..1
  inferredType: 'number' | 'string' | 'date' | 'boolean';
  nullCount: number;
  nullPct: number;
  uniqueCount: number;
  validNumericCount: number;
  validDateCount: number;
  avgLabelLength: number;
  hasNegativeValues: boolean;
  minNumeric?: number;
  maxNumeric?: number;
  isAdditive: boolean;
  defaultAggregation: AggregationType;
  currencyCode?: string;
  currencySymbol?: string;
  hasMixedCurrencies?: boolean;
  currencies?: string[];
  unit?: string;
  percentScale?: 'ratio' | 'points';
  financialNameWithoutCurrency: boolean;
  reason: string;
}

export interface SemanticMappingOverride {
  primaryDateCol?: string;
  primaryEntityCol?: string;
  primaryMeasureCol?: string;
  secondaryMeasureCol?: string;
  currencyCodeByCol?: Record<string, string>;
}

export interface DatasetSemanticProfile {
  datasetId: string;
  filename: string;
  rowCount: number;
  columnCount: number;
  completenessPct: number;
  primaryDateCol?: string;
  primaryEntityCol?: string;
  primaryMeasureCol?: string;
  secondaryMeasureCol?: string;
  columns: SemanticColumn[];
  measureCols: string[];
  additiveMeasureCols: string[];
  dimensionCols: string[];
  dateCols: string[];
  idCols: string[];
  warnings: string[];
  currencyNotice?: string;
}

/**
 * Consistent numeric parser backed by parseInternationalNumber().
 * Never silently converts blank or invalid values into 0.
 */
export function parseNumericOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'boolean') return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? (Object.is(value, -0) ? 0 : value) : null;
  }
  const str = String(value).trim();
  if (!str) return null;
  const parsed = parseInternationalNumber(str);
  return parsed.isValid && Number.isFinite(parsed.value) ? parsed.value : null;
}

export function prettifyFieldName(col: string): string {
  if (!col) return '';
  if (col === '__RECORD_COUNT__') return 'Record Count';
  return col
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

const CURRENCY_PATTERNS: { regex: RegExp; code: string; symbol: string }[] = [
  { regex: /(?:^|[^a-z])(usd|us_dollar|dollars?)(?:$|[^a-z])|\$/i, code: 'USD', symbol: '$' },
  { regex: /(?:^|[^a-z])(eur|euros?)(?:$|[^a-z])|€/i, code: 'EUR', symbol: '€' },
  { regex: /(?:^|[^a-z])(gbp|pounds?|sterling)(?:$|[^a-z])|£/i, code: 'GBP', symbol: '£' },
  { regex: /(?:^|[^a-z])(inr|rupees?)(?:$|[^a-z])|₹/i, code: 'INR', symbol: '₹' },
  { regex: /(?:^|[^a-z])(jpy|yen)(?:$|[^a-z])|¥/i, code: 'JPY', symbol: '¥' },
  { regex: /(?:^|[^a-z])(cad)(?:$|[^a-z])/i, code: 'CAD', symbol: 'CA$' },
  { regex: /(?:^|[^a-z])(aud)(?:$|[^a-z])/i, code: 'AUD', symbol: 'A$' },
  { regex: /(?:^|[^a-z])(chf)(?:$|[^a-z])/i, code: 'CHF', symbol: 'CHF ' },
];

const FINANCIAL_NAME_REGEX =
  /(?:^|[^a-z])(revenue|sales|profit|cost|price|amount|budget|spend|arr|mrr|gmv|income|expense|margin_amt|ebitda|salary|payroll|invoice|fare)(?:$|[^a-z])/i;

const ID_NAME_REGEX =
  /(?:^|[_-\s])(id|uuid|guid|sku|code|zip|zipcode|postal|postcode|phone|mobile|ssn|ein|iban|account_no|order_no|invoice_no|tracking|ref_no|serial)(?:$|[_-\s])|Id$/;

const RATIO_NAME_REGEX =
  /(?:^|[^a-z])(rate|ratio|pct|percent|percentage|margin|yield|ctr|cvr|roas|roi|score|rating|nps|csat|index|share|avg|average|mean|median|occupancy|utilization|load_factor|conversion|retention|churn|bounce|discount_pct)(?:$|[^a-z])/i;

const STATUS_NAME_REGEX =
  /(?:^|[^a-z])(status|state|stage|tier|priority|severity|grade|outcome|result|flag|phase)(?:$|[^a-z])/i;

const ENTITY_NAME_REGEX =
  /(?:^|[^a-z])(airline|carrier|brand|company|vendor|supplier|product|category|segment|department|region|country|market|channel|store|branch|customer|client|team|account|division|line|model)(?:$|[^a-z])/i;

const DATE_NAME_REGEX =
  /(?:^|[^a-z])(date|day|month|quarter|period|timestamp|created_at|updated_at|ordered_at|order_date|ship_date|invoice_date|time|dt)(?:$|[^a-z])/i;

/**
 * Extracts currency ONLY from explicit column metadata (USD/EUR/$/€) or explicit currency
 * symbols observed in raw values. NEVER guesses `$` from generic words like "revenue" or "sales".
 */
export function detectExplicitCurrency(
  colName: string,
  sampleValues: unknown[] = [],
  overrideCode?: string
): { currencyCode?: string; currencySymbol?: string; financialNameWithoutCurrency: boolean } {
  if (overrideCode) {
    const match = CURRENCY_PATTERNS.find((p) => p.code === overrideCode.toUpperCase());
    if (match) {
      return {
        currencyCode: match.code,
        currencySymbol: match.symbol,
        financialNameWithoutCurrency: false,
      };
    }
  }

  for (const pattern of CURRENCY_PATTERNS) {
    if (pattern.regex.test(colName)) {
      return {
        currencyCode: pattern.code,
        currencySymbol: pattern.symbol,
        financialNameWithoutCurrency: false,
      };
    }
  }

  for (const sample of sampleValues.slice(0, 40)) {
    if (typeof sample !== 'string') continue;
    const trimmed = sample.trim();
    if (!trimmed) continue;
    if (trimmed.includes('₹')) return { currencyCode: 'INR', currencySymbol: '₹', financialNameWithoutCurrency: false };
    if (trimmed.includes('€')) return { currencyCode: 'EUR', currencySymbol: '€', financialNameWithoutCurrency: false };
    if (trimmed.includes('£')) return { currencyCode: 'GBP', currencySymbol: '£', financialNameWithoutCurrency: false };
    if (trimmed.includes('¥')) return { currencyCode: 'JPY', currencySymbol: '¥', financialNameWithoutCurrency: false };
    if (trimmed.includes('$')) return { currencyCode: 'USD', currencySymbol: '$', financialNameWithoutCurrency: false };
  }

  return {
    financialNameWithoutCurrency: FINANCIAL_NAME_REGEX.test(colName),
  };
}

function detectExplicitUnit(colName: string): string | undefined {
  const lower = colName.toLowerCase();
  if (/(?:^|[^a-z])(pct|percent|percentage)(?:$|[^a-z])|%/.test(lower)) return '%';
  if (/(?:^|[^a-z])(kg|kilograms?)(?:$|[^a-z])/.test(lower)) return 'kg';
  if (/(?:^|[^a-z])(lbs?|pounds?)(?:$|[^a-z])/.test(lower)) return 'lb';
  if (/(?:^|[^a-z])(hrs?|hours?)(?:$|[^a-z])/.test(lower)) return 'hrs';
  if (/(?:^|[^a-z])(mins?|minutes?)(?:$|[^a-z])/.test(lower)) return 'min';
  if (/(?:^|[^a-z])(secs?|seconds?)(?:$|[^a-z])/.test(lower)) return 's';
  if (/(?:^|[^a-z])(ms|milliseconds?)(?:$|[^a-z])/.test(lower)) return 'ms';
  if (/(?:^|[^a-z])(km|kilometers?)(?:$|[^a-z])/.test(lower)) return 'km';
  if (/(?:^|[^a-z])(miles?)(?:$|[^a-z])/.test(lower)) return 'mi';
  if (/(?:^|[^a-z])(co2|tons?|tonnes?)(?:$|[^a-z])/.test(lower)) return 't';
  return undefined;
}

/**
 * Builds a deterministic, confidence-scored semantic profile for any uploaded dataset.
 * Shared across Infographic, Overview, Editor, AI Planner, and Presentation views.
 */
export function buildDatasetSemanticProfile(
  dataset: Pick<DatasetState, 'filename' | 'cleanedRows' | 'columnProfiles'> & { id?: string },
  overrides?: SemanticMappingOverride
): DatasetSemanticProfile {
  const rows: RawRow[] = Array.isArray(dataset.cleanedRows) ? dataset.cleanedRows : [];
  const rowCount = rows.length;
  const profileMap = new Map((dataset.columnProfiles || []).map((p) => [p.name, p]));
  const columnNames =
    dataset.columnProfiles && dataset.columnProfiles.length > 0
      ? dataset.columnProfiles.map((p) => p.name)
      : rowCount > 0
        ? Object.keys(rows[0])
        : [];

  let totalPopulatedCells = 0;
  const totalCells = rowCount * columnNames.length;
  const columns: SemanticColumn[] = [];
  const warnings: string[] = [];

  for (const name of columnNames) {
    const existingProfile = profileMap.get(name);
    let nullCount = 0;
    let validNumericCount = 0;
    let validDateCount = 0;
    let booleanCount = 0;
    let hasNegativeValues = false;
    let minNumeric: number | undefined;
    let maxNumeric: number | undefined;
    let labelLenTotal = 0;
    let nonEmptyCount = 0;
    let pctStringCount = 0;
    const distinctValues = new Set<string>();
    const rawSamples: unknown[] = [];

    for (let i = 0; i < rowCount; i++) {
      const val = rows[i][name];
      if (val === null || val === undefined || String(val).trim() === '') {
        nullCount++;
        continue;
      }
      totalPopulatedCells++;
      nonEmptyCount++;
      const strVal = String(val).trim();
      distinctValues.add(strVal);
      labelLenTotal += strVal.length;
      if (rawSamples.length < 40) rawSamples.push(val);

      if (typeof val === 'boolean' || strVal === 'true' || strVal === 'false') {
        booleanCount++;
      }

      if (typeof val === 'string' && strVal.endsWith('%')) {
        pctStringCount++;
      }

      const num = parseNumericOrNull(val);
      if (num !== null) {
        validNumericCount++;
        if (num < 0) hasNegativeValues = true;
        if (minNumeric === undefined || num < minNumeric) minNumeric = num;
        if (maxNumeric === undefined || num > maxNumeric) maxNumeric = num;
      }

      // Only run date parsing on non-pure-numbers (except YYYY/YYYYMM patterns handled if column looks temporal)
      const isPlainNumber = typeof val === 'number' || /^-?\d+(?:\.\d+)?$/.test(strVal);
      if (!isPlainNumber || DATE_NAME_REGEX.test(name)) {
        if (parseDateDeterministic(val) !== null) {
          validDateCount++;
        }
      }
    }

    const nullPct = rowCount > 0 ? Number(((nullCount / rowCount) * 100).toFixed(1)) : 0;
    const uniqueCount = distinctValues.size;
    const avgLabelLength = nonEmptyCount > 0 ? Number((labelLenTotal / nonEmptyCount).toFixed(1)) : 0;
    const numericCoverage = nonEmptyCount > 0 ? validNumericCount / nonEmptyCount : 0;
    const dateCoverage = nonEmptyCount > 0 ? validDateCount / nonEmptyCount : 0;
    const booleanCoverage = nonEmptyCount > 0 ? booleanCount / nonEmptyCount : 0;
    const uniqueRatio = nonEmptyCount > 0 ? uniqueCount / nonEmptyCount : 0;

    // Infer underlying primitive type
    let inferredType: SemanticColumn['inferredType'] = 'string';
    if (booleanCoverage >= 0.9 && nonEmptyCount > 0) {
      inferredType = 'boolean';
    } else if (
      dateCoverage >= 0.75 &&
      (DATE_NAME_REGEX.test(name) || numericCoverage < 0.5)
    ) {
      inferredType = 'date';
    } else if (numericCoverage >= 0.75 && nonEmptyCount > 0) {
      inferredType = 'number';
    } else if (existingProfile?.inferredType) {
      inferredType = existingProfile.inferredType;
    }

    const currencyAudit = detectColumnCurrencies(rows, name);
    const currencyMeta = detectExplicitCurrency(
      name,
      [...(existingProfile?.sampleValues || []), ...rawSamples],
      overrides?.currencyCodeByCol?.[name]
    );
    const unit = detectExplicitUnit(name) || (pctStringCount >= nonEmptyCount * 0.5 && nonEmptyCount > 0 ? '%' : undefined);

    // Determine SemanticRole + Confidence + Additivity
    let role: SemanticRole = 'dimension';
    let confidence = 0.65;
    let isAdditive = false;
    let defaultAggregation: AggregationType = 'COUNT';
    let percentScale: 'ratio' | 'points' | undefined;
    let reason = 'Categorical grouping field';

    const looksLikeIdByName = ID_NAME_REGEX.test(name) || existingProfile?.semanticCategory === 'ID';
    const looksLikeYearOnly =
      inferredType === 'number' &&
      /^year$/i.test(name.trim()) &&
      minNumeric !== undefined &&
      maxNumeric !== undefined &&
      minNumeric >= 1900 &&
      maxNumeric <= 2100;

    if (looksLikeIdByName || (inferredType === 'number' && uniqueRatio > 0.96 && rowCount >= 20 && !FINANCIAL_NAME_REGEX.test(name) && !RATIO_NAME_REGEX.test(name) && !currencyMeta.currencyCode && minNumeric !== undefined && minNumeric >= 1000 && Number.isInteger(minNumeric))) {
      role = 'id';
      confidence = looksLikeIdByName ? 0.95 : 0.78;
      isAdditive = false;
      defaultAggregation = 'DISTINCT_COUNT';
      reason = looksLikeIdByName
        ? 'Identifier name pattern; excluded from numeric summation'
        : 'Near-unique integer key; excluded from summation';
    } else if (inferredType === 'date' || (dateCoverage >= 0.8 && DATE_NAME_REGEX.test(name))) {
      role = 'date';
      confidence = Number(Math.min(0.99, 0.6 + dateCoverage * 0.39).toFixed(2));
      isAdditive = false;
      defaultAggregation = 'COUNT';
      reason = `${Math.round(dateCoverage * 100)}% of non-empty values parsed deterministically as dates`;
    } else if (looksLikeYearOnly) {
      role = 'dimension';
      confidence = 0.85;
      isAdditive = false;
      defaultAggregation = 'COUNT';
      reason = 'Calendar year integer treated as temporal dimension rather than summable measure';
    } else if (inferredType === 'number') {
      const isRatio =
        RATIO_NAME_REGEX.test(name) ||
        unit === '%' ||
        (pctStringCount >= nonEmptyCount * 0.5 && nonEmptyCount > 0);
      if (isRatio) {
        role = 'ratio';
        confidence = 0.9;
        isAdditive = false;
        defaultAggregation = 'AVG';
        reason = 'Rate/ratio/score measure — averaged rather than summed';
        if (pctStringCount >= nonEmptyCount * 0.5 && nonEmptyCount > 0) {
          percentScale = 'ratio';
        } else if (
          /(?:^|[^a-z])(rate|ratio|yield|ctr|cvr|conversion|retention|churn|bounce|load_factor)(?:$|[^a-z])/i.test(name) &&
          maxNumeric !== undefined &&
          maxNumeric <= 1 &&
          (minNumeric ?? 0) >= -1
        ) {
          percentScale = 'ratio';
        } else {
          percentScale = 'points';
        }
      } else if (currencyAudit.hasMixedCurrencies) {
        role = 'currency';
        confidence = 0.9;
        isAdditive = false;
        defaultAggregation = 'COUNT';
        reason = `Mixed currency markers detected (${currencyAudit.currencies.join(', ')}) — FX conversion required before summing`;
        warnings.push(`Column "${name}" mixes currencies (${currencyAudit.currencies.join(', ')}); financial summation blocked.`);
      } else if (currencyMeta.currencyCode) {
        role = 'currency';
        confidence = 0.95;
        isAdditive = true;
        defaultAggregation = 'SUM';
        reason = `Explicit ${currencyMeta.currencyCode} currency measure`;
      } else {
        role = 'measure';
        confidence = Number(Math.min(0.95, 0.65 + numericCoverage * 0.3).toFixed(2));
        isAdditive = true;
        defaultAggregation = 'SUM';
        reason = currencyMeta.financialNameWithoutCurrency
          ? 'Numeric measure (currency not specified in source metadata)'
          : 'Additive numeric measure';
      }
    } else if (STATUS_NAME_REGEX.test(name) && uniqueCount <= 20) {
      role = 'status';
      confidence = 0.88;
      isAdditive = false;
      defaultAggregation = 'COUNT';
      reason = 'Operational status/stage categorical field';
    } else if (ENTITY_NAME_REGEX.test(name) && uniqueCount >= 2 && uniqueCount <= Math.max(50, rowCount * 0.6)) {
      role = 'entity';
      confidence = 0.88;
      isAdditive = false;
      defaultAggregation = 'COUNT';
      reason = 'Primary business entity/segment dimension';
    } else if (uniqueCount >= 2 && uniqueCount <= Math.max(40, rowCount * 0.5) && avgLabelLength <= 60) {
      role = 'dimension';
      confidence = 0.78;
      isAdditive = false;
      defaultAggregation = 'COUNT';
      reason = `Categorical dimension (${uniqueCount} distinct values)`;
    } else {
      role = 'text';
      confidence = 0.6;
      isAdditive = false;
      defaultAggregation = 'DISTINCT_COUNT';
      reason = 'High-cardinality or free-text field';
    }

    columns.push({
      name,
      label: prettifyFieldName(name),
      role,
      confidence,
      inferredType,
      nullCount,
      nullPct,
      uniqueCount,
      validNumericCount,
      validDateCount,
      avgLabelLength,
      hasNegativeValues,
      minNumeric,
      maxNumeric,
      isAdditive,
      defaultAggregation,
      currencyCode: currencyAudit.hasMixedCurrencies ? undefined : currencyMeta.currencyCode,
      currencySymbol: currencyAudit.hasMixedCurrencies ? undefined : currencyMeta.currencySymbol,
      hasMixedCurrencies: currencyAudit.hasMixedCurrencies,
      currencies: currencyAudit.currencies,
      unit,
      percentScale,
      financialNameWithoutCurrency: currencyMeta.financialNameWithoutCurrency,
      reason,
    });
  }

  const dateCols = columns.filter((c) => c.role === 'date').sort((a, b) => b.confidence - a.confidence).map((c) => c.name);
  const measureCols = columns
    .filter((c) => c.role === 'currency' || c.role === 'measure' || c.role === 'ratio')
    .sort((a, b) => {
      const score = (col: SemanticColumn) =>
        (col.role === 'currency' ? 3 : col.role === 'measure' ? 2 : 1) +
        (FINANCIAL_NAME_REGEX.test(col.name) ? 1.5 : 0) +
        col.confidence;
      return score(b) - score(a);
    })
    .map((c) => c.name);
  const additiveMeasureCols = columns
    .filter((c) => c.isAdditive && (c.role === 'currency' || c.role === 'measure'))
    .map((c) => c.name);
  const dimensionCols = columns
    .filter((c) => c.role === 'entity' || c.role === 'dimension' || c.role === 'status')
    .sort((a, b) => {
      const score = (col: SemanticColumn) =>
        (col.role === 'entity' ? 3 : col.role === 'dimension' ? 2 : 1) +
        (col.uniqueCount >= 2 && col.uniqueCount <= 12 ? 1 : 0) +
        col.confidence;
      return score(b) - score(a);
    })
    .map((c) => c.name);
  const idCols = columns.filter((c) => c.role === 'id').map((c) => c.name);

  const primaryDateCol =
    (overrides?.primaryDateCol && columns.some((c) => c.name === overrides.primaryDateCol)
      ? overrides.primaryDateCol
      : dateCols[0]) || undefined;

  const primaryEntityCol =
    (overrides?.primaryEntityCol && columns.some((c) => c.name === overrides.primaryEntityCol)
      ? overrides.primaryEntityCol
      : dimensionCols[0]) || undefined;

  const primaryMeasureCol =
    (overrides?.primaryMeasureCol && columns.some((c) => c.name === overrides.primaryMeasureCol)
      ? overrides.primaryMeasureCol
      : additiveMeasureCols[0] || measureCols[0]) || undefined;

  const secondaryMeasureCol =
    (overrides?.secondaryMeasureCol &&
    columns.some((c) => c.name === overrides.secondaryMeasureCol) &&
    overrides.secondaryMeasureCol !== primaryMeasureCol
      ? overrides.secondaryMeasureCol
      : measureCols.find((m) => m !== primaryMeasureCol)) || undefined;

  const unspecifiedFinancialCols = columns
    .filter((c) => c.financialNameWithoutCurrency && !c.currencyCode && !c.hasMixedCurrencies)
    .map((c) => c.label);

  const mixedCurrencyCols = columns.filter((c) => c.hasMixedCurrencies).map((c) => c.label);

  const currencyNotice =
    mixedCurrencyCols.length > 0
      ? `Mixed currency symbols detected in ${mixedCurrencyCols.join(', ')}; currency summation requires FX normalization.`
      : unspecifiedFinancialCols.length > 0
      ? `Currency not specified for ${unspecifiedFinancialCols.slice(0, 3).join(', ')}; showing unitless values.`
      : undefined;

  if (measureCols.length === 0) {
    warnings.push('No numeric measure columns detected; dashboard uses record counts.');
  }
  if (!primaryDateCol) {
    warnings.push('No valid date column detected; time-series trend and period comparisons are unavailable.');
  }
  if (idCols.length > 0) {
    warnings.push(`Identifier column(s) excluded from summation: ${idCols.join(', ')}.`);
  }

  const completenessPct = totalCells > 0 ? Math.round((totalPopulatedCells / totalCells) * 100) : 0;

  return {
    datasetId: dataset.id || dataset.filename,
    filename: dataset.filename,
    rowCount,
    columnCount: columnNames.length,
    completenessPct,
    primaryDateCol,
    primaryEntityCol,
    primaryMeasureCol,
    secondaryMeasureCol,
    columns,
    measureCols,
    additiveMeasureCols,
    dimensionCols,
    dateCols,
    idCols,
    warnings,
    currencyNotice,
  };
}
