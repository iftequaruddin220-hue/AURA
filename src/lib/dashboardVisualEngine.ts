import { RawRow, DatasetState } from '../types';
import { computeCalendarTimeIntelligence } from './calendarEngine';
import {
  VisualConfig,
  AggregationType,
  DashboardDefinition,
  DashboardCategoryType,
  AiInsightCardData,
} from '../components/dashboard/types';

export function formatSmartNumber(
  val: number,
  isCurrency = false,
  isPercent = false,
  decimals = 1
): string {
  if (val === undefined || val === null || isNaN(val)) return '0';
  if (isPercent) {
    const p = Math.abs(val) <= 1 ? val * 100 : val;
    return `${p.toFixed(decimals)}%`;
  }
  const abs = Math.abs(val);
  const prefix = isCurrency ? '₹' : '';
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
  category?: string;
  [key: string]: any;
}

/**
 * Computes visual aggregation strictly and purely from the dataset rows.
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
} {
  if (!rows || rows.length === 0) {
    return {
      data: [],
      totalValue: 0,
      meanValue: 0,
      activeDimension: config.dimensionCol || 'Dimension',
      activeMetric: config.metricCol || 'Metric',
      hasData: false,
    };
  }

  // Determine active dimension considering drill hierarchy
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
      activeRows = rows.filter((r) => String(r[parentDim]).trim() === String(drillVal).trim());
    }
    activeDim = config.drillHierarchy[config.currentDrillIndex] || config.dimensionCol;
  }

  // Handle scatter plot specifically (X and Y variables)
  if (config.type === 'scatter') {
    const xCol = config.dimensionCol;
    const yCol = config.metricCol;
    const dataPoints: ComputedDataPoint[] = [];

    for (let i = 0; i < Math.min(rows.length, 300); i++) {
      const r = rows[i];
      const xVal = Number(r[xCol]);
      const yVal = Number(r[yCol]);
      if (!isNaN(xVal) && !isNaN(yVal)) {
        dataPoints.push({
          name: `Point ${i + 1}`,
          value: yVal,
          secondaryValue: xVal,
          x: xVal,
          y: yVal,
          count: 1,
          formattedValue: formatSmartNumber(yVal),
          formattedSecondaryValue: formatSmartNumber(xVal),
          rawKey: String(i),
        });
      }
    }

    return {
      data: dataPoints,
      totalValue: dataPoints.reduce((s, d) => s + d.value, 0),
      meanValue: dataPoints.length > 0 ? dataPoints.reduce((s, d) => s + d.value, 0) / dataPoints.length : 0,
      activeDimension: xCol,
      activeMetric: yCol,
      hasData: dataPoints.length > 0,
    };
  }

  // Group by active dimension
  const groups = new Map<string, { primaryVals: number[]; secondaryVals: number[]; count: number }>();

  const isCurrency =
    config.metricCol.toLowerCase().includes('sales') ||
    config.metricCol.toLowerCase().includes('revenue') ||
    config.metricCol.toLowerCase().includes('amount') ||
    config.metricCol.toLowerCase().includes('profit') ||
    config.metricCol.toLowerCase().includes('cost');

  const isPercent =
    config.metricCol.toLowerCase().includes('margin') ||
    config.metricCol.toLowerCase().includes('rate') ||
    config.metricCol.toLowerCase().includes('pct') ||
    config.metricCol.toLowerCase().includes('percentage');

  for (const r of activeRows) {
    let rawDimVal = String(r[activeDim] !== undefined && r[activeDim] !== null ? r[activeDim] : 'Unspecified').trim();
    if (!rawDimVal) rawDimVal = 'Unspecified';

    // If activeDim looks like a date, format to readable YYYY-MM or standard
    if (
      (activeDim.toLowerCase().includes('date') || activeDim.toLowerCase().includes('day')) &&
      rawDimVal.length >= 7
    ) {
      rawDimVal = rawDimVal.substring(0, 10);
    }

    const pVal = Number(r[config.metricCol]) || 0;
    const sVal = config.secondaryMetricCol ? Number(r[config.secondaryMetricCol]) || 0 : 0;

    if (!groups.has(rawDimVal)) {
      groups.set(rawDimVal, { primaryVals: [], secondaryVals: [], count: 0 });
    }
    const entry = groups.get(rawDimVal)!;
    entry.primaryVals.push(pVal);
    if (config.secondaryMetricCol) entry.secondaryVals.push(sVal);
    entry.count += 1;
  }

  // Aggregate groups
  let computedPoints: ComputedDataPoint[] = [];
  let sumAll = 0;

  groups.forEach((entry, key) => {
    const val = aggregateValues(entry.primaryVals, config.aggregation || 'SUM');
    const secVal = config.secondaryMetricCol
      ? aggregateValues(entry.secondaryVals, config.aggregation || 'SUM')
      : undefined;

    sumAll += val;
    computedPoints.push({
      name: key,
      value: val,
      secondaryValue: secVal,
      count: entry.count,
      formattedValue: formatSmartNumber(val, isCurrency, isPercent),
      formattedSecondaryValue: secVal !== undefined ? formatSmartNumber(secVal, isCurrency, isPercent) : undefined,
      rawKey: key,
    });
  });

  // Compute share of total percentage
  if (sumAll > 0) {
    computedPoints = computedPoints.map((p) => ({
      ...p,
      sharePct: Number(((p.value / sumAll) * 100).toFixed(1)),
    }));
  }

  // Sort
  if (config.sort === 'DESC') {
    computedPoints.sort((a, b) => b.value - a.value);
  } else if (config.sort === 'ASC') {
    computedPoints.sort((a, b) => a.value - b.value);
  } else if (config.sort === 'ALPHA_ASC') {
    computedPoints.sort((a, b) => a.name.localeCompare(b.name));
  } else if (config.sort === 'ALPHA_DESC') {
    computedPoints.sort((a, b) => b.name.localeCompare(a.name));
  }

  // Limit if specified
  if (config.limit && config.limit > 0 && computedPoints.length > config.limit) {
    const top = computedPoints.slice(0, config.limit);
    computedPoints = top;
  }

  return {
    data: computedPoints,
    totalValue: sumAll,
    meanValue: computedPoints.length > 0 ? sumAll / computedPoints.length : 0,
    activeDimension: activeDim,
    activeMetric: config.metricCol,
    hasData: computedPoints.length > 0,
  };
}

/**
 * Computes deterministic KPI metrics with period comparisons and sparklines.
 */
