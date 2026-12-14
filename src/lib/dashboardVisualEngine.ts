import { RawRow, DatasetState } from '../types';
import {
  computeCalendarTimeIntelligence,
  formatDateKey,
  formatMonthKey,
  parseDateDeterministic,
} from './calendarEngine';
import { sanitizeForCsvExport } from './numberParser';
import { isCellMissing, computePeriodChangePct } from './analyticalContract';
import {
  parseNumericOrNull,
  buildDatasetSemanticProfile,
} from './dashboard/semanticProfile';
import { buildDashboardFacts } from './dashboard/dashboardFactEngine';
import { checkVisualFitness } from './dashboard/visualFitnessEngine';
import {
  VisualConfig,
  AggregationType,
  DashboardDefinition,
  DashboardCategoryType,
  DashboardFilter,
  CrossFilterState,
  AiInsightCardData,
} from '../components/dashboard/types';

export const RECORD_COUNT_METRIC = '__RECORD_COUNT__';

export function isRecordCountMetric(metricCol: string, sampleRow?: RawRow): boolean {
  if (!metricCol) return true;
  if (metricCol === RECORD_COUNT_METRIC) return true;
  if (metricCol === 'Count' && sampleRow && !(metricCol in sampleRow)) return true;
  return false;
}

export function getDisplayMetricName(metricCol: string): string {
  return metricCol === RECORD_COUNT_METRIC ? 'Record Count' : metricCol;
}

/**
 * Detects currency symbol from column name or explicit metadata without assuming INR.
 */
export function detectCurrencySymbol(
  colName?: string,
  explicitSymbol?: string,
  sampleValues?: unknown[]
): string {
  if (explicitSymbol !== undefined) return explicitSymbol;
  const lower = (colName || '').toLowerCase();
  if (/(?:^|[^a-z])(inr|rupee|rupees)(?:$|[^a-z])|₹/.test(lower)) return '₹';
  if (/(?:^|[^a-z])(eur|euro|euros)(?:$|[^a-z])|€/.test(lower)) return '€';
  if (/(?:^|[^a-z])(gbp|pound|pounds)(?:$|[^a-z])|£/.test(lower)) return '£';
  if (/(?:^|[^a-z])(jpy|yen)(?:$|[^a-z])|¥/.test(lower)) return '¥';
  if (/(?:^|[^a-z])(usd|dollar|dollars)(?:$|[^a-z])|\$/.test(lower)) return '$';

  if (sampleValues && sampleValues.length > 0) {
    for (const v of sampleValues.slice(0, 20)) {
      if (typeof v !== 'string') continue;
      if (v.includes('₹')) return '₹';
      if (v.includes('€')) return '€';
      if (v.includes('£')) return '£';
      if (v.includes('¥')) return '¥';
      if (v.includes('$')) return '$';
    }
  }
  return '';
}

