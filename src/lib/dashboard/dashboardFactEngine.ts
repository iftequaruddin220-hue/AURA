import type { RawRow } from '../../types';
import type { AggregationType } from '../../components/dashboard/types';
import { formatMonthKey, parseDateDeterministic } from '../calendarEngine';
import { isCellMissing, computePeriodChangePct } from '../analyticalContract';
import {
  type DatasetSemanticProfile,
  type SemanticColumn,
  parseNumericOrNull,
  prettifyFieldName,
} from './semanticProfile';

export interface FactPeriodComparison {
  priorPeriodLabel: string;
  currentPeriodLabel: string;
  priorValue: number;
  currentValue: number;
  delta: number;
  deltaPct: number | null;
  direction: 'up' | 'down' | 'neutral';
  isValid: boolean;
  reason?: string;
}

export interface DashboardFact {
  id: string;
  label: string;
  metricCol: string;
  aggregation: AggregationType;
  value: number;
  formattedValue: string;
  unit?: string;
  currencyCode?: string;
  currencySymbol?: string;
  rowCount: number;
  validValueCount: number;
  filterContext: string;
  formula: string;
  comparison?: FactPeriodComparison;
  sparkline?: number[];
  limitation?: string;
}

export interface RankedBucket {
  name: string;
  value: number;
  formattedValue: string;
  sharePct?: number;
  count: number;
  isOther?: boolean;
}

export interface TimePeriodPoint {
  periodKey: string; // YYYY-MM (chronological multi-year safe)
  label: string; // e.g. Jan 2024
  shortLabel: string; // e.g. Jan '24
  value: number;
  formattedValue: string;
  count: number;
}

export interface DashboardFactBundle {
  facts: DashboardFact[];
  factMap: Map<string, DashboardFact>;
  periodSeries: TimePeriodPoint[];
  topEntityBreakdown: RankedBucket[];
  allEntitiesOrdered: string[];
  totalRowCount: number;
  activeRowCount: number;
  completenessPct: number;
  filterSummary: string;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonthPeriodLabel(monthKey: string): { label: string; shortLabel: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) return { label: monthKey, shortLabel: monthKey };
  const year = match[1];
  const monthIdx = Number(match[2]) - 1;
  const monthName = SHORT_MONTHS[monthIdx] || match[2];
  return {
    label: `${monthName} ${year}`,
    shortLabel: `${monthName} '${year.slice(2)}`,
  };
}

/**
 * Formats numbers honestly: ONLY prefixes a currency symbol when explicitly provided by metadata
 * and NEVER uses magnitude heuristics to guess ratio vs percentage-points.
 */
export function formatFactNumber(
  value: number,
  options: {
    currencySymbol?: string;
    unit?: string;
    isPercent?: boolean;
    percentScale?: 'ratio' | 'points';
    compact?: boolean;
    decimals?: number;
  } = {}
): string {
  if (!Number.isFinite(value)) return '—';
  const {
    currencySymbol = '',
    unit = '',
    isPercent = false,
    percentScale = 'points',
    compact = true,
    decimals = 1,
  } = options;

  if (isPercent || unit === '%') {
    const pctVal = percentScale === 'ratio' ? value * 100 : value;
    return `${pctVal.toFixed(decimals)}%`;
  }

  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const prefix = currencySymbol || '';
  const suffix = !currencySymbol && unit ? ` ${unit}` : '';

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(decimals)}B${suffix}`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${prefix}${(abs / 1_000_000).toFixed(decimals)}M${suffix}`;
    }
    if (abs >= 10_000) {
      return `${sign}${prefix}${(abs / 1_000).toFixed(decimals)}K${suffix}`;
    }
  }

  return `${sign}${prefix}${abs.toLocaleString(undefined, {
    maximumFractionDigits: abs % 1 === 0 ? 0 : decimals,
  })}${suffix}`;
}

