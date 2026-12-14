/**
 * AURA Canonical Mathematical Contract & Formula Register
 * Implements the shared AnalyticalValue contract, PopulationAccounting,
 * status semantics, formula versioning, and denominator-safe aggregations.
 */

import {
  parseInternationalNumber,
  detectColumnCurrencies,
  type NumericParseOptions,
} from './numberParser';

export type AnalyticalStatus =
  | 'AVAILABLE'
  | 'UNDEFINED'
  | 'UNDEFINED_ZERO_BASELINE'
  | 'INSUFFICIENT_DATA'
  | 'INVALID_INPUT'
  | 'AMBIGUOUS_LOCALE'
  | 'MIXED_CURRENCY'
  | 'NOT_APPLICABLE';

export interface PopulationAccounting {
  totalRows: number;
  validRows: number;
  missingRows: number;
  invalidRows: number;
  excludedRows: number;
  ambiguousRows?: number;
  imputedZeroRows?: number;
}

export interface AnalyticalValue<T = number | null> extends PopulationAccounting {
  value: T;
  status: AnalyticalStatus;
  unit?: string;
  numerator?: number | null;
  denominator?: number | null;
  formulaId: string;
  formulaVersion: string;
  populationDescription: string;
  assumptions: string[];
  limitations: string[];
}

export interface FormulaSpec {
  id: string;
  version: string;
  name: string;
  expression: string;
  guard: string;
}