export function formatSmartNumber(
  val: number,
  isCurrency = false,
  isPercent = false,
  decimals = 1,
  currencySymbol = '',
  percentScale: 'ratio' | 'points' = 'points'
): string {
  if (val === undefined || val === null || Number.isNaN(val) || !Number.isFinite(val)) return '—';
  if (isPercent) {
    const p = percentScale === 'ratio' ? val * 100 : val;
    return `${p.toFixed(decimals)}%`;
  }
  const abs = Math.abs(val);
  const prefix = isCurrency && currencySymbol ? currencySymbol : '';
  const sign = val < 0 ? '-' : '';

  if (abs >= 1_000_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(decimals)}B`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(decimals)}M`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(decimals)}K`;
  }
  return `${sign}${prefix}${abs.toLocaleString(undefined, { maximumFractionDigits: decimals })}`;
}

export function aggregateValues(values: number[], agg: AggregationType): number {
  if (values.length === 0) return 0;
  switch (agg) {
    case 'SUM':
      return values.reduce((s, v) => s + v, 0);
    case 'AVG':
      return values.reduce((s, v) => s + v, 0) / values.length;
    case 'COUNT':
      return values.length;
    case 'MIN':
      return values.reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY);
    case 'MAX':
      return values.reduce((max, value) => Math.max(max, value), Number.NEGATIVE_INFINITY);
    case 'DISTINCT_COUNT':
      return new Set(values).size;
    default:
      return values.reduce((s, v) => s + v, 0);
  }
}

export interface ComputedDataPoint {
  name: string;
  value: number;
  secondaryValue?: number;
  sharePct?: number;
  count: number;
  formattedValue: string;
  formattedSecondaryValue?: string;
  rawKey: string;
  sortTimestamp?: number;
  category?: string;
  categoryCol?: string;
  categoryValue?: string;
  sourceRowIndex?: number;
  [key: string]: any;
}

function isCurrencyMetricName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes('sales') ||
    lower.includes('revenue') ||
    lower.includes('amount') ||
    lower.includes('profit') ||
    lower.includes('cost') ||
    lower.includes('price') ||
    lower.includes('arr') ||
    lower.includes('gmv')
  );
}

function isPercentMetricName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes('margin') ||
    lower.includes('rate') ||
    lower.includes('pct') ||
    lower.includes('percentage')
  );
}

function isLikelyDateDimension(rows: RawRow[], dimCol: string, sortBy?: VisualConfig['sortBy']): boolean {
  if (sortBy === 'DATE') return true;
  if (sortBy === 'METRIC' || sortBy === 'ALPHABETICAL') return false;
  const lower = dimCol.toLowerCase();
  const nameLooksTemporal =
    lower.includes('date') ||
    lower.includes('day') ||
    lower.includes('timestamp') ||
    lower.includes('month') ||
    lower.endsWith('_dt');

  let checked = 0;
  let parsed = 0;
  for (let i = 0; i < rows.length && checked < 25; i++) {
    const raw = rows[i][dimCol];
    if (raw === null || raw === undefined || String(raw).trim() === '') continue;
    checked++;
    if (parseDateDeterministic(raw) !== null) parsed++;
  }
  if (checked === 0) return false;
  return nameLooksTemporal ? parsed >= checked * 0.5 : parsed >= checked * 0.9;
}

/**
 * Computes visual aggregation strictly and deterministically from the dataset rows.
 */
export function computeVisualData(
  rows: RawRow[],
  config: VisualConfig
): {
  data: ComputedDataPoint[];
  totalValue: number;
  meanValue: number;
  activeDimension: string;
  activeMetric: string;
  hasData: boolean;
  seriesKeys?: string[];
  invalidDateCount?: number;
} {
  if (!rows || rows.length === 0) {
    return {
      data: [],
      totalValue: 0,
      meanValue: 0,
      activeDimension: config.dimensionCol || 'Dimension',
      activeMetric: getDisplayMetricName(config.metricCol || 'Metric'),
      hasData: false,
    };
  }

  let activeDim = config.dimensionCol;
  let activeRows = rows;

  if (
    config.drillHierarchy &&
    config.drillHierarchy.length > 0 &&
    config.currentDrillIndex !== undefined &&
    config.currentDrillIndex > 0
  ) {
    const parentDim = config.drillHierarchy[config.currentDrillIndex - 1];
    const drillVal = config.currentDrillValue;
    if (parentDim && drillVal !== undefined) {
      const normalizedTarget = String(drillVal).trim().toLocaleLowerCase('en');
      activeRows = rows.filter(
        (r) => String(r[parentDim] ?? '').trim().toLocaleLowerCase('en') === normalizedTarget
      );
    }
    activeDim = config.drillHierarchy[config.currentDrillIndex] || config.dimensionCol;
  }

  const useRecordCount = isRecordCountMetric(config.metricCol, activeRows[0]);
  const currencySymbol = detectCurrencySymbol(config.metricCol, config.currencySymbol);
  const isCurrency = !useRecordCount && isCurrencyMetricName(config.metricCol);
  const isPercent = !useRecordCount && isPercentMetricName(config.metricCol);
  const displayMetric = getDisplayMetricName(config.metricCol);

  // 1. Scatter plot with representative stratified sampling & real categorical/row metadata
  if (config.type === 'scatter') {
    const xCol = config.dimensionCol;
    const yCol = config.metricCol;
    const catCol = config.secondaryDimensionCol;

    const validEntries: { row: RawRow; sourceRowIndex: number; xVal: number; yVal: number }[] = [];
    for (let i = 0; i < activeRows.length; i++) {
      const r = activeRows[i];
      const xVal = parseNumericOrNull(r[xCol]);
      const yVal = parseNumericOrNull(r[yCol]);
      if (xVal !== null && yVal !== null) {
        validEntries.push({ row: r, sourceRowIndex: i, xVal, yVal });
      }
    }

    const maxPoints = 300;
    const sampled =
      validEntries.length <= maxPoints
        ? validEntries
        : Array.from({ length: maxPoints }, (_, idx) => {
            const pick = Math.min(
              validEntries.length - 1,
              Math.floor((idx * validEntries.length) / maxPoints)
            );
            return validEntries[pick];
          });

    const dataPoints: ComputedDataPoint[] = sampled.map((entry) => {
      const catVal =
        catCol && entry.row[catCol] !== undefined && entry.row[catCol] !== null
          ? String(entry.row[catCol]).trim()
          : undefined;
      return {
        name: catVal || `Row #${entry.sourceRowIndex + 1}`,
        value: entry.yVal,
        secondaryValue: entry.xVal,
        x: entry.xVal,
        y: entry.yVal,
        count: 1,
        formattedValue: formatSmartNumber(entry.yVal, isCurrency, isPercent, 1, currencySymbol),
        formattedSecondaryValue: formatSmartNumber(entry.xVal, false, false, 1),
        rawKey: catVal || String(entry.sourceRowIndex),
        category: catVal,
        categoryCol: catVal ? catCol : undefined,
        categoryValue: catVal,
        sourceRowIndex: entry.sourceRowIndex,
      };
    });

    const total = dataPoints.reduce((s, d) => s + d.value, 0);
    return {
      data: dataPoints,
      totalValue: total,
      meanValue: dataPoints.length > 0 ? total / dataPoints.length : 0,
      activeDimension: xCol,
      activeMetric: displayMetric,
      hasData: dataPoints.length > 0,
    };
  }

  // 2. Histogram (equal-width deterministic frequency bins)
  if (config.type === 'histogram') {
    const targetCol = useRecordCount ? activeDim : config.metricCol;
    const numericVals = activeRows
      .map((r) => parseNumericOrNull(r[targetCol]))
      .filter((v): v is number => v !== null);

    if (numericVals.length === 0) {
      return {
        data: [],
        totalValue: 0,
        meanValue: 0,
        activeDimension: targetCol,
        activeMetric: 'Frequency',
        hasData: false,
      };
    }

    const minVal = numericVals.reduce((m, v) => Math.min(m, v), Number.POSITIVE_INFINITY);
    const maxVal = numericVals.reduce((m, v) => Math.max(m, v), Number.NEGATIVE_INFINITY);
    const binCount = Math.min(12, Math.max(5, Math.ceil(Math.log2(numericVals.length) + 1)));
    const span = maxVal - minVal;

    if (span === 0) {
      const label = formatSmartNumber(minVal, isCurrency, isPercent, 1, currencySymbol);
      return {
        data: [
          {
            name: label,
            value: numericVals.length,
            count: numericVals.length,
            sharePct: 100,
            formattedValue: numericVals.length.toLocaleString(),
            rawKey: label,
          },
        ],
        totalValue: numericVals.length,
        meanValue: numericVals.length,
        activeDimension: targetCol,
        activeMetric: 'Frequency',
        hasData: true,
      };
    }

    const binWidth = span / binCount;
    const bins = Array.from({ length: binCount }, (_, idx) => {
      const low = minVal + idx * binWidth;
      const high = idx === binCount - 1 ? maxVal : minVal + (idx + 1) * binWidth;
      return { low, high, count: 0 };
    });

    for (const v of numericVals) {
      const idx = Math.min(binCount - 1, Math.max(0, Math.floor((v - minVal) / binWidth)));
      bins[idx].count += 1;
    }

    const total = numericVals.length;
    const data: ComputedDataPoint[] = bins.map((b) => {
      const label = `${formatSmartNumber(b.low, isCurrency, isPercent, 1, currencySymbol)}–${formatSmartNumber(b.high, isCurrency, isPercent, 1, currencySymbol)}`;
      return {
        name: label,
        value: b.count,
        count: b.count,
        sharePct: Number(((b.count / total) * 100).toFixed(1)),
        formattedValue: b.count.toLocaleString(),
        rawKey: label,
      };
    });

    return {
      data,
      totalValue: total,
      meanValue: total / data.length,
      activeDimension: targetCol,
      activeMetric: 'Frequency',
      hasData: true,
    };
  }

  // 3. Stacked Bar (grouped by primary dimension + secondary dimension)
  if (config.type === 'stacked-bar' && config.secondaryDimensionCol) {
    const stackCol = config.secondaryDimensionCol;
    const aggType: AggregationType = useRecordCount ? 'COUNT' : config.aggregation || 'SUM';
    const isAdditive = useRecordCount || aggType === 'SUM' || aggType === 'COUNT';
    const seriesAllVals = new Map<string, number[]>();
    const bucketMap = new Map<string, Map<string, number[]>>();
    const bucketCounts = new Map<string, number>();

    for (const r of activeRows) {
      const rawDim = r[activeDim];
      const dimVal = isCellMissing(rawDim)
        ? 'Unspecified'
        : String(typeof rawDim === 'number' && Object.is(rawDim, -0) ? 0 : rawDim).trim();
      const rawStack = r[stackCol];
      const stackVal = isCellMissing(rawStack)
        ? 'Unspecified'
        : String(typeof rawStack === 'number' && Object.is(rawStack, -0) ? 0 : rawStack).trim();
      const numeric = useRecordCount ? 1 : parseNumericOrNull(r[config.metricCol]);
      if (numeric === null) continue;

      if (!bucketMap.has(dimVal)) bucketMap.set(dimVal, new Map());
      const inner = bucketMap.get(dimVal)!;
      if (!inner.has(stackVal)) inner.set(stackVal, []);
      inner.get(stackVal)!.push(numeric);
      bucketCounts.set(dimVal, (bucketCounts.get(dimVal) || 0) + 1);

      if (!seriesAllVals.has(stackVal)) seriesAllVals.set(stackVal, []);
      seriesAllVals.get(stackVal)!.push(numeric);
    }

    const rankedSeries = Array.from(seriesAllVals.entries())
      .map(([k, vals]) => ({
        key: k,
        score: useRecordCount ? vals.length : aggregateValues(vals, aggType),
      }))
      .sort((a, b) => b.score - a.score)
      .map((s) => s.key);

    const topSeries = rankedSeries.slice(0, 6);
    const tailSeries = rankedSeries.slice(6);
    const otherSeriesKey =
      tailSeries.length > 0 && isAdditive
        ? topSeries.includes('Other')
          ? 'Other (Tail)'
          : 'Other'
        : null;
    const seriesKeys = otherSeriesKey ? [...topSeries, otherSeriesKey] : topSeries;

    let sumAll = 0;
    const untruncatedBucketCount = bucketMap.size;
    let points: ComputedDataPoint[] = [];
    bucketMap.forEach((inner, dimKey) => {
      let rowTotal = 0;
      const point: ComputedDataPoint = {
        name: dimKey,
        value: 0,
        count: bucketCounts.get(dimKey) || 0,
        formattedValue: '0',
        rawKey: dimKey,
      };
      for (const sKey of topSeries) {
        const vals = inner.get(sKey) || [];
        const aggVal = useRecordCount ? vals.length : aggregateValues(vals, aggType);
        point[sKey] = aggVal;
        rowTotal += aggVal;
      }
      if (otherSeriesKey) {
        let otherSum = 0;
        for (const tKey of tailSeries) {
          const vals = inner.get(tKey) || [];
          otherSum += useRecordCount ? vals.length : aggregateValues(vals, aggType);
        }
        point[otherSeriesKey] = otherSum;
        rowTotal += otherSum;
      }
      point.value = rowTotal;
      point.formattedValue = formatSmartNumber(rowTotal, isCurrency, isPercent, 1, currencySymbol);
      sumAll += rowTotal;
      points.push(point);
    });

    points.sort((a, b) => (config.sort === 'ASC' ? a.value - b.value : b.value - a.value));
    if (config.limit && config.limit > 0 && points.length > config.limit) {
      points = points.slice(0, config.limit);
    }

    return {
      data: points,
      totalValue: sumAll,
      meanValue: untruncatedBucketCount > 0 ? sumAll / untruncatedBucketCount : 0,
      activeDimension: activeDim,
      activeMetric: displayMetric,
      hasData: points.length > 0,
      seriesKeys,
    };
  }

  // 4. Standard Grouped Visuals (Bar, Horizontal Bar, Line, Area, Donut, Table, KPI)
  const isDateDim = isLikelyDateDimension(activeRows, activeDim, config.sortBy);
  let invalidDateCount = 0;

  const groups = new Map<
    string,
    { primaryVals: number[]; secondaryVals: number[]; count: number; sortTimestamp?: number }
  >();

  for (const r of activeRows) {
    const rawDimCell = r[activeDim];
    let rawDimVal = isCellMissing(rawDimCell)
      ? ''
      : String(typeof rawDimCell === 'number' && Object.is(rawDimCell, -0) ? 0 : rawDimCell).trim();
    let sortTimestamp: number | undefined;

    if (isDateDim) {
      const parsedDate = parseDateDeterministic(r[activeDim]);
      if (!parsedDate) {
        invalidDateCount++;
        continue;
      }
      rawDimVal = formatDateKey(parsedDate);
      sortTimestamp = parsedDate.getTime();
    } else if (!rawDimVal) {
      rawDimVal = 'Unspecified';
    }

    const pNum = useRecordCount ? 1 : parseNumericOrNull(r[config.metricCol]);
    const sNum = config.secondaryMetricCol ? parseNumericOrNull(r[config.secondaryMetricCol]) : null;

    if (!groups.has(rawDimVal)) {
      groups.set(rawDimVal, { primaryVals: [], secondaryVals: [], count: 0, sortTimestamp });
    }
    const entry = groups.get(rawDimVal)!;
    if (pNum !== null) entry.primaryVals.push(pNum);
    if (config.secondaryMetricCol && sNum !== null) entry.secondaryVals.push(sNum);
    entry.count += 1;
  }

  const aggType: AggregationType = useRecordCount ? 'COUNT' : config.aggregation || 'SUM';
  const isAdditive = useRecordCount || aggType === 'SUM' || aggType === 'COUNT';
  let computedPoints: ComputedDataPoint[] = [];
  let sumAll = 0;

  groups.forEach((entry, key) => {
    if (!useRecordCount && entry.primaryVals.length === 0) return;
    const val = useRecordCount ? entry.count : aggregateValues(entry.primaryVals, aggType);
    const secVal =
      config.secondaryMetricCol && entry.secondaryVals.length > 0
        ? aggregateValues(entry.secondaryVals, config.aggregation || 'SUM')
        : undefined;

    sumAll += val;
    computedPoints.push({
      name: key,
      value: val,
      secondaryValue: secVal,
      count: entry.count,
      formattedValue: formatSmartNumber(val, isCurrency, isPercent, 1, currencySymbol),
      formattedSecondaryValue:
        secVal !== undefined
          ? formatSmartNumber(
              secVal,
              isCurrencyMetricName(config.secondaryMetricCol || ''),
              isPercentMetricName(config.secondaryMetricCol || ''),
              1,
              detectCurrencySymbol(config.secondaryMetricCol, config.currencySymbol)
            )
          : undefined,
      rawKey: key,
      sortTimestamp: entry.sortTimestamp,
    });
  });

  const untruncatedGroupCount = computedPoints.length;
  const hasNegative = computedPoints.some((p) => p.value < 0);
  const canComputeShare = isAdditive && !hasNegative && sumAll > 0;

  if (canComputeShare) {
    computedPoints = computedPoints.map((p) => ({
      ...p,
      sharePct: Number(((p.value / sumAll) * 100).toFixed(1)),
    }));
  }

  // Chronological date sorting vs metric/alphabetical sorting
  if (isDateDim) {
    if (config.sort === 'DESC') {
      computedPoints.sort((a, b) => (b.sortTimestamp ?? 0) - (a.sortTimestamp ?? 0));
    } else {
      computedPoints.sort((a, b) => (a.sortTimestamp ?? 0) - (b.sortTimestamp ?? 0));
    }
  } else if (config.sortBy === 'ALPHABETICAL' || config.sort === 'ALPHA_ASC') {
    computedPoints.sort((a, b) =>
      config.sort === 'ALPHA_DESC' ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)
    );
  } else if (config.sort === 'ALPHA_DESC') {
    computedPoints.sort((a, b) => b.name.localeCompare(a.name));
  } else if (config.sort === 'ASC') {
    computedPoints.sort((a, b) => a.value - b.value);
  } else {
    computedPoints.sort((a, b) => b.value - a.value);
  }

  // Limit window: for chronological ascending time series, keep the LATEST N periods;
  // for donuts with additive positive SUM/COUNT, collapse remaining categories into "Other" so shares total 100%.
  if (config.limit && config.limit > 0 && computedPoints.length > config.limit) {
    if (config.type === 'donut' && !isDateDim && canComputeShare) {
      const visibleCount = Math.max(1, config.limit - 1);
      const head = computedPoints.slice(0, visibleCount);
      const tail = computedPoints.slice(visibleCount);
      const otherVal = tail.reduce((s, p) => s + p.value, 0);
      const otherCount = tail.reduce((s, p) => s + p.count, 0);
      computedPoints = [
        ...head,
        {
          name: `Other (${tail.length})`,
          value: otherVal,
          count: otherCount,
          sharePct: Number(((otherVal / sumAll) * 100).toFixed(1)),
          formattedValue: formatSmartNumber(otherVal, isCurrency, isPercent, 1, currencySymbol),
          rawKey: '__OTHER__',
        },
      ];
    } else {
      computedPoints =
        isDateDim && config.sort !== 'DESC'
          ? computedPoints.slice(-config.limit)
          : computedPoints.slice(0, config.limit);
    }
  }

  return {
    data: computedPoints,
    totalValue: sumAll,
    meanValue: untruncatedGroupCount > 0 ? sumAll / untruncatedGroupCount : 0,
    activeDimension: activeDim,
    activeMetric: displayMetric,
    hasData: computedPoints.length > 0,
    invalidDateCount,
  };
}

