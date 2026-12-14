import { RawRow } from '../types';
import {
  extractDatasetDateBounds,
  computeCalendarTimeIntelligence,
  parseDateDeterministic,
  formatMonthKey,
} from './calendarEngine';
import {
  computeBivariateAnalysis,
  computeUnivariateStatistics,
} from './statisticalEngine';
import { parseNumericOrNull } from './dashboard/semanticProfile';

export interface StrategicDashboardData {
  completenessPct: number;
  completenessLabel: 'Data completeness';
  completenessStatus: 'OPTIMAL' | 'STABLE' | 'ATTENTION_REQUIRED';
  strategicKpis: {
    id: string;
    label: string;
    value: string;
    changePct: number | null;
    trend: 'up' | 'down' | 'neutral';
    subtext: string;
    hasComparison: boolean;
  }[];
  longTermTrajectory: {
    period: string;
    actual: number;
  }[];
  strategicGoals: never[];
  riskRadar: {
    name: string;
    level: 'LOW' | 'MEDIUM' | 'HIGH';
    score: number;
    description: string;
  }[];
}

export interface OperationalDashboardData {
  totalRows: number;
  datedPeriods: number;
  dateColumn?: string;
  statusColumn?: string;
  profitColumn?: string;
  negativeProfitRows: number;
  statusBreakdown: {
    name: string;
    count: number;
    pct: number;
    color: string;
  }[];
  operationalTimeline: {
    timestamp: string;
    volume: number;
  }[];
}

export interface AnalyticalDashboardData {
  correlationMetrics: {
    xVar: string;
    yVar: string;
    correlationCoefficient: number | null;
    rSquared: number | null;
    slope: number | null;
    strength: 'STRONG' | 'MODERATE' | 'WEAK' | 'UNAVAILABLE';
  };
  scatterPoints: {
    x: number;
    y: number;
    label: string;
    category: string;
    isOutlier?: boolean;
  }[];
  paretoAnalysis: {
    name: string;
    value: number;
    cumulativeValue: number;
    cumulativePct: number;
  }[];
  heatMap: {
    rowDim: string;
    colDim: string;
    rows: string[];
    cols: string[];
    matrix: { row: string; col: string; value: number; intensity: number }[];
  };
  statisticalSummary: {
    mean: number | null;
    median: number | null;
    stdDev: number | null;
    skewness: string;
    iqrOutlierCount: number;
  };
}

export interface TacticalDashboardData {
  categoryVolumes: { category: string; value: number; sharePct?: number }[];
  periodChanges: {
    metric: string;
    priorPeriod: string;
    currentPeriod: string;
    deltaPct: number | null;
    favorable: boolean;
  }[];
}

/**
 * Computes all executive dashboard views strictly and purely from the user's dataset.
 * ZERO fake data, ZERO mock arrays, ZERO hardcoded synthetic records.
 */