export const FORMULA_REGISTER = {
  SUM: {
    id: 'AURA.AGG.SUM',
    version: '2.0.0',
    name: 'Sum of valid observations',
    expression: 'SUM(x_i for valid finite x_i)',
    guard: 'Missing, invalid, and ambiguous-locale cells are excluded and reported in PopulationAccounting.',
  },
  AVG: {
    id: 'AURA.AGG.AVG',
    version: '2.0.0',
    name: 'Arithmetic mean over valid observations',
    expression: 'SUM(x_i) / validRows',
    guard: 'Divides strictly by valid observation count; returns null with INSUFFICIENT_DATA when validRows === 0.',
  },
  MIN: {
    id: 'AURA.AGG.MIN',
    version: '2.0.0',
    name: 'Minimum of valid observations',
    expression: 'MIN(x_i for valid finite x_i)',
    guard: 'Returns null when validRows === 0.',
  },
  MAX: {
    id: 'AURA.AGG.MAX',
    version: '2.0.0',
    name: 'Maximum of valid observations',
    expression: 'MAX(x_i for valid finite x_i)',
    guard: 'Returns null when validRows === 0.',
  },
  COUNT: {
    id: 'AURA.AGG.COUNT',
    version: '2.0.0',
    name: 'Record or valid-observation count',
    expression: 'COUNT(* or non-missing valid observations)',
    guard: 'Distinguishes wildcard row count from valid numeric observation count.',
  },
  DISTINCT_COUNT: {
    id: 'AURA.AGG.DISTINCT_COUNT',
    version: '2.0.0',
    name: 'Distinct non-missing value count',
    expression: 'COUNT(DISTINCT trimmed non-empty value)',
    guard: 'Preserves numeric 0 and excludes null/empty strings.',
  },
  RATIO: {
    id: 'AURA.RATIO.SAFE',
    version: '2.0.0',
    name: 'Denominator-guarded ratio',
    expression: 'numerator / denominator',
    guard: 'Returns null with UNDEFINED_ZERO_BASELINE when denominator === 0 or UNDEFINED when inputs are missing.',
  },
  PCT_CHANGE: {
    id: 'AURA.TIME.PCT_CHANGE',
    version: '2.0.0',
    name: 'Signed period percentage change',
    expression: '(current - prior) / ABS(prior) * 100',
    guard: 'Prior === 0 yields null percentage change with status UNDEFINED_ZERO_BASELINE.',
  },
  MARGIN_GROSS: {
    id: 'AURA.FIN.MARGIN_GROSS',
    version: '2.0.0',
    name: 'Gross Margin %',
    expression: 'SUM(gross_profit) / SUM(revenue)',
    guard: 'Requires explicit gross profit numerator and non-zero revenue denominator.',
  },
  MARGIN_OPERATING: {
    id: 'AURA.FIN.MARGIN_OPERATING',
    version: '2.0.0',
    name: 'Operating Margin %',
    expression: 'SUM(operating_income) / SUM(revenue)',
    guard: 'Requires operating income numerator and non-zero revenue denominator.',
  },
  MARGIN_NET: {
    id: 'AURA.FIN.MARGIN_NET',
    version: '2.0.0',
    name: 'Net Margin %',
    expression: 'SUM(net_income) / SUM(revenue)',
    guard: 'Requires net income numerator and non-zero revenue denominator.',
  },
  MARGIN_PROFIT: {
    id: 'AURA.FIN.MARGIN_PROFIT',
    version: '2.0.0',
    name: 'Profit Margin %',
    expression: 'SUM(profit) / SUM(revenue)',
    guard: 'Used for generic profit column when gross/operating/net level is unconfirmed.',
  },
  AOV: {
    id: 'AURA.FIN.AOV',
    version: '2.0.0',
    name: 'Average Order Value (AOV)',
    expression: 'SUM(revenue) / COUNT(DISTINCT order_id)',
    guard: 'Requires verified order key grain; otherwise falls back to Average Revenue per Valid Record.',
  },
  ARR_PER_ACCOUNT: {
    id: 'AURA.FIN.ARR_PER_ACCOUNT',
    version: '2.0.0',
    name: 'Average ARR/MRR per Account',
    expression: 'SUM(recurring_revenue) / COUNT(DISTINCT account_id)',
    guard: 'Requires verified customer/account key grain.',
  },
  VARIANCE_SAMPLE: {
    id: 'AURA.STAT.VARIANCE_SAMPLE',
    version: '2.0.0',
    name: 'Unbiased sample variance',
    expression: 'SUM((x_i - x_bar)^2) / (n - 1)',
    guard: 'Undefined for n < 2.',
  },
  VARIANCE_POPULATION: {
    id: 'AURA.STAT.VARIANCE_POPULATION',
    version: '2.0.0',
    name: 'Population variance',
    expression: 'SUM((x_i - mu)^2) / n',
    guard: 'Undefined for n < 1.',
  },
  SKEW_FISHER_PEARSON_G1: {
    id: 'AURA.STAT.SKEW_G1',
    version: '2.0.0',
    name: 'Adjusted Fisher-Pearson sample skewness (G1)',
    expression: '[n / ((n - 1)(n - 2))] * SUM(((x_i - x_bar) / s)^3)',
    guard: 'Undefined when n < 3 or sample standard deviation s === 0.',
  },
  KURT_SAMPLE_EXCESS_G2: {
    id: 'AURA.STAT.KURT_G2',
    version: '2.0.0',
    name: 'Sample excess kurtosis (G2)',
    expression: '[n(n + 1) / ((n - 1)(n - 2)(n - 3))] * SUM(((x_i - x_bar) / s)^4) - 3(n - 1)^2 / ((n - 2)(n - 3))',
    guard: 'Undefined when n < 4 or sample standard deviation s === 0.',
  },
  PEARSON_R: {
    id: 'AURA.STAT.PEARSON_R',
    version: '2.0.0',
    name: 'Pairwise-complete Pearson correlation',
    expression: 'SUM((x_i - x_bar)(y_i - y_bar)) / sqrt(SUM((x_i - x_bar)^2) * SUM((y_i - y_bar)^2))',
    guard: 'Undefined when paired n < 2 or either series has zero variance. Correlation does not imply causation.',
  },
  OUTLIER_IQR: {
    id: 'AURA.STAT.OUTLIER_IQR',
    version: '2.0.0',
    name: 'Tukey IQR fence outlier detector',
    expression: '[Q1 - k * IQR, Q3 + k * IQR]',
    guard: 'Descriptive statistical extreme; requires domain review before business classification.',
  },
  OUTLIER_MAD: {
    id: 'AURA.STAT.OUTLIER_MAD',
    version: '2.0.0',
    name: 'Modified Z-score (MAD) outlier detector',
    expression: '0.6745 * (x_i - median) / MAD',
    guard: 'Undefined when MAD === 0.',
  },
  FORECAST_DAMPED_HOLT: {
    id: 'AURA.FCST.DAMPED_HOLT',
    version: '2.0.0',
    name: 'Gardner-McKenzie Damped Holt Exponential Smoothing',
    expression: 'y_hat_{t+h|t} = l_t + b_t * sum_{i=1..h} phi^i',
    guard: 'Evaluated with rolling-origin backtesting and h-step state-space prediction error variance.',
  },
  LINEAR_REGRESSION_PI: {
    id: 'AURA.FCST.LINEAR_PI',
    version: '2.0.0',
    name: 'OLS linear projection with centered prediction interval',
    expression: 'y_hat +/- z * s * sqrt(1 + 1/n + (x_0 - x_bar)^2 / S_xx)',
    guard: 'Requires n >= 3 for residual degrees of freedom (n - 2) and S_xx > 0.',
  },
  RCA_VARIANCE_DECOMP: {
    id: 'AURA.RCA.VARIANCE_DECOMP',
    version: '2.0.0',
    name: 'Additive period-over-period segment variance decomposition',
    expression: 'Delta_i = S_{i,t} - S_{i,t-1}; contribution_i = Delta_i / Delta_total',
    guard: 'Headline and all segment totals must share identical valid-row population and reconcile exactly.',
  },
  SCENARIO_SENSITIVITY: {
    id: 'AURA.SCEN.SENSITIVITY',
    version: '2.0.0',
    name: 'Deterministic sensitivity calculator with fixed/variable cost split',
    expression: 'Cost_prime = (BaseCost * fixedShare + BaseCost * (1 - fixedShare) * VolumeFactor) * CostInflationFactor',
    guard: 'Scenario estimate under explicit supplied assumptions, not a statistical demand forecast.',
  },
} as const satisfies Record<string, FormulaSpec>;