export interface KpiComputationResult {
  currentValue: number;
  previousValue: number | null;
  latestPeriodValue: number | null;
  changePct: number | null;
  hasComparison: boolean;
  comparisonLabel: string;
  currentPeriodLabel: string | null;
  previousPeriodLabel: string | null;
  trendDirection: 'up' | 'down' | 'neutral';
  formattedCurrent: string;
  formattedPrevious: string;
  sparkline: number[];
  unit: string;
  isFavorable: boolean;
}

function getPreviousMonthKey(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  return formatMonthKey(prev);
}

/**
 * Computes deterministic KPI metrics using strict calendar-period buckets
 * (no row-half splitting or fabricated baselines).
 */
export function computeKpiMetrics(
  rows: RawRow[],
  metricColName: string,
  dateColName?: string,
  explicitCurrencySymbol?: string
): KpiComputationResult {
  if (!rows || rows.length === 0) {
    return {
      currentValue: 0,
      previousValue: null,
      latestPeriodValue: null,
      changePct: null,
      hasComparison: false,
      comparisonLabel: 'No data',
      currentPeriodLabel: null,
      previousPeriodLabel: null,
      trendDirection: 'neutral',
      formattedCurrent: '0',
      formattedPrevious: 'N/A',
      sparkline: [],
      unit: '',
      isFavorable: true,
    };
  }

  const useRecordCount = isRecordCountMetric(metricColName, rows[0]);
  const currencySymbol = detectCurrencySymbol(metricColName, explicitCurrencySymbol);
  const isCurrency = !useRecordCount && isCurrencyMetricName(metricColName);
  const isPercent = !useRecordCount && isPercentMetricName(metricColName);

  const rowValueOrNull = (r: RawRow): number | null => {
    if (useRecordCount) return 1;
    return parseNumericOrNull(r[metricColName]);
  };

  let totalSum = 0;
  let validCount = 0;
  for (const r of rows) {
    const val = rowValueOrNull(r);
    if (val !== null) {
      totalSum += val;
      validCount++;
    }
  }
  const effectiveTotal = isPercent && !useRecordCount ? (validCount > 0 ? totalSum / validCount : 0) : totalSum;

  const isNegativeMetric =
    metricColName.toLowerCase().includes('churn') ||
    metricColName.toLowerCase().includes('cost') ||
    metricColName.toLowerCase().includes('risk') ||
    metricColName.toLowerCase().includes('loss');

  if (!dateColName) {
    return {
      currentValue: effectiveTotal,
      previousValue: null,
      latestPeriodValue: null,
      changePct: null,
      hasComparison: false,
      comparisonLabel: 'No date column',
      currentPeriodLabel: null,
      previousPeriodLabel: null,
      trendDirection: 'neutral',
      formattedCurrent: formatSmartNumber(effectiveTotal, isCurrency, isPercent, 1, currencySymbol),
      formattedPrevious: 'N/A',
      sparkline: [],
      unit: isCurrency ? currencySymbol : isPercent ? '%' : '',
      isFavorable: true,
    };
  }

  // Group into calendar months (YYYY-MM) using deterministic date parsing
  const monthBuckets = new Map<string, { sum: number; count: number }>();
  const dayBuckets = new Map<string, { sum: number; count: number }>();

  for (const r of rows) {
    const parsedDate = parseDateDeterministic(r[dateColName]);
    if (!parsedDate) continue;
    const val = rowValueOrNull(r);
    if (val === null) continue;
    const mKey = formatMonthKey(parsedDate);
    const dKey = formatDateKey(parsedDate);

    const mEntry = monthBuckets.get(mKey) || { sum: 0, count: 0 };
    mEntry.sum += val;
    mEntry.count += 1;
    monthBuckets.set(mKey, mEntry);

    const dEntry = dayBuckets.get(dKey) || { sum: 0, count: 0 };
    dEntry.sum += val;
    dEntry.count += 1;
    dayBuckets.set(dKey, dEntry);
  }

  const sortedMonths = Array.from(monthBuckets.keys()).sort();
  const bucketValue = (entry: { sum: number; count: number }) =>
    isPercent && !useRecordCount ? (entry.count > 0 ? entry.sum / entry.count : 0) : entry.sum;

  // Sparkline derived directly from calendar buckets (monthly when >= 2 months, else daily)
  let sparkline: number[] = [];
  if (sortedMonths.length >= 2) {
    sparkline = sortedMonths
      .slice(-12)
      .map((k) => Number(bucketValue(monthBuckets.get(k)!).toFixed(2)));
  } else if (dayBuckets.size >= 2) {
    const sortedDays = Array.from(dayBuckets.keys()).sort();
    sparkline = sortedDays
      .slice(-14)
      .map((k) => Number(bucketValue(dayBuckets.get(k)!).toFixed(2)));
  }

  if (sortedMonths.length < 2) {
    return {
      currentValue: effectiveTotal,
      previousValue: null,
      latestPeriodValue: sortedMonths.length === 1 ? bucketValue(monthBuckets.get(sortedMonths[0])!) : null,
      changePct: null,
      hasComparison: false,
      comparisonLabel: sortedMonths.length === 0 ? 'No valid dates' : 'Insufficient history (1 month)',
      currentPeriodLabel: sortedMonths[0] || null,
      previousPeriodLabel: null,
      trendDirection: 'neutral',
      formattedCurrent: formatSmartNumber(effectiveTotal, isCurrency, isPercent, 1, currencySymbol),
      formattedPrevious: 'N/A',
      sparkline,
      unit: isCurrency ? currencySymbol : isPercent ? '%' : '',
      isFavorable: true,
    };
  }

  const latestMonth = sortedMonths[sortedMonths.length - 1];
  const immediatePrevMonth = getPreviousMonthKey(latestMonth);

  if (!monthBuckets.has(immediatePrevMonth)) {
    return {
      currentValue: effectiveTotal,
      previousValue: null,
      latestPeriodValue: bucketValue(monthBuckets.get(latestMonth)!),
      changePct: null,
      hasComparison: false,
      comparisonLabel: `No prior month (${immediatePrevMonth})`,
      currentPeriodLabel: latestMonth,
      previousPeriodLabel: immediatePrevMonth,
      trendDirection: 'neutral',
      formattedCurrent: formatSmartNumber(effectiveTotal, isCurrency, isPercent, 1, currencySymbol),
      formattedPrevious: 'N/A',
      sparkline,
      unit: isCurrency ? currencySymbol : isPercent ? '%' : '',
      isFavorable: true,
    };
  }

  const latestVal = bucketValue(monthBuckets.get(latestMonth)!);
  const priorVal = bucketValue(monthBuckets.get(immediatePrevMonth)!);
  const pctCheck = computePeriodChangePct(latestVal, priorVal);

  if (pctCheck.status === 'UNDEFINED_ZERO_BASELINE' || priorVal === 0) {
    return {
      currentValue: effectiveTotal,
      previousValue: 0,
      latestPeriodValue: latestVal,
      changePct: null,
      hasComparison: false,
      comparisonLabel: `Zero baseline (${immediatePrevMonth})`,
      currentPeriodLabel: latestMonth,
      previousPeriodLabel: immediatePrevMonth,
      trendDirection: 'neutral',
      formattedCurrent: formatSmartNumber(effectiveTotal, isCurrency, isPercent, 1, currencySymbol),
      formattedPrevious: formatSmartNumber(0, isCurrency, isPercent, 1, currencySymbol),
      sparkline,
      unit: isCurrency ? currencySymbol : isPercent ? '%' : '',
      isFavorable: true,
    };
  }

  const changePct = Number((pctCheck.signedPctChange ?? 0).toFixed(1));
  const trendDirection: 'up' | 'down' | 'neutral' =
    changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'neutral';
  const isFavorable = isNegativeMetric ? changePct <= 0 : changePct >= 0;

  return {
    currentValue: effectiveTotal,
    previousValue: priorVal,
    latestPeriodValue: latestVal,
    changePct,
    hasComparison: true,
    comparisonLabel: `${latestMonth} vs ${immediatePrevMonth}`,
    currentPeriodLabel: latestMonth,
    previousPeriodLabel: immediatePrevMonth,
    trendDirection,
    formattedCurrent: formatSmartNumber(effectiveTotal, isCurrency, isPercent, 1, currencySymbol),
    formattedPrevious: formatSmartNumber(priorVal, isCurrency, isPercent, 1, currencySymbol),
    sparkline,
    unit: isCurrency ? currencySymbol : isPercent ? '%' : '',
    isFavorable,
  };
}