export function computeDashboardEngine(
  rawInputRows: RawRow[],
  revenueCol?: string,
  profitCol?: string,
  dateCol?: string,
  categoryCol?: string,
  regionCol?: string
) {
  // Preserve every uploaded row. Deduplication must be an explicit, user-reviewed transform.
  const rows = rawInputRows;

  const count = rows.length;
  const cols = count > 0 ? Object.keys(rows[0]) : [];

  // Compute actual total revenue and profit strictly from dataset using international number parsing
  const totalRevenue = revenueCol
    ? rows.reduce((s, r) => {
        const n = parseNumericOrNull(r[revenueCol]);
        return n !== null ? s + n : s;
      }, 0)
    : 0;

  const totalProfit = profitCol
    ? rows.reduce((s, r) => {
        const n = parseNumericOrNull(r[profitCol]);
        return n !== null ? s + n : s;
      }, 0)
    : 0;

  const grossMargin = totalRevenue > 0 ? totalProfit / totalRevenue : 0;

  // True calendar-based time intelligence
  const effectiveDateCol = dateCol || extractDatasetDateBounds(rows).dateCol || undefined;

  const revTrend = effectiveDateCol && revenueCol
    ? computeCalendarTimeIntelligence(rows, revenueCol, effectiveDateCol, 'AUTO')
    : {
        percentageChange: null,
        signedPercentageChange: null,
        direction: 'neutral' as const,
        currentPeriodLabel: 'Total',
        comparisonPeriodLabel: 'Baseline',
        hasSufficientData: false,
      };

  const profitTrend = effectiveDateCol && profitCol
    ? computeCalendarTimeIntelligence(rows, profitCol, effectiveDateCol, 'AUTO')
    : {
        percentageChange: null,
        signedPercentageChange: null,
        direction: 'neutral' as const,
        currentPeriodLabel: 'Total',
        comparisonPeriodLabel: 'Baseline',
        hasSufficientData: false,
      };

  // Report measured cell completeness, not a synthetic business-health score.
  const cellCount = count * cols.length;
  const populatedCells = rows.reduce((sum, row) => sum + cols.filter((col) => {
    const value = row[col];
    return value !== null && value !== undefined && String(value).trim() !== '';
  }).length, 0);
  const completenessPct = cellCount ? Math.round((populatedCells / cellCount) * 100) : 0;
  const completenessStatus: 'OPTIMAL' | 'STABLE' | 'ATTENTION_REQUIRED' =
    completenessPct >= 98 ? 'OPTIMAL' : completenessPct >= 90 ? 'STABLE' : 'ATTENTION_REQUIRED';
  const validDatedRows = effectiveDateCol
    ? rows.reduce((sum, row) => sum + (parseDateDeterministic(row[effectiveDateCol]) ? 1 : 0), 0)
    : 0;
  const invalidDatePct = count > 0 && effectiveDateCol
    ? Math.round(((count - validDatedRows) / count) * 100)
    : 0;

  // Group chronological intervals for longTermTrajectory
  let periodBuckets: { period: string; rows: RawRow[] }[] = [];
  if (effectiveDateCol) {
    const pMap = new Map<string, RawRow[]>();
    for (const r of rows) {
      const d = parseDateDeterministic(r[effectiveDateCol]);
      if (d) {
        const periodKey = formatMonthKey(d);
        if (!pMap.has(periodKey)) pMap.set(periodKey, []);
        pMap.get(periodKey)!.push(r);
      }
    }
    const sortedKeys = Array.from(pMap.keys()).sort();
    periodBuckets = sortedKeys.map((k) => ({ period: k, rows: pMap.get(k)! }));
  }

  // Historical monthly observations only. Forecasts require a separately validated model.
  const strategicTrajectory = periodBuckets.map((bucket) => {
    const bRev = revenueCol
      ? bucket.rows.reduce((s, r) => {
          const n = parseNumericOrNull(r[revenueCol]);
          return n !== null ? s + n : s;
        }, 0)
      : bucket.rows.length;

    const actual = Math.round(bRev);
    return {
      period: bucket.period,
      actual,
    };
  });

  // Calculate Pareto distribution across primary category
  const primaryCatCol = categoryCol || cols.find((c) => c.toLowerCase().includes('category') || c.toLowerCase().includes('type') || c.toLowerCase().includes('segment')) || cols[0];
  const catRevMap = new Map<string, number>();

  for (const r of rows) {
    const cat = String(r[primaryCatCol] || 'Unassigned');
    const val = revenueCol ? parseNumericOrNull(r[revenueCol]) : 1;
    if (val === null) continue;
    catRevMap.set(cat, (catRevMap.get(cat) || 0) + val);
  }

  const sortedDims = Array.from(catRevMap.entries())
    .map(([name, value]) => ({ name, value: Math.round(value) }))
    .sort((a, b) => b.value - a.value);

  const totalCatVal = sortedDims.reduce((s, d) => s + d.value, 0);
  let cumSum = 0;
  const paretoAnalysis = sortedDims.map((d) => {
    cumSum += d.value;
    return {
      name: d.name,
      value: d.value,
      cumulativeValue: cumSum,
      cumulativePct: totalCatVal > 0 ? Number(((cumSum / totalCatVal) * 100).toFixed(1)) : 0,
    };
  });

  // Loss-making records count
  const lossRowsCount = profitCol
    ? rows.filter((r) => {
        const n = parseNumericOrNull(r[profitCol]);
        return n !== null && n < 0;
      }).length
    : 0;

  // 1. STRATEGIC DASHBOARD DATA
  const strategicData: StrategicDashboardData = {
    completenessPct,
    completenessLabel: 'Data completeness',
    completenessStatus,
    strategicKpis: [
      {
        id: 'skpi-rev',
        label: revenueCol ? `Total ${revenueCol}` : 'Total Records',
        value: revenueCol ? totalRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 }) : count.toLocaleString(),
        changePct: revTrend.signedPercentageChange ?? revTrend.percentageChange,
        trend: revTrend.direction,
        subtext: effectiveDateCol ? `${revTrend.comparisonPeriodLabel} -> ${revTrend.currentPeriodLabel}` : 'Dataset Baseline',
        hasComparison: Boolean(effectiveDateCol && revenueCol && revTrend.hasSufficientData && revTrend.percentageChange !== null),
      },
      {
        id: 'skpi-margin',
        label: profitCol && revenueCol ? 'Profit Margin %' : 'Profit Margin',
        value: profitCol && revenueCol && totalRevenue !== 0 ? `${(grossMargin * 100).toFixed(1)}%` : '—',
        changePct: null,
        trend: 'neutral',
        subtext: profitCol && revenueCol ? `Computed: SUM(${profitCol}) / SUM(${revenueCol})` : 'Map revenue and profit columns to calculate',
        hasComparison: false,
      },
      {
        id: 'skpi-records',
        label: 'Validated Records',
        value: count.toLocaleString(),
        changePct: null,
        trend: 'neutral',
        subtext: 'Dataset row count; duplicates are retained unless removed',
        hasComparison: false,
      },
    ],
    longTermTrajectory: strategicTrajectory,
    strategicGoals: [],
    riskRadar: [
      ...(profitCol ? [{
        name: 'Negative Profit Rows',
        level: lossRowsCount > 0 ? (lossRowsCount > count * 0.1 ? 'HIGH' as const : 'MEDIUM' as const) : 'LOW' as const,
        score: count > 0 ? Math.min(100, Math.round((lossRowsCount / count) * 100)) : 0,
        description: `${lossRowsCount} of ${count} rows have negative values in ${profitCol}; review the source context before treating these as risk.`,
      }] : []),
      ...(paretoAnalysis.length ? [{
        name: 'Category Concentration',
        level: paretoAnalysis[0].cumulativePct > 50 ? 'HIGH' as const : 'LOW' as const,
        score: Math.round(paretoAnalysis[0].cumulativePct),
        description: `Top category [${paretoAnalysis[0].name}] accounts for ${paretoAnalysis[0].cumulativePct}% of the aggregated value. Concentration alone does not establish business risk.`,
      }] : []),
      ...(effectiveDateCol ? [{
        name: 'Date Parsing Coverage',
        level: invalidDatePct > 20 ? 'HIGH' as const : invalidDatePct > 5 ? 'MEDIUM' as const : 'LOW' as const,
        score: invalidDatePct,
        description: `${validDatedRows} of ${count} rows parsed as dates from ${effectiveDateCol}; ${count - validDatedRows} row(s) could not be parsed.`,
      }] : []),
    ],
  };

  // 2. OPERATIONAL DASHBOARD DATA
  const statusCol = cols.find((c) => c.toLowerCase().includes('status') || c.toLowerCase().includes('stage') || c.toLowerCase().includes('state'));
  const statusCounts = new Map<string, number>();
  for (const r of rows) {
    if (!statusCol) break;
    const s = String(r[statusCol] ?? '').trim();
    if (!s) continue;
    statusCounts.set(s, (statusCounts.get(s) || 0) + 1);
  }

  const palette = ['#1a1a1a', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#64748b'];
  let cIdx = 0;
  const statusBreakdown = Array.from(statusCounts.entries()).map(([name, sCount]) => {
    const color = palette[cIdx % palette.length];
    cIdx++;
    return {
      name,
      count: sCount,
      pct: count > 0 ? Number(((sCount / count) * 100).toFixed(1)) : 0,
      color,
    };
  });

  const operationalTimeline = periodBuckets.map((b) => ({
    timestamp: b.period,
    volume: b.rows.length,
  }));

  const operationalData: OperationalDashboardData = {
    totalRows: count,
    datedPeriods: periodBuckets.length,
    dateColumn: effectiveDateCol,
    statusColumn: statusCol,
    profitColumn: profitCol,
    negativeProfitRows: lossRowsCount,
    statusBreakdown,
    operationalTimeline,
  };

  // 3. ANALYTICAL DASHBOARD DATA (Full-Scale Statistical Bivariate Analysis)
  const numericCols = cols.filter((col) => {
    let numCount = 0;
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      if (parseNumericOrNull(rows[i][col]) !== null) {
        numCount++;
      }
    }
    return numCount >= Math.min(rows.length, 30) * 0.8;
  });

  const xColName = revenueCol || numericCols[0] || cols[0];
  const yColName = profitCol || (numericCols.length > 1 ? numericCols[1] : numericCols[0]) || xColName;

  // Run full-dataset statistical bivariate analysis (NO 250-row truncation)
  const bivariate = computeBivariateAnalysis(rows, xColName, yColName, primaryCatCol, regionCol);

  // Compute univariate statistics on primary measure using canonical parser
  const primaryMeasureVals = rows
    .map((r) => parseNumericOrNull(r[xColName]))
    .filter((v): v is number => v !== null);
  const univarStats = computeUnivariateStatistics(primaryMeasureVals);

  // 2D Heatmap across Category vs Region (or another dimension)
  const secDimCol = regionCol || cols.find((c) => c !== primaryCatCol && (c.toLowerCase().includes('region') || c.toLowerCase().includes('segment') || c.toLowerCase().includes('type'))) || primaryCatCol;
  const topRows = Array.from(new Set(rows.map((r) => String(r[primaryCatCol] ?? 'Unassigned')))).slice(0, 5);
  const topCols = Array.from(new Set(rows.map((r) => String(r[secDimCol] ?? 'Unassigned')))).slice(0, 5);

  const heatMatrixMap = new Map<string, number>();
  for (const r of rows) {
    const rowKey = String(r[primaryCatCol] ?? 'Unassigned');
    const colKey = String(r[secDimCol] ?? 'Unassigned');
    if (topRows.includes(rowKey) && topCols.includes(colKey)) {
      const mapKey = `${rowKey}:::${colKey}`;
      const val = revenueCol ? parseNumericOrNull(r[revenueCol]) : 1;
      if (val === null) continue;
      heatMatrixMap.set(mapKey, (heatMatrixMap.get(mapKey) || 0) + val);
    }
  }

  let maxHeat = 0;
  heatMatrixMap.forEach((v) => {
    if (v > maxHeat) maxHeat = v;
  });

  const heatMatrix: AnalyticalDashboardData['heatMap']['matrix'] = [];
  topRows.forEach((rName) => {
    topCols.forEach((cName) => {
      const val = heatMatrixMap.get(`${rName}:::${cName}`) || 0;
      heatMatrix.push({
        row: rName,
        col: cName,
        value: Math.round(val),
        intensity: maxHeat > 0 ? Number((val / maxHeat).toFixed(2)) : 0,
      });
    });
  });

  const skewDisplay =
    univarStats.skewness === null || univarStats.skewness === undefined
      ? 'Unavailable'
      : `${univarStats.skewness > 0.5 ? 'Right-skewed' : univarStats.skewness < -0.5 ? 'Left-skewed' : 'Symmetric'} (${univarStats.skewness})`;

  const analyticalData: AnalyticalDashboardData = {
    correlationMetrics: {
      xVar: xColName,
      yVar: yColName,
      correlationCoefficient: bivariate.pearsonCorrelation,
      rSquared: bivariate.rSquared,
      slope: bivariate.slope,
      strength:
        bivariate.pearsonCorrelation === null
          ? 'UNAVAILABLE'
          : bivariate.strength === 'STRONG'
          ? 'STRONG'
          : bivariate.strength === 'MODERATE'
          ? 'MODERATE'
          : 'WEAK',
    },
    scatterPoints: bivariate.scatterPoints.map((p) => ({
      x: p.x,
      y: p.y,
      label: p.label,
      category: p.category || 'General',
      isOutlier: p.isOutlier,
    })),
    paretoAnalysis,
    heatMap: {
      rowDim: primaryCatCol,
      colDim: secDimCol,
      rows: topRows,
      cols: topCols,
      matrix: heatMatrix,
    },
    statisticalSummary: {
      mean: univarStats.mean !== null ? Math.round(univarStats.mean) : null,
      median: univarStats.median !== null ? Math.round(univarStats.median) : null,
      stdDev: univarStats.stdDev !== null ? Math.round(univarStats.stdDev) : null,
      skewness: skewDisplay,
      iqrOutlierCount: bivariate.outliersCount,
    },
  };

  // 4. TACTICAL DASHBOARD DATA
  const hasNegDim = sortedDims.some((d) => d.value < 0);
  const canShareTactical = !hasNegDim && totalCatVal > 0;
  const tacticalData: TacticalDashboardData = {
    categoryVolumes: sortedDims.slice(0, 10).map((d) => ({
      category: d.name,
      value: d.value,
      ...(canShareTactical ? { sharePct: Number(((d.value / totalCatVal) * 100).toFixed(1)) } : {}),
    })),
    periodChanges: effectiveDateCol ? [
      ...(revenueCol ? [{
        metric: revenueCol,
        priorPeriod: revTrend.comparisonPeriodLabel,
        currentPeriod: revTrend.currentPeriodLabel,
        deltaPct: revTrend.signedPercentageChange ?? revTrend.percentageChange,
        favorable: revTrend.direction === 'up',
      }] : []),
      ...(profitCol ? [{
        metric: profitCol,
        priorPeriod: profitTrend.comparisonPeriodLabel,
        currentPeriod: profitTrend.currentPeriodLabel,
        deltaPct: profitTrend.signedPercentageChange ?? profitTrend.percentageChange,
        favorable: profitTrend.direction === 'up',
      }] : []),
    ].filter((comparison) => comparison.priorPeriod !== 'Baseline') : [],
  };

  return {
    strategic: strategicData,
    operational: operationalData,
    analytical: analyticalData,
    tactical: tacticalData,
    strategicData,
    operationalData,
    analyticalData,
    tacticalData,
  };
}