export function computeKpiMetrics(
  rows: RawRow[],
  metricColName: string,
  dateColName?: string
): {
  currentValue: number;
  previousValue: number;
  changePct: number;
  trendDirection: 'up' | 'down' | 'neutral';
  formattedCurrent: string;
  formattedPrevious: string;
  sparkline: number[];
  unit: string;
  isFavorable: boolean;
} {
  if (!rows || rows.length === 0) {
    return {
      currentValue: 0,
      previousValue: 0,
      changePct: 0,
      trendDirection: 'neutral',
      formattedCurrent: '0',
      formattedPrevious: '0',
      sparkline: [0, 0, 0, 0],
      unit: '',
      isFavorable: true,
    };
  }

  const isCurrency =
    metricColName.toLowerCase().includes('sales') ||
    metricColName.toLowerCase().includes('revenue') ||
    metricColName.toLowerCase().includes('amount') ||
    metricColName.toLowerCase().includes('profit');

  const isPercent =
    metricColName.toLowerCase().includes('margin') ||
    metricColName.toLowerCase().includes('rate') ||
    metricColName.toLowerCase().includes('pct');

  // Sort rows chronologically if date column is present
  const sorted = dateColName
    ? [...rows].sort((a, b) => String(a[dateColName] || '').localeCompare(String(b[dateColName] || '')))
    : rows;

  const half = Math.floor(sorted.length / 2);
  const priorHalf = sorted.slice(0, half);
  const currentHalf = sorted.slice(half);

  const priorSum = priorHalf.reduce((s, r) => s + (Number(r[metricColName]) || 0), 0);
  const currentSum = currentHalf.reduce((s, r) => s + (Number(r[metricColName]) || 0), 0);

  let changePct = 0;
  if (priorSum > 0) {
    changePct = Number((((currentSum - priorSum) / priorSum) * 100).toFixed(1));
  } else if (currentSum > 0 && priorSum === 0) {
    changePct = 100;
  }

  const trendDirection = changePct > 0 ? 'up' : changePct < 0 ? 'down' : 'neutral';

  // For cost/churn, down is favorable; for revenue/profit, up is favorable
  const isNegativeMetric =
    metricColName.toLowerCase().includes('churn') ||
    metricColName.toLowerCase().includes('cost') ||
    metricColName.toLowerCase().includes('risk') ||
    metricColName.toLowerCase().includes('loss');

  const isFavorable = isNegativeMetric ? changePct <= 0 : changePct >= 0;

  // Generate 7-point sparkline from actual partitions
  const step = Math.max(1, Math.floor(sorted.length / 7));
  const sparkline: number[] = [];
  for (let i = 0; i < sorted.length; i += step) {
    const chunk = sorted.slice(i, i + step);
    const chunkVal = chunk.reduce((s, r) => s + (Number(r[metricColName]) || 0), 0);
    sparkline.push(Math.round(chunkVal));
    if (sparkline.length >= 7) break;
  }

  const totalSum = sorted.reduce((s, r) => s + (Number(r[metricColName]) || 0), 0);

  return {
    currentValue: totalSum,
    previousValue: priorSum * 2,
    changePct,
    trendDirection,
    formattedCurrent: formatSmartNumber(totalSum, isCurrency, isPercent),
    formattedPrevious: formatSmartNumber(priorSum * 2, isCurrency, isPercent),
    sparkline: sparkline.length > 0 ? sparkline : [totalSum],
    unit: isCurrency ? '₹' : isPercent ? '%' : '',
    isFavorable,
  };
}