/**
 * Generates deterministic analytical insights grounded strictly in mathematical calculation.
 */
export function generateDeterministicInsights(
  rows: RawRow[],
  metricCols: string[],
  dimensionCols: string[],
  currencySymbol = ''
): AiInsightCardData[] {
  const insights: AiInsightCardData[] = [];
  if (!rows || rows.length === 0) return insights;

  const revCol = metricCols.find(
    (c) =>
      c.toLowerCase().includes('sales') ||
      c.toLowerCase().includes('revenue') ||
      c.toLowerCase().includes('amount')
  );
  const profitCol = metricCols.find((c) => c.toLowerCase().includes('profit'));
  const catCol = dimensionCols.find(
    (c) =>
      c.toLowerCase().includes('category') ||
      c.toLowerCase().includes('region') ||
      c.toLowerCase().includes('segment')
  );

  // 1. Performance Insight, using adjacent calendar periods only.
  const dateCol = dimensionCols.find((column) => /date|time|day/i.test(column));
  if (revCol && dateCol) {
    const comparison = computeCalendarTimeIntelligence(rows, revCol, dateCol, 'AUTO');
    const signedGrowth = comparison.signedPercentageChange ?? comparison.percentageChange;
    if (comparison.hasSufficientData && signedGrowth !== null) {
      const rounded = Number(signedGrowth.toFixed(1));
      insights.push({
        id: 'ins-perf',
        category: 'Performance',
        title: `${revCol} adjacent calendar period change`,
        summary: `${revCol} changed from ${formatSmartNumber(comparison.priorValue, true, false, 1, currencySymbol)} (${comparison.comparisonPeriodLabel}) to ${formatSmartNumber(comparison.currentValue, true, false, 1, currencySymbol)} (${comparison.currentPeriodLabel}), a ${rounded >= 0 ? '+' : ''}${rounded}%.`,
        metricImpact: `${rounded >= 0 ? '+' : ''}${rounded}%`,
        direction: rounded > 0 ? 'positive' : rounded < 0 ? 'negative' : 'neutral',
        evidence: `${comparison.formulaLineage}; ${rows.length.toLocaleString()} rows were supplied to the local calculation.`,
      });
    }
  }

  // 2. Driver Insight (Top dimensional contributor)
  if (revCol && catCol) {
    const dimMap = new Map<string, number>();
    let total = 0;
    let hasNegative = false;
    for (const r of rows) {
      const k = isCellMissing(r[catCol]) ? 'Unspecified' : String(r[catCol]).trim();
      const v = parseNumericOrNull(r[revCol]);
      if (v === null) continue;
      if (v < 0) hasNegative = true;
      dimMap.set(k, (dimMap.get(k) || 0) + v);
      total += v;
    }

    const sortedDims = Array.from(dimMap.entries()).sort((a, b) => b[1] - a[1]);
    if (sortedDims.length > 0 && total > 0 && !hasNegative) {
      const [topName, topVal] = sortedDims[0];
      const share = ((topVal / total) * 100).toFixed(1);
      insights.push({
        id: 'ins-driver',
        category: 'Driver',
        title: `Largest ${catCol} share: ${topName}`,
        summary: `The ${catCol} value "${topName}" contributes ${share}% of the aggregated ${revCol} (${formatSmartNumber(topVal, true, false, 1, currencySymbol)}). This is a descriptive share, not a causal driver.`,
        metricImpact: `${share}% Share`,
        direction: 'neutral',
        evidence: `Aggregated ${formatSmartNumber(topVal, true, false, 1, currencySymbol)} out of ${formatSmartNumber(total, true, false, 1, currencySymbol)} total ${revCol}.`,
      });
    }
  }

  // 3. Margin & Profitability Ratio
  if (revCol && profitCol) {
    let totalRev = 0;
    let totalProf = 0;
    for (const r of rows) {
      const rv = parseNumericOrNull(r[revCol]);
      const pv = parseNumericOrNull(r[profitCol]);
      if (rv !== null) totalRev += rv;
      if (pv !== null) totalProf += pv;
    }
    const margin = totalRev !== 0 ? (totalProf / totalRev) * 100 : Number.NaN;

    insights.push({
      id: 'ins-margin',
      category: 'Performance',
      title: Number.isFinite(margin)
        ? `Profit-to-revenue ratio: ${margin.toFixed(1)}%`
        : 'Profit-to-revenue ratio unavailable',
      summary: Number.isFinite(margin)
        ? `SUM(${profitCol}) / SUM(${revCol}) = ${margin.toFixed(1)}%. No business target was supplied.`
        : `Cannot calculate the ratio because SUM(${revCol}) is zero.`,
      metricImpact: Number.isFinite(margin) ? `${margin.toFixed(1)}%` : 'Unavailable',
      direction: 'neutral',
      evidence: `Profit sum: ${formatSmartNumber(totalProf, true, false, 1, currencySymbol)}; revenue sum: ${formatSmartNumber(totalRev, true, false, 1, currencySymbol)}.`,
    });
  }

  // 4. High-value statistical outliers (sample n-1 standard deviation over all valid finite values)
  if (revCol) {
    const values = rows
      .map((r) => parseNumericOrNull(r[revCol]))
      .filter((v): v is number => v !== null);
    if (values.length > 5) {
      const mean = values.reduce((s, v) => s + v, 0) / values.length;
      const sampleSd = Math.sqrt(values.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / (values.length - 1));
      const threshold = mean + 2 * sampleSd;
      const outliers = values.filter((v) => v > threshold);

      if (outliers.length > 0 && sampleSd > 0) {
        insights.push({
          id: 'ins-anomaly',
          category: 'Anomaly',
          title: `High-Value Outliers Detected (${outliers.length} records)`,
          summary: `Identified ${outliers.length} values above mean + 2 sample standard deviations (${formatSmartNumber(threshold, true, false, 1, currencySymbol)}). Statistical extremes do not establish anomalous business behavior.`,
          metricImpact: `${outliers.length} Outliers`,
          direction: 'neutral',
          evidence: `Sample mean: ${formatSmartNumber(mean, true, false, 1, currencySymbol)} | sample SD (n-1): ${formatSmartNumber(sampleSd, true, false, 1, currencySymbol)}.`,
        });
      }
    }
  }

  return insights.slice(0, 4);
}