export type AggregationOp = 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT' | 'DISTINCT_COUNT';

export function isCellMissing(val: unknown): boolean {
  return val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
}

export interface AggregateMetricOptions extends NumericParseOptions {
  allowMixedCurrency?: boolean;
  imputeMissingAsZero?: boolean;
}

/**
 * Canonical column aggregation using parseInternationalNumber and explicit population accounting.
 */
export function aggregateMetricColumn(
  rows: Record<string, any>[],
  colName: string,
  op: AggregationOp,
  options?: AggregateMetricOptions
): AnalyticalValue<number | null> {
  const totalRows = rows.length;
  const formula = FORMULA_REGISTER[op];
  const assumptions: string[] = [];
  const limitations: string[] = [];

  if (totalRows === 0) {
    return {
      value: op === 'COUNT' || op === 'DISTINCT_COUNT' ? 0 : null,
      status: op === 'COUNT' || op === 'DISTINCT_COUNT' ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
      totalRows: 0,
      validRows: 0,
      missingRows: 0,
      invalidRows: 0,
      excludedRows: 0,
      formulaId: formula.id,
      formulaVersion: formula.version,
      populationDescription: `0 rows in dataset for ${colName}`,
      assumptions,
      limitations: ['Dataset contains zero rows.'],
    };
  }

  if (op === 'COUNT' && colName === '*') {
    return {
      value: totalRows,
      status: 'AVAILABLE',
      totalRows,
      validRows: totalRows,
      missingRows: 0,
      invalidRows: 0,
      excludedRows: 0,
      formulaId: formula.id,
      formulaVersion: formula.version,
      populationDescription: `All ${totalRows} rows (record count)`,
      assumptions: ['Counts every record in the filtered scope.'],
      limitations,
    };
  }

  if (op === 'DISTINCT_COUNT') {
    const distinct = new Set<string>();
    let missingRows = 0;
    let validRows = 0;
    for (const r of rows) {
      const raw = r[colName];
      if (isCellMissing(raw)) {
        missingRows++;
        continue;
      }
      validRows++;
      distinct.add(typeof raw === 'number' ? String(Object.is(raw, -0) ? 0 : raw) : String(raw).trim());
    }
    return {
      value: distinct.size,
      status: 'AVAILABLE',
      totalRows,
      validRows,
      missingRows,
      invalidRows: 0,
      excludedRows: missingRows,
      formulaId: formula.id,
      formulaVersion: formula.version,
      populationDescription: `${validRows} non-missing values across ${totalRows} rows`,
      assumptions: ['Missing cells are excluded from distinct value count; numeric 0 is preserved.'],
      limitations,
    };
  }

  let validRows = 0;
  let missingRows = 0;
  let invalidRows = 0;
  let ambiguousRows = 0;
  let imputedZeroRows = 0;
  const validValues: number[] = [];

  const currencyAudit = detectColumnCurrencies(rows, colName);
  if (currencyAudit.hasMixedCurrencies) {
    limitations.push(
      `Mixed currency symbols/codes detected (${currencyAudit.currencies.join(', ')}). Aggregation requires base currency conversion.`
    );
    if (!options?.allowMixedCurrency) {
      return {
        value: null,
        status: 'MIXED_CURRENCY',
        totalRows,
        validRows: 0,
        missingRows: 0,
        invalidRows: 0,
        excludedRows: totalRows,
        formulaId: formula.id,
        formulaVersion: formula.version,
        populationDescription: `Mixed currencies (${currencyAudit.currencies.join(', ')}) in "${colName}"`,
        assumptions: ['Summing across multiple currencies without FX conversion is blocked.'],
        limitations,
      };
    }
  }

  for (const r of rows) {
    const raw = r[colName];
    if (isCellMissing(raw)) {
      missingRows++;
      if (options?.imputeMissingAsZero) {
        imputedZeroRows++;
        validValues.push(0);
      }
      continue;
    }

    const parsed = parseInternationalNumber(raw, options);
    if (parsed.classification === 'ambiguous-locale') {
      ambiguousRows++;
      continue;
    }
    if (!parsed.isValid || !Number.isFinite(parsed.value)) {
      invalidRows++;
      continue;
    }
    validRows++;
    validValues.push(parsed.value);
  }

  const excludedRows = totalRows - validValues.length;

  if (options?.imputeMissingAsZero && imputedZeroRows > 0) {
    assumptions.push(`Explicit zero-imputation applied to ${imputedZeroRows} missing cells.`);
  } else {
    assumptions.push('Missing and invalid cells are excluded from numerator and denominator.');
  }

  if (missingRows > 0) limitations.push(`${missingRows} missing cell(s) in "${colName}".`);
  if (invalidRows > 0) limitations.push(`${invalidRows} invalid/non-finite cell(s) excluded in "${colName}".`);
  if (ambiguousRows > 0) limitations.push(`${ambiguousRows} ambiguous-locale cell(s) excluded in "${colName}".`);

  if (op === 'COUNT') {
    return {
      value: validRows,
      status: ambiguousRows > 0 && validRows === 0 ? 'AMBIGUOUS_LOCALE' : 'AVAILABLE',
      totalRows,
      validRows,
      missingRows,
      invalidRows,
      excludedRows: totalRows - validRows,
      ambiguousRows,
      unit: currencyAudit.currencies.length === 1 ? currencyAudit.currencies[0] : undefined,
      formulaId: formula.id,
      formulaVersion: formula.version,
      populationDescription: `${validRows} valid finite numeric observations out of ${totalRows} rows`,
      assumptions,
      limitations,
    };
  }

  if (validValues.length === 0) {
    const status: AnalyticalStatus =
      ambiguousRows > 0
        ? 'AMBIGUOUS_LOCALE'
        : invalidRows > 0
          ? 'INVALID_INPUT'
          : 'INSUFFICIENT_DATA';
    return {
      value: null,
      status,
      totalRows,
      validRows,
      missingRows,
      invalidRows,
      excludedRows,
      ambiguousRows,
      imputedZeroRows,
      unit: currencyAudit.currencies.length === 1 ? currencyAudit.currencies[0] : undefined,
      formulaId: formula.id,
      formulaVersion: formula.version,
      populationDescription: `0 valid observations out of ${totalRows} rows`,
      assumptions,
      limitations,
    };
  }

  let computed = 0;
  let numerator: number | undefined;
  let denominator: number | undefined;

  if (op === 'SUM') {
    computed = validValues.reduce((acc, v) => acc + v, 0);
  } else if (op === 'AVG') {
    const sum = validValues.reduce((acc, v) => acc + v, 0);
    numerator = sum;
    denominator = validValues.length;
    computed = sum / validValues.length;
  } else if (op === 'MIN') {
    computed = validValues.reduce((m, v) => (v < m ? v : m), validValues[0]);
  } else if (op === 'MAX') {
    computed = validValues.reduce((m, v) => (v > m ? v : m), validValues[0]);
  }

  return {
    value: Object.is(computed, -0) ? 0 : computed,
    status: 'AVAILABLE',
    unit: currencyAudit.currencies.length === 1 ? currencyAudit.currencies[0] : undefined,
    numerator: numerator ?? null,
    denominator: denominator ?? null,
    totalRows,
    validRows,
    missingRows,
    invalidRows,
    excludedRows,
    ambiguousRows,
    imputedZeroRows,
    formulaId: formula.id,
    formulaVersion: formula.version,
    populationDescription: `${validValues.length} valid observations out of ${totalRows} rows`,
    assumptions,
    limitations,
  };
}