export function aggregateNumericList(values: number[], aggregation: AggregationType): number {
  if (values.length === 0) return 0;
  switch (aggregation) {
    case 'SUM':
      return values.reduce((acc, v) => acc + v, 0);
    case 'AVG':
      return values.reduce((acc, v) => acc + v, 0) / values.length;
    case 'COUNT':
      return values.length;
    case 'MIN':
      return values.reduce((m, v) => Math.min(m, v), Number.POSITIVE_INFINITY);
    case 'MAX':
      return values.reduce((m, v) => Math.max(m, v), Number.NEGATIVE_INFINITY);
    case 'DISTINCT_COUNT':
      return new Set(values).size;
    default:
      return values.reduce((acc, v) => acc + v, 0);
  }
}

function previousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return formatMonthKey(prev);
}

function computeCalendarPeriodComparison(
  rows: RawRow[],
  dateCol: string,
  metricCol: string,
  aggregation: AggregationType,
  isCountMetric: boolean
): { comparison?: FactPeriodComparison; sparkline: number[]; series: TimePeriodPoint[] } {
  const buckets = new Map<string, number[]>();
  const rowCounts = new Map<string, number>();

  for (const row of rows) {
    const d = parseDateDeterministic(row[dateCol]);
    if (!d) continue;
    const key = formatMonthKey(d);
    rowCounts.set(key, (rowCounts.get(key) || 0) + 1);
    if (isCountMetric) {
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(1);
    } else {
      const n = parseNumericOrNull(row[metricCol]);
      if (n !== null) {
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(n);
      }
    }
  }

  const sortedKeys = Array.from(buckets.keys()).sort();
  const series: TimePeriodPoint[] = sortedKeys.map((key) => {
    const vals = buckets.get(key) || [];
    const aggVal = isCountMetric ? vals.length : aggregateNumericList(vals, aggregation);
    const { label, shortLabel } = formatMonthPeriodLabel(key);
    return {
      periodKey: key,
      label,
      shortLabel,
      value: aggVal,
      formattedValue: formatFactNumber(aggVal),
      count: rowCounts.get(key) || vals.length,
    };
  });

  const sparkline = series.slice(-12).map((p) => Number(p.value.toFixed(2)));
  if (sortedKeys.length < 2) {
    return {
      sparkline,
      series,
      comparison: {
        priorPeriodLabel: 'None',
        currentPeriodLabel: sortedKeys[0] ? formatMonthPeriodLabel(sortedKeys[0]).label : 'None',
        priorValue: 0,
        currentValue: series[0]?.value ?? 0,
        delta: 0,
        deltaPct: null,
        direction: 'neutral',
        isValid: false,
        reason: 'At least 2 consecutive calendar months are required for period comparison.',
      },
    };
  }

  const latestKey = sortedKeys[sortedKeys.length - 1];
  const expectedPriorKey = previousMonthKey(latestKey);
  const latestPoint = series[series.length - 1];
  const priorPoint = series.find((p) => p.periodKey === expectedPriorKey);

  if (!priorPoint) {
    return {
      sparkline,
      series,
      comparison: {
        priorPeriodLabel: formatMonthPeriodLabel(expectedPriorKey).label,
        currentPeriodLabel: latestPoint.label,
        priorValue: 0,
        currentValue: latestPoint.value,
        delta: 0,
        deltaPct: null,
        direction: 'neutral',
        isValid: false,
        reason: `No records in immediately preceding month (${formatMonthPeriodLabel(expectedPriorKey).label}).`,
      },
    };
  }

  const pctResult = computePeriodChangePct(latestPoint.value, priorPoint.value);
  const delta = pctResult.absDiff ?? latestPoint.value - priorPoint.value;

  if (pctResult.status === 'UNDEFINED_ZERO_BASELINE' || priorPoint.value === 0) {
    return {
      sparkline,
      series,
      comparison: {
        priorPeriodLabel: priorPoint.label,
        currentPeriodLabel: latestPoint.label,
        priorValue: 0,
        currentValue: latestPoint.value,
        delta,
        deltaPct: null,
        direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'neutral',
        isValid: false,
        reason: `Prior period (${priorPoint.label}) baseline is zero; percentage change is undefined.`,
      },
    };
  }

  const deltaPct = Number((pctResult.signedPctChange ?? 0).toFixed(1));
  return {
    sparkline,
    series,
    comparison: {
      priorPeriodLabel: priorPoint.label,
      currentPeriodLabel: latestPoint.label,
      priorValue: priorPoint.value,
      currentValue: latestPoint.value,
      delta,
      deltaPct,
      direction: delta > 0 ? 'up' : delta < 0 ? 'down' : 'neutral',
      isValid: true,
    },
  };
}