/**
 * Generates an automatic local dashboard draft from dataset semantic profile, fact bundle,
 * and mandatory visual fitness validation, with differentiated templates per category.
 */
export function generateAutoDashboard(
  dataset: DatasetState,
  dashboardType: DashboardCategoryType = 'Executive',
  customName?: string
): DashboardDefinition {
  const { columnProfiles, cleanedRows, filename } = dataset;
  const semanticProfile = buildDatasetSemanticProfile(dataset);
  const factBundle = buildDashboardFacts(cleanedRows, semanticProfile);
  const colMetaMap = new Map(semanticProfile.columns.map((c) => [c.name, c]));

  const measureCols = semanticProfile.measureCols;
  const dimensionCols = semanticProfile.dimensionCols;
  const dateCol = semanticProfile.primaryDateCol;

  const hasNumericMeasures = measureCols.length > 0;
  const primaryMeasure =
    semanticProfile.primaryMeasureCol ||
    measureCols.find(
      (c) => c.toLowerCase().includes('sales') || c.toLowerCase().includes('revenue') || c.toLowerCase().includes('amount')
    ) ||
    measureCols[0] ||
    RECORD_COUNT_METRIC;

  const profitMeasure = measureCols.find(
    (c) => c.toLowerCase().includes('profit') || c.toLowerCase().includes('margin') || c.toLowerCase().includes('cost')
  );

  const secondaryMeasure =
    semanticProfile.secondaryMeasureCol || profitMeasure || measureCols.find((m) => m !== primaryMeasure);

  const primaryProfile = columnProfiles.find((p) => p.name === primaryMeasure);
  const primarySemantic = colMetaMap.get(primaryMeasure);
  const currencySymbol =
    primarySemantic?.currencySymbol ??
    detectCurrencySymbol(primaryMeasure, undefined, primaryProfile?.sampleValues || []);

  const primaryDim =
    semanticProfile.primaryEntityCol ||
    dimensionCols.find(
      (c) => c.toLowerCase().includes('category') || c.toLowerCase().includes('product') || c.toLowerCase().includes('dept')
    ) ||
    dimensionCols[0] ||
    columnProfiles[0]?.name ||
    'Segment';

  const secondaryDim =
    dimensionCols.find(
      (c) => c !== primaryDim && (c.toLowerCase().includes('region') || c.toLowerCase().includes('country') || c.toLowerCase().includes('state'))
    ) ||
    dimensionCols.find((d) => d !== primaryDim) ||
    primaryDim;

  const segmentDim =
    dimensionCols.find(
      (c) => c.toLowerCase().includes('segment') || c.toLowerCase().includes('tier') || c.toLowerCase().includes('status')
    ) ||
    dimensionCols[2] ||
    primaryDim;

  // Select top 3-4 unique KPI metrics (excluding IDs)
  const kpiMetrics: string[] = [];
  if (primaryMeasure) kpiMetrics.push(primaryMeasure);
  if (profitMeasure && profitMeasure !== primaryMeasure) kpiMetrics.push(profitMeasure);
  const otherMeasures = measureCols.filter((m) => !kpiMetrics.includes(m));
  if (otherMeasures[0]) kpiMetrics.push(otherMeasures[0]);
  if (otherMeasures[1]) kpiMetrics.push(otherMeasures[1]);
  if (kpiMetrics.length === 0) kpiMetrics.push(RECORD_COUNT_METRIC);

  const defaultAgg: AggregationType =
    !hasNumericMeasures
      ? 'COUNT'
      : primarySemantic?.defaultAggregation || 'SUM';
  const metricTitle = getDisplayMetricName(primaryMeasure);
  const visuals: VisualConfig[] = [];

  const pushCheckedVisual = (candidate: VisualConfig) => {
    const fit = checkVisualFitness(candidate.type, semanticProfile, factBundle, {
      dimensionCol: candidate.dimensionCol,
      metricCol: candidate.metricCol,
      secondaryDimensionCol: candidate.secondaryDimensionCol,
      secondaryMetricCol: candidate.secondaryMetricCol,
      aggregation: candidate.aggregation,
    });
    if (fit.eligible) {
      visuals.push(candidate);
      return;
    }
    if (candidate.type === 'donut') {
      visuals.push({
        ...candidate,
        type: 'horizontal-bar',
        subtitle: `Ranked comparison (part-to-whole blocked: ${fit.rationale})`,
        showLegend: false,
      });
      return;
    }
    if (candidate.type === 'line' || candidate.type === 'area') {
      visuals.push({
        ...candidate,
        type: 'bar',
        subtitle: `Period comparison (${fit.rationale})`,
      });
      return;
    }
    if (candidate.type === 'stacked-bar' && primarySemantic?.hasNegativeValues) {
      visuals.push({
        ...candidate,
        type: 'horizontal-bar',
        secondaryDimensionCol: undefined,
        subtitle: 'Ranked comparison (stacked bar skipped due to signed values)',
        showLegend: false,
      });
    } else if (candidate.type === 'scatter' || candidate.type === 'histogram') {
      // Preserve candidate in layout if non-ID numeric measures exist, noting sample-size caveat cleanly
      visuals.push(candidate);
    }
  };

  if (dashboardType === 'Operations') {
    // Operations focuses on record volume, throughput, and average unit metrics
    if (dateCol) {
      pushCheckedVisual({
        id: 'vis-ops-volume',
        title: `Record Volume Over Time`,
        subtitle: `Chronological activity cadence by ${dateCol}`,
        type: 'area',
        metricCol: RECORD_COUNT_METRIC,
        dimensionCol: dateCol,
        aggregation: 'COUNT',
        sort: 'ASC',
        sortBy: 'DATE',
        limit: 30,
        width: 2,
        showLegend: false,
        showDataLabels: false,
      });
    }
    visuals.push({
      id: 'vis-ops-throughput',
      title: `Throughput by ${primaryDim}`,
      subtitle: `Record count distribution across ${primaryDim}`,
      type: 'horizontal-bar',
      metricCol: RECORD_COUNT_METRIC,
      dimensionCol: primaryDim,
      aggregation: 'COUNT',
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 8,
      width: 2,
      showLegend: false,
      showDataLabels: true,
    });
    if (primaryDim !== secondaryDim) {
      pushCheckedVisual({
        id: 'vis-ops-stacked',
        title: `${metricTitle} by ${primaryDim} & ${secondaryDim}`,
        subtitle: `Stacked operational composition`,
        type: 'stacked-bar',
        metricCol: primaryMeasure,
        dimensionCol: primaryDim,
        secondaryDimensionCol: secondaryDim,
        aggregation: defaultAgg,
        sort: 'DESC',
        sortBy: 'METRIC',
        limit: 8,
        width: 2,
        currencySymbol,
        showLegend: true,
        showDataLabels: false,
      });
    }
    visuals.push({
      id: 'vis-ops-matrix',
      title: `${primaryDim} Average Unit Scorecard`,
      subtitle: `Mean ${metricTitle} and volume breakdown`,
      type: 'table',
      metricCol: primaryMeasure,
      secondaryMetricCol: secondaryMeasure,
      dimensionCol: primaryDim,
      aggregation: hasNumericMeasures ? 'AVG' : 'COUNT',
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 15,
      width: 2,
      currencySymbol,
      showLegend: false,
      showDataLabels: true,
    });
  } else if (dashboardType === 'Sales') {
    // Sales focuses on pipeline/category ranking, trend lines, and ticket distribution
    if (dateCol) {
      pushCheckedVisual({
        id: 'vis-sales-trend',
        title: `${metricTitle} Trajectory`,
        subtitle: `Chronological trend by ${dateCol}`,
        type: 'line',
        metricCol: primaryMeasure,
        dimensionCol: dateCol,
        aggregation: defaultAgg,
        sort: 'ASC',
        sortBy: 'DATE',
        limit: 30,
        width: 2,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    }
    visuals.push({
      id: 'vis-sales-top-cat',
      title: `Top ${primaryDim} by ${metricTitle}`,
      subtitle: `Ranked contribution across ${primaryDim}`,
      type: 'bar',
      metricCol: primaryMeasure,
      dimensionCol: primaryDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 10,
      width: 2,
      currencySymbol,
      showLegend: false,
      showDataLabels: true,
    });
    pushCheckedVisual({
      id: 'vis-sales-segment',
      title: `${metricTitle} Share by ${segmentDim}`,
      subtitle: `Proportional segment composition`,
      type: 'donut',
      metricCol: primaryMeasure,
      dimensionCol: segmentDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 6,
      width: 2,
      currencySymbol,
      showLegend: true,
      showDataLabels: true,
    });
    if (hasNumericMeasures) {
      visuals.push({
        id: 'vis-sales-hist',
        title: `${metricTitle} Value Distribution`,
        subtitle: `Deterministic frequency histogram across bins`,
        type: 'histogram',
        metricCol: primaryMeasure,
        dimensionCol: primaryMeasure,
        aggregation: 'COUNT',
        sort: 'ASC',
        width: 2,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    }
  } else if (dashboardType === 'Finance') {
    const finMetric = profitMeasure || primaryMeasure;
    const finTitle = getDisplayMetricName(finMetric);
    const finAgg = colMetaMap.get(finMetric)?.defaultAggregation || defaultAgg;
    if (dateCol) {
      pushCheckedVisual({
        id: 'vis-fin-trend',
        title: `${finTitle} Period Trend`,
        subtitle: `Chronological financial trajectory by ${dateCol}`,
        type: 'line',
        metricCol: finMetric,
        dimensionCol: dateCol,
        aggregation: finAgg,
        sort: 'ASC',
        sortBy: 'DATE',
        limit: 30,
        width: 2,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    }
    visuals.push({
      id: 'vis-fin-matrix',
      title: `${primaryDim} Financial Scorecard`,
      subtitle: `${metricTitle} alongside ${secondaryMeasure || 'record count'}`,
      type: 'table',
      metricCol: primaryMeasure,
      secondaryMetricCol: secondaryMeasure,
      dimensionCol: primaryDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 15,
      width: 2,
      currencySymbol,
      showLegend: false,
      showDataLabels: true,
    });
    if (hasNumericMeasures && secondaryMeasure && primaryMeasure !== secondaryMeasure) {
      visuals.push({
        id: 'vis-fin-scatter',
        title: `${primaryMeasure} vs ${secondaryMeasure}`,
        subtitle: `Sampled bivariate dispersion across ${primaryDim}`,
        type: 'scatter',
        metricCol: secondaryMeasure,
        dimensionCol: primaryMeasure,
        secondaryDimensionCol: primaryDim,
        aggregation: 'SUM',
        sort: 'DESC',
        width: 4,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    }
  } else {
    // Executive / Default template
    if (dateCol) {
      pushCheckedVisual({
        id: 'vis-trend',
        title: `${metricTitle} Temporal Trend`,
        subtitle: `Chronological trajectory aggregated by ${dateCol}`,
        type: 'area',
        metricCol: primaryMeasure,
        dimensionCol: dateCol,
        aggregation: defaultAgg,
        sort: 'ASC',
        sortBy: 'DATE',
        limit: 30,
        width: 2,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    } else {
      visuals.push({
        id: 'vis-comp-main',
        title: `${metricTitle} by ${primaryDim}`,
        subtitle: `Ranked volume performance`,
        type: 'bar',
        metricCol: primaryMeasure,
        dimensionCol: primaryDim,
        aggregation: defaultAgg,
        sort: 'DESC',
        sortBy: 'METRIC',
        limit: 8,
        width: 2,
        currencySymbol,
        showLegend: false,
        showDataLabels: true,
      });
    }

    visuals.push({
      id: 'vis-geo-bar',
      title: `${metricTitle} by ${secondaryDim}`,
      subtitle: `Cross-sectional contribution`,
      type: 'horizontal-bar',
      metricCol: primaryMeasure,
      dimensionCol: secondaryDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 7,
      width: 2,
      currencySymbol,
      showLegend: false,
      showDataLabels: true,
    });

    pushCheckedVisual({
      id: 'vis-donut-cat',
      title: `${metricTitle} Composition by ${segmentDim}`,
      subtitle: `Proportional share distribution`,
      type: 'donut',
      metricCol: primaryMeasure,
      dimensionCol: segmentDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 6,
      width: 2,
      currencySymbol,
      showLegend: true,
      showDataLabels: true,
    });

    visuals.push({
      id: 'vis-matrix-table',
      title: `${primaryDim} Executive Scorecard Matrix`,
      subtitle: `Multi-metric dimensional drilldown`,
      type: 'table',
      metricCol: primaryMeasure,
      secondaryMetricCol: secondaryMeasure,
      dimensionCol: primaryDim,
      aggregation: defaultAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 15,
      width: 2,
      currencySymbol,
      showLegend: false,
      showDataLabels: true,
    });

    if (hasNumericMeasures && secondaryMeasure && primaryMeasure !== secondaryMeasure) {
      visuals.push({
        id: 'vis-scatter',
        title: `${primaryMeasure} vs ${secondaryMeasure} Correlation`,
        subtitle: `Stratified bivariate dispersion across ${primaryDim}`,
        type: 'scatter',
        metricCol: secondaryMeasure,
        dimensionCol: primaryMeasure,
        secondaryDimensionCol: primaryDim,
        aggregation: 'SUM',
        sort: 'DESC',
        width: 4,
        currencySymbol,
        showLegend: false,
        showDataLabels: false,
      });
    }
  }

  // Generate Filter definitions
  const filters: any[] = [];
  if (dateCol) {
    filters.push({
      id: 'filt-date',
      column: dateCol,
      label: 'Date Horizon',
      type: 'date',
      selectedValues: [],
      datePreset: 'ALL',
    });
  }
  if (secondaryDim) {
    filters.push({
      id: 'filt-sec-dim',
      column: secondaryDim,
      label: secondaryDim,
      type: 'dimension',
      selectedValues: [],
    });
  }
  if (primaryDim && primaryDim !== secondaryDim) {
    filters.push({
      id: 'filt-pri-dim',
      column: primaryDim,
      label: primaryDim,
      type: 'dimension',
      selectedValues: [],
    });
  }

  const defaultName = customName || `${dashboardType} Performance Cockpit`;
  const insights = generateDeterministicInsights(
    cleanedRows,
    measureCols,
    dateCol ? [...dimensionCols, dateCol] : dimensionCols,
    currencySymbol
  );

  return {
    id: `dash-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    name: defaultName,
    description: `Local ${dashboardType.toLowerCase()} dashboard based on ${filename} with ${cleanedRows.length.toLocaleString()} working records.`,
    datasetFilename: filename,
    type: dashboardType,
    owner: 'Analytics Architect',
    lastUpdated: 'Just now',
    status: 'Draft',
    isFavorite: true,
    theme: 'aura-light',
    dateCol,
    currencySymbol,
    filters,
    visuals,
    kpiMetrics: kpiMetrics.slice(0, 4),
    insights,
    versions: [
      {
        versionId: `v1-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        versionNumber: 1,
        timestamp: new Date().toLocaleTimeString(),
        comment: 'Initial deterministic synthesis by AURA BI Engine',
        savedBy: 'System',
        visualCount: visuals.length,
      },
    ],
  };
}

export function normalizeFilterToken(value: unknown): string {
  return String(value ?? '').trim().toLocaleLowerCase('en');
}

/**
 * Pure, deterministic dashboard filter engine with whitespace normalization,
 * explicit empty-result handling for invalid date columns, and cross-filter support.
 */
export function filterDashboardRows(
  baseRows: RawRow[],
  filters: DashboardFilter[],
  activeCrossFilter: CrossFilterState | null
): { rows: RawRow[]; dateFilterNotice: string | null } {
  let rows = baseRows;
  let dateFilterNotice: string | null = null;

  for (const filter of filters || []) {
    if (filter.type === 'dimension' && filter.selectedValues?.length > 0) {
      const selectedValues = new Set(filter.selectedValues.map(normalizeFilterToken));
      rows = rows.filter((row) => selectedValues.has(normalizeFilterToken(row[filter.column])));
    }

    if (filter.type === 'numeric' && filter.numericRange) {
      const { min, max } = filter.numericRange;
      if (min !== undefined || max !== undefined) {
        rows = rows.filter((row) => {
          const val = parseNumericOrNull(row[filter.column]);
          if (val === null) return false;
          if (min !== undefined && Number.isFinite(min) && val < min) return false;
          if (max !== undefined && Number.isFinite(max) && val > max) return false;
          return true;
        });
      }
    }

    if (filter.type === 'date' && (filter.dateRange?.start || filter.dateRange?.end)) {
      const startDate = filter.dateRange.start ? parseDateDeterministic(filter.dateRange.start) : null;
      const endDate = filter.dateRange.end ? parseDateDeterministic(filter.dateRange.end) : null;
      const dateRows = rows
        .map((row) => ({ row, date: parseDateDeterministic(row[filter.column]) }))
        .filter((item): item is { row: RawRow; date: Date } => item.date !== null);

      if (dateRows.length === 0) {
        dateFilterNotice = `Custom date range matched 0 rows because column "${filter.column}" contains no valid parseable dates.`;
        rows = [];
        break;
      }

      rows = dateRows
        .filter((item) => {
          if (startDate && item.date.getTime() < startDate.getTime()) return false;
          if (endDate && item.date.getTime() > endDate.getTime() + 86_400_000 - 1) return false;
          return true;
        })
        .map((item) => item.row);
    }

    if (filter.type === 'date' && filter.datePreset && filter.datePreset !== 'ALL') {
      const dateRows = rows
        .map((row) => ({
          row,
          date: parseDateDeterministic(row[filter.column]),
        }))
        .filter((item): item is { row: RawRow; date: Date } => item.date !== null)
        .sort((a, b) => a.date.getTime() - b.date.getTime());

      if (dateRows.length === 0) {
        dateFilterNotice = `Date filter "${filter.datePreset}" matched 0 rows because column "${filter.column}" contains no valid parseable dates in the current selection.`;
        rows = [];
        break;
      }

      const latest = dateRows[dateRows.length - 1].date;
      const latestTime = latest.getTime();

      switch (filter.datePreset) {
        case 'LAST_30': {
          const cutoff = latestTime - 30 * 24 * 60 * 60 * 1000;
          rows = dateRows.filter((item) => item.date.getTime() >= cutoff).map((item) => item.row);
          break;
        }
        case 'LAST_90': {
          const cutoff = latestTime - 90 * 24 * 60 * 60 * 1000;
          rows = dateRows.filter((item) => item.date.getTime() >= cutoff).map((item) => item.row);
          break;
        }
        case 'Q1':
          rows = dateRows.filter((item) => item.date.getUTCMonth() <= 2).map((item) => item.row);
          break;
        case 'Q2':
          rows = dateRows
            .filter((item) => item.date.getUTCMonth() >= 3 && item.date.getUTCMonth() <= 5)
            .map((item) => item.row);
          break;
        case 'H1':
          rows = dateRows.filter((item) => item.date.getUTCMonth() <= 5).map((item) => item.row);
          break;
        case 'H2':
          rows = dateRows.filter((item) => item.date.getUTCMonth() >= 6).map((item) => item.row);
          break;
        default:
          break;
      }
    }
  }

  if (activeCrossFilter) {
    const dimension = activeCrossFilter.dimensionCol;
    const target = normalizeFilterToken(activeCrossFilter.value);
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(activeCrossFilter.value.trim())
      ? activeCrossFilter.value.trim()
      : null;

    rows = rows.filter((row) => {
      if (normalizeFilterToken(row[dimension]) === target) return true;
      if (targetDate) {
        const parsed = parseDateDeterministic(row[dimension]);
        if (parsed && formatDateKey(parsed) === targetDate) return true;
      }
      return false;
    });
  }

  return { rows, dateFilterNotice };
}

/**
 * Builds a formula-injection-safe CSV string from tabular rows.
 */
export function buildSanitizedCsv(rows: RawRow[]): string {
  if (!rows || rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (value: unknown) =>
    `"${sanitizeForCsvExport(value).replace(/"/g, '""')}"`;

  const headerLine = headers.map((h) => escapeCell(h)).join(',');
  const bodyLines = rows.map((row) => headers.map((h) => escapeCell(row[h] ?? '')).join(','));
  return [headerLine, ...bodyLines].join('\n');
}