/**
 * Generates deterministic AI Insights grounded strictly in mathematical calculation.
 */
export function generateDeterministicInsights(
  rows: RawRow[],
  metricCols: string[],
  dimensionCols: string[]
): AiInsightCardData[] {
  const insights: AiInsightCardData[] = [];
  if (!rows || rows.length === 0) return insights;

  const revCol = metricCols.find((c) =>
    c.toLowerCase().includes('sales') || c.toLowerCase().includes('revenue') || c.toLowerCase().includes('amount')
  );
  const profitCol = metricCols.find((c) => c.toLowerCase().includes('profit'));
  const catCol = dimensionCols.find((c) =>
    c.toLowerCase().includes('category') || c.toLowerCase().includes('region') || c.toLowerCase().includes('segment')
  );

  // 1. Performance Insight, using adjacent calendar periods only.
  const dateCol = dimensionCols.find((column) => /date|time|day/i.test(column));
  if (revCol && dateCol) {
    const comparison = computeCalendarTimeIntelligence(rows, revCol, dateCol, 'AUTO');
    if (comparison.hasSufficientData) {
      const growth = Number(comparison.percentageChange.toFixed(1));
      insights.push({
      id: 'ins-perf',
      category: 'Performance',
      title: `${revCol} adjacent calendar period change`,
      summary: `${revCol} changed from ${formatSmartNumber(comparison.priorValue)} (${comparison.comparisonPeriodLabel}) to ${formatSmartNumber(comparison.currentValue)} (${comparison.currentPeriodLabel}), a ${growth >= 0 ? '+' : ''}${growth}%.`,
      metricImpact: `${growth >= 0 ? '+' : ''}${growth}%`,
      direction: growth > 0 ? 'positive' : growth < 0 ? 'negative' : 'neutral',
      evidence: `${comparison.formulaLineage}; ${rows.length.toLocaleString()} rows were supplied to the local calculation.`,
      });
    }
  }

  // 2. Driver Insight (Top dimensional contributor)
  if (revCol && catCol) {
    const dimMap = new Map<string, number>();
    let total = 0;
    for (const r of rows) {
      const k = String(r[catCol] || 'Other').trim();
      const v = Number(r[revCol]) || 0;
      dimMap.set(k, (dimMap.get(k) || 0) + v);
      total += v;
    }

    const sortedDims = Array.from(dimMap.entries()).sort((a, b) => b[1] - a[1]);
    if (sortedDims.length > 0 && total > 0) {
      const [topName, topVal] = sortedDims[0];
      const share = ((topVal / total) * 100).toFixed(1);
      insights.push({
        id: 'ins-driver',
        category: 'Driver',
        title: `Largest ${catCol} share: ${topName}`,
        summary: `The ${catCol} value "${topName}" contributes ${share}% of the aggregated ${revCol} (${formatSmartNumber(topVal)}). This is a descriptive share, not a causal driver.`,
        metricImpact: `${share}% Share`,
        direction: 'neutral',
        evidence: `Aggregated ${formatSmartNumber(topVal)} out of ${formatSmartNumber(total)} total ${revCol}.`,
      });
    }
  }

  // 3. Margin & Profitability Risk or Efficiency
  if (revCol && profitCol) {
    const totalRev = rows.reduce((s, r) => s + (Number(r[revCol]) || 0), 0);
    const totalProf = rows.reduce((s, r) => s + (Number(r[profitCol]) || 0), 0);
    const margin = totalRev !== 0 ? (totalProf / totalRev) * 100 : Number.NaN;

    insights.push({
      id: 'ins-margin',
      category: 'Performance',
      title: Number.isFinite(margin) ? `Profit-to-revenue ratio: ${margin.toFixed(1)}%` : 'Profit-to-revenue ratio unavailable',
      summary: Number.isFinite(margin) ? `SUM(${profitCol}) / SUM(${revCol}) = ${margin.toFixed(1)}%. No business target was supplied.` : `Cannot calculate the ratio because SUM(${revCol}) is zero.`,
      metricImpact: Number.isFinite(margin) ? `${margin.toFixed(1)}%` : 'Unavailable',
      direction: 'neutral',
      evidence: `Profit sum: ${formatSmartNumber(totalProf)}; revenue sum: ${formatSmartNumber(totalRev)}.`,
    });
  }

  // 4. Anomaly / Statistical Variation
  if (revCol) {
    const values = rows.map((r) => Number(r[revCol]) || 0).filter((v) => v > 0);
    if (values.length > 5) {
      const mean = values.reduce((s, v) => s + v, 0) / values.length;
      const stdDev = Math.sqrt(values.reduce((s, v) => s + Math.pow(v - mean, 2), 0) / values.length);
      const threshold = mean + 2 * stdDev;
      const outliers = values.filter((v) => v > threshold);

      if (outliers.length > 0) {
        insights.push({
          id: 'ins-anomaly',
          category: 'Anomaly',
          title: `High-Value Outliers Detected (${outliers.length} records)`,
          summary: `Identified ${outliers.length} values above the local mean + 2 standard deviations threshold (${formatSmartNumber(threshold)}). Review the source context; this rule does not establish anomalous business behavior.`,
          metricImpact: `${outliers.length} Outliers`,
          direction: 'neutral',
          evidence: `Distribution mean: ${formatSmartNumber(mean)} | standard deviation: ${formatSmartNumber(stdDev)}.`,
        });
      }
    }
  }

  return insights.slice(0, 4);
}