export function computeSafeRatio(
  numerator: number | null | undefined,
  denominator: number | null | undefined
): { value: number | null; status: AnalyticalStatus; limitation?: string } {
  if (numerator === null || numerator === undefined || !Number.isFinite(numerator)) {
    return { value: null, status: 'INSUFFICIENT_DATA', limitation: 'Numerator is missing or non-finite.' };
  }
  if (denominator === null || denominator === undefined || !Number.isFinite(denominator)) {
    return { value: null, status: 'INSUFFICIENT_DATA', limitation: 'Denominator is missing or non-finite.' };
  }
  if (denominator === 0) {
    return { value: null, status: 'UNDEFINED_ZERO_BASELINE', limitation: 'Denominator is zero; ratio is undefined.' };
  }
  const value = numerator / denominator;
  return {
    value: Object.is(value, -0) ? 0 : value,
    status: 'AVAILABLE',
  };
}

export function computePeriodChangePct(
  current: number | null | undefined,
  prior: number | null | undefined
): {
  signedPctChange: number | null;
  magnitudePctChange: number | null;
  absDiff: number | null;
  status: AnalyticalStatus;
  limitation?: string;
} {
  if (current === null || current === undefined || !Number.isFinite(current)) {
    return { signedPctChange: null, magnitudePctChange: null, absDiff: null, status: 'INSUFFICIENT_DATA', limitation: 'Current period value is unavailable.' };
  }
  if (prior === null || prior === undefined || !Number.isFinite(prior)) {
    return { signedPctChange: null, magnitudePctChange: null, absDiff: null, status: 'INSUFFICIENT_DATA', limitation: 'Prior period value is unavailable.' };
  }
  const absDiff = current - prior;
  if (prior === 0) {
    return {
      signedPctChange: null,
      magnitudePctChange: null,
      absDiff,
      status: 'UNDEFINED_ZERO_BASELINE',
      limitation: 'Percentage change is undefined when the prior baseline equals zero.',
    };
  }
  const signedPctChange = (absDiff / Math.abs(prior)) * 100;
  return {
    signedPctChange: Object.is(signedPctChange, -0) ? 0 : signedPctChange,
    magnitudePctChange: Math.abs(signedPctChange),
    absDiff: Object.is(absDiff, -0) ? 0 : absDiff,
    status: 'AVAILABLE',
  };
}