/**
 * Computes full-denominator ranked breakdown for a dimension column.
 * Computes part-to-whole sharePct ONLY for additive positive measures (SUM/COUNT)
 * with positive grandTotal; omits sharePct for AVG/MIN/MAX/signed breakdowns (AUR-018).
 */
export function computeRankedBreakdown(
  rows: RawRow[],
  dimensionCol: string,
  metricCol: string | undefined,
  aggregation: AggregationType,
  options: {
    maxVisible?: number;
    includeOtherBucket?: boolean;
    currencySymbol?: string;
    unit?: string;
    isPercent?: boolean;
    percentScale?: 'ratio' | 'points';
  } = {}
): { buckets: RankedBucket[]; allOrderedKeys: string[]; grandTotal: number } {
  const maxVisible = options.maxVisible ?? 5;
  const includeOtherBucket = options.includeOtherBucket ?? true;
  const isCount = !metricCol || metricCol === '__RECORD_COUNT__' || aggregation === 'COUNT';
  const groupValues = new Map<string, number[]>();
  const groupCounts = new Map<string, number>();

  for (const row of rows) {
    const rawCell = row[dimensionCol];
    const key = isCellMissing(rawCell)
      ? 'Unspecified'
      : String(typeof rawCell === 'number' && Object.is(rawCell, -0) ? 0 : rawCell).trim();

    groupCounts.set(key, (groupCounts.get(key) || 0) + 1);
    if (isCount) {
      if (!groupValues.has(key)) groupValues.set(key, []);
      groupValues.get(key)!.push(1);
    } else {
      const n = parseNumericOrNull(row[metricCol!]);
      if (n !== null) {
        if (!groupValues.has(key)) groupValues.set(key, []);
        groupValues.get(key)!.push(n);
      }
    }
  }

  const rawItems = Array.from(groupValues.entries())
    .map(([name, vals]) => ({
      name,
      value: isCount ? vals.length : aggregateNumericList(vals, aggregation),
      count: groupCounts.get(name) || vals.length,
    }))
    .sort((a, b) => b.value - a.value);

  const allOrderedKeys = rawItems.map((item) => item.name);
  const grandTotal = rawItems.reduce((sum, item) => sum + item.value, 0);
  const isAdditive = isCount || aggregation === 'SUM';
  const hasNegative = rawItems.some((item) => item.value < 0);
  const canComputeShares = isAdditive && !hasNegative && grandTotal > 0;

  const toBucket = (item: { name: string; value: number; count: number; isOther?: boolean }): RankedBucket => ({
    name: item.name,
    value: item.value,
    formattedValue: formatFactNumber(item.value, {
      currencySymbol: options.currencySymbol,
      unit: options.unit,
      isPercent: options.isPercent,
      percentScale: options.percentScale,
    }),
    sharePct: canComputeShares ? Number(((item.value / grandTotal) * 100).toFixed(1)) : undefined,
    count: item.count,
    isOther: item.isOther,
  });

  if (rawItems.length <= maxVisible) {
    return {
      buckets: rawItems.map(toBucket),
      allOrderedKeys,
      grandTotal,
    };
  }

  if (includeOtherBucket && canComputeShares) {
    const visibleCount = Math.max(1, maxVisible - 1);
    const head = rawItems.slice(0, visibleCount);
    const tail = rawItems.slice(visibleCount);
    const otherValue = tail.reduce((sum, item) => sum + item.value, 0);
    const otherCount = tail.reduce((sum, item) => sum + item.count, 0);
    const buckets = [
      ...head.map(toBucket),
      toBucket({
        name: `Other (${tail.length})`,
        value: otherValue,
        count: otherCount,
        isOther: true,
      }),
    ];
    return { buckets, allOrderedKeys, grandTotal };
  }

  return {
    buckets: rawItems.slice(0, maxVisible).map(toBucket),
    allOrderedKeys,
    grandTotal,
  };
}