/**
 * Generates an automatic local dashboard draft from dataset metadata.
 */
export function generateAutoDashboard(
  dataset: DatasetState,
  dashboardType: DashboardCategoryType = 'Executive',
  customName?: string
): DashboardDefinition {
  const { columnProfiles, cleanedRows, filename } = dataset;

  // Classify attributes
  const measureCols = columnProfiles
    .filter((p) => p.semanticCategory === 'MEASURE' || p.semanticCategory === 'CURRENCY' || p.inferredType === 'number')
    .map((p) => p.name);

  const dimensionCols = columnProfiles
    .filter((p) => p.semanticCategory === 'DIMENSION' || p.semanticCategory === 'CATEGORY' || p.semanticCategory === 'LOCATION' || p.semanticCategory === 'CUSTOMER' || p.semanticCategory === 'PRODUCT' || p.inferredType === 'string')
    .map((p) => p.name);

  const dateCol = columnProfiles.find(
    (p) => p.semanticCategory === 'DATE' || p.inferredType === 'date' || p.name.toLowerCase().includes('date') || p.name.toLowerCase().includes('day')
  )?.name;

  // Identify top primary measures
  const primaryMeasure =
    measureCols.find((c) => c.toLowerCase().includes('sales') || c.toLowerCase().includes('revenue') || c.toLowerCase().includes('amount')) ||
    measureCols[0] ||
    'Count';

  const profitMeasure = measureCols.find(
    (c) => c.toLowerCase().includes('profit') || c.toLowerCase().includes('margin') || c.toLowerCase().includes('cost')
  );

  const secondaryMeasure = profitMeasure || measureCols[1] || measureCols[0];

  // Identify key dimensions
  const primaryDim =
    dimensionCols.find((c) => c.toLowerCase().includes('category') || c.toLowerCase().includes('product') || c.toLowerCase().includes('dept')) ||
    dimensionCols[0] ||
    'Segment';

  const secondaryDim =
    dimensionCols.find((c) => c.toLowerCase().includes('region') || c.toLowerCase().includes('country') || c.toLowerCase().includes('state')) ||
    dimensionCols[1] ||
    dimensionCols[0];

  const segmentDim =
    dimensionCols.find((c) => c.toLowerCase().includes('segment') || c.toLowerCase().includes('tier') || c.toLowerCase().includes('status')) ||
    dimensionCols[2] ||
    dimensionCols[0];

  // Select top 3-4 KPI metrics
  const kpiMetrics: string[] = [];
  if (primaryMeasure) kpiMetrics.push(primaryMeasure);
  if (profitMeasure && profitMeasure !== primaryMeasure) kpiMetrics.push(profitMeasure);
  const otherMeasures = measureCols.filter((m) => !kpiMetrics.includes(m));
  if (otherMeasures[0]) kpiMetrics.push(otherMeasures[0]);
  if (otherMeasures[1]) kpiMetrics.push(otherMeasures[1]);

  // Build visuals based on dashboard type and data compatibility
  const visuals: VisualConfig[] = [];

  // 1. Time-series trend (if date exists) or distribution
  if (dateCol) {
    visuals.push({
      id: 'vis-trend',
      title: `${primaryMeasure} Temporal Trend`,
      subtitle: `Chronological trajectory aggregated by ${dateCol}`,
      type: 'area',
      metricCol: primaryMeasure,
      dimensionCol: dateCol,
      aggregation: 'SUM',
      sort: 'ASC',
      limit: 30,
      width: 2,
      showLegend: false,
      showDataLabels: false,
    });
  } else {
    visuals.push({
      id: 'vis-comp-main',
      title: `${primaryMeasure} by ${primaryDim}`,
      subtitle: `Ranked volume performance`,
      type: 'bar',
      metricCol: primaryMeasure,
      dimensionCol: primaryDim,
      aggregation: 'SUM',
      sort: 'DESC',
      limit: 8,
      width: 2,
      showLegend: false,
      showDataLabels: true,
    });
  }

  // 2. Geographic or Secondary Dimension Breakdown
  visuals.push({
    id: 'vis-geo-bar',
    title: `${primaryMeasure} by ${secondaryDim}`,
    subtitle: `Cross-sectional regional contribution`,
    type: 'horizontal-bar',
    metricCol: primaryMeasure,
    dimensionCol: secondaryDim,
    aggregation: 'SUM',
    sort: 'DESC',
    limit: 7,
    width: 2,
    showLegend: false,
    showDataLabels: true,
  });

  // 3. Category Contribution Donut / Composition
  visuals.push({
    id: 'vis-donut-cat',
    title: `${primaryMeasure} Composition by ${segmentDim}`,
    subtitle: `Proportional market share distribution`,
    type: 'donut',
    metricCol: primaryMeasure,
    dimensionCol: segmentDim,
    aggregation: 'SUM',
    sort: 'DESC',
    limit: 6,
    width: 2,
    showLegend: true,
    showDataLabels: true,
  });

  // 4. Matrix / Analytical Data Table
  visuals.push({
    id: 'vis-matrix-table',
    title: `${primaryDim} Executive Scorecard Matrix`,
    subtitle: `Multi-metric dimensional drilldown with conditional data bars`,
    type: 'table',
    metricCol: primaryMeasure,
    secondaryMetricCol: secondaryMeasure,
    dimensionCol: primaryDim,
    aggregation: 'SUM',
    sort: 'DESC',
    limit: 15,
    width: 2,
    showLegend: false,
    showDataLabels: true,
  });

  // 5. Scatter Plot if two distinct numeric measures exist
  if (primaryMeasure && secondaryMeasure && primaryMeasure !== secondaryMeasure) {
    visuals.push({
      id: 'vis-scatter',
      title: `${primaryMeasure} vs ${secondaryMeasure} Correlation Matrix`,
      subtitle: `Bivariate dispersion analysis with regression clustering`,
      type: 'scatter',
      metricCol: secondaryMeasure,
      dimensionCol: primaryMeasure,
      aggregation: 'SUM',
      sort: 'DESC',
      width: 4,
      showLegend: false,
      showDataLabels: false,
    });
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

  return {
    id: `dash-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    name: defaultName,
    description: `Local ${dashboardType.toLowerCase()} dashboard draft based on ${filename} with ${cleanedRows.length.toLocaleString()} working records.`,
    datasetFilename: filename,
    type: dashboardType,
    owner: 'Analytics Architect',
    lastUpdated: 'Just now',
    status: 'Draft',
    isFavorite: true,
    theme: 'aura-light',
    filters,
    visuals,
    kpiMetrics: kpiMetrics.slice(0, 4),
    versions: [
      {
        versionId: `v1-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
        versionNumber: 1,
        timestamp: new Date().toLocaleTimeString(),
        comment: 'Initial automated synthesis by AURA BI Engine',
        savedBy: 'System',
        visualCount: visuals.length,
      },
    ],
  };
}