/**
 * Single deterministic fact registry powering Overview, Editor, Infographic, Presentation, and AI Planner.
 */
export function buildDashboardFacts(
  activeRows: RawRow[],
  profile: DatasetSemanticProfile,
  options: {
    totalRowCount?: number;
    filterSummary?: string;
  } = {}
): DashboardFactBundle {
  const totalRowCount = options.totalRowCount ?? profile.rowCount;
  const filterSummary =
    options.filterSummary ||
    (activeRows.length === totalRowCount
      ? `All ${totalRowCount.toLocaleString()} records`
      : `${activeRows.length.toLocaleString()} of ${totalRowCount.toLocaleString()} filtered records`);

  const facts: DashboardFact[] = [];
  const seenFactCols = new Set<string>();
  const colMap = new Map<string, SemanticColumn>(profile.columns.map((c) => [c.name, c]));

  let primaryPeriodSeries: TimePeriodPoint[] = [];

  // 1. Measure facts (strictly unique columns, never summing IDs, ratios, or mixed currencies)
  for (const colName of profile.measureCols.slice(0, 6)) {
    if (seenFactCols.has(colName)) continue;
    const meta = colMap.get(colName);
    if (!meta || meta.role === 'id') continue;
    seenFactCols.add(colName);

    if (meta.hasMixedCurrencies) {
      facts.push({
        id: `fact_measure_${colName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        label: meta.label,
        metricCol: colName,
        aggregation: 'COUNT',
        value: 0,
        formattedValue: 'Mixed currencies (FX required)',
        rowCount: activeRows.length,
        validValueCount: meta.validNumericCount,
        filterContext: filterSummary,
        formula: `BLOCKED(${colName}: mixed currencies ${meta.currencies?.join(', ')})`,
        limitation: `Multiple currencies (${meta.currencies?.join(', ')}) require FX conversion before aggregating.`,
      });
      continue;
    }

    const agg: AggregationType = meta.isAdditive ? 'SUM' : 'AVG';
    const numericVals: number[] = [];
    for (const row of activeRows) {
      const n = parseNumericOrNull(row[colName]);
      if (n !== null) numericVals.push(n);
    }

    const value = aggregateNumericList(numericVals, agg);
    const isPercent = meta.unit === '%' || meta.role === 'ratio';
    const formattedValue =
      numericVals.length === 0
        ? '—'
        : formatFactNumber(value, {
            currencySymbol: meta.currencySymbol,
            unit: meta.unit,
            isPercent: meta.unit === '%',
            percentScale: meta.percentScale,
          });

    const temporal = profile.primaryDateCol
      ? computeCalendarPeriodComparison(activeRows, profile.primaryDateCol, colName, agg, false)
      : { sparkline: [], series: [] as TimePeriodPoint[], comparison: undefined };

    if (colName === profile.primaryMeasureCol) {
      primaryPeriodSeries = temporal.series.map((pt) => ({
        ...pt,
        formattedValue: formatFactNumber(pt.value, {
          currencySymbol: meta.currencySymbol,
          unit: meta.unit,
          isPercent: meta.unit === '%',
          percentScale: meta.percentScale,
        }),
      }));
    }

    const limitations: string[] = [];
    if (meta.financialNameWithoutCurrency && !meta.currencySymbol) {
      limitations.push('Currency not specified in dataset metadata');
    }
    if (numericVals.length < activeRows.length) {
      const skipped = activeRows.length - numericVals.length;
      limitations.push(`${skipped.toLocaleString()} non-numeric or blank value(s) excluded`);
    }
    if (isPercent && agg === 'AVG') {
      limitations.push('Averaged across valid records (ratios are never summed)');
    }

    facts.push({
      id: `fact_measure_${colName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
      label: agg === 'SUM' ? `Total ${meta.label}` : `Average ${meta.label}`,
      metricCol: colName,
      aggregation: agg,
      value,
      formattedValue,
      unit: meta.unit,
      currencyCode: meta.currencyCode,
      currencySymbol: meta.currencySymbol,
      rowCount: activeRows.length,
      validValueCount: numericVals.length,
      filterContext: filterSummary,
      formula: `${agg}(${colName})`,
      comparison: temporal.comparison,
      sparkline: temporal.sparkline,
      limitation: limitations.length > 0 ? limitations.join('; ') : undefined,
    });
  }

  // 2. Record Count fact (always valid)
  const recordTemporal = profile.primaryDateCol
    ? computeCalendarPeriodComparison(activeRows, profile.primaryDateCol, '__RECORD_COUNT__', 'COUNT', true)
    : { sparkline: [], series: [] as TimePeriodPoint[], comparison: undefined };

  if (primaryPeriodSeries.length === 0 && recordTemporal.series.length > 0) {
    primaryPeriodSeries = recordTemporal.series;
  }

  facts.push({
    id: 'fact_record_count',
    label: 'Active Records',
    metricCol: '__RECORD_COUNT__',
    aggregation: 'COUNT',
    value: activeRows.length,
    formattedValue: activeRows.length.toLocaleString(),
    rowCount: activeRows.length,
    validValueCount: activeRows.length,
    filterContext: filterSummary,
    formula: 'COUNT(*)',
    comparison: recordTemporal.comparison,
    sparkline: recordTemporal.sparkline,
  });

  // 3. Data Completeness fact (never mislabeled as business health)
  let completenessPct = profile.completenessPct;
  if (activeRows.length !== profile.rowCount && activeRows.length > 0 && profile.columnCount > 0) {
    const colNames = profile.columns.map((c) => c.name);
    let filled = 0;
    for (const row of activeRows) {
      for (const c of colNames) {
        const v = row[c];
        if (v !== null && v !== undefined && String(v).trim() !== '') filled++;
      }
    }
    completenessPct = Math.round((filled / (activeRows.length * colNames.length)) * 100);
  }

  facts.push({
    id: 'fact_data_completeness',
    label: 'Data Completeness',
    metricCol: '__COMPLETENESS__',
    aggregation: 'AVG',
    value: completenessPct,
    formattedValue: `${completenessPct}%`,
    unit: '%',
    rowCount: activeRows.length,
    validValueCount: activeRows.length,
    filterContext: filterSummary,
    formula: 'populated_cells / total_cells',
    limitation: 'Measures populated cells only, not business performance.',
  });

  // 4. Primary Entity Breakdown (full denominator + Other bucket only when additive & non-negative)
  let topEntityBreakdown: RankedBucket[] = [];
  let allEntitiesOrdered: string[] = [];
  if (profile.primaryEntityCol) {
    const primaryMeta = profile.primaryMeasureCol ? colMap.get(profile.primaryMeasureCol) : undefined;
    const agg: AggregationType = primaryMeta ? primaryMeta.defaultAggregation : 'COUNT';
    const breakdown = computeRankedBreakdown(
      activeRows,
      profile.primaryEntityCol,
      primaryMeta?.hasMixedCurrencies ? undefined : primaryMeta?.name,
      agg,
      {
        maxVisible: 5,
        includeOtherBucket: true,
        currencySymbol: primaryMeta?.currencySymbol,
        unit: primaryMeta?.unit,
        isPercent: primaryMeta?.unit === '%',
        percentScale: primaryMeta?.percentScale,
      }
    );
    topEntityBreakdown = breakdown.buckets;
    allEntitiesOrdered = breakdown.allOrderedKeys;
  }

  const factMap = new Map(facts.map((f) => [f.id, f]));

  return {
    facts,
    factMap,
    periodSeries: primaryPeriodSeries,
    topEntityBreakdown,
    allEntitiesOrdered,
    totalRowCount,
    activeRowCount: activeRows.length,
    completenessPct,
    filterSummary,
  };
}
