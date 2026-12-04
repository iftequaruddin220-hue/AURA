import type { RawRow } from '../../types';
import type { AggregationType, VisualType } from '../../components/dashboard/types';
import type { DatasetSemanticProfile, SemanticColumn } from './semanticProfile';
import type { DashboardFactBundle } from './dashboardFactEngine';

export interface VisualFitnessCandidate {
  id: string;
  visualType: VisualType;
  title: string;
  subtitle: string;
  dimensionCol: string;
  metricCol: string;
  secondaryDimensionCol?: string;
  secondaryMetricCol?: string;
  aggregation: AggregationType;
  sort: 'DESC' | 'ASC' | 'ALPHA_ASC' | 'ALPHA_DESC';
  sortBy: 'DATE' | 'METRIC' | 'ALPHABETICAL';
  limit?: number;
  width: 1 | 2 | 3 | 4;
  showLegend: boolean;
  showDataLabels: boolean;
  score: number; // 0..100
  eligible: boolean;
  rationale: string;
  warnings: string[];
}

export interface VisualFitnessCheck {
  eligible: boolean;
  score: number;
  rationale: string;
  warnings: string[];
}

/**
 * Evaluates whether a specific visual type is mathematically and visually appropriate
 * for the given columns and dataset semantics.
 */
export function checkVisualFitness(
  visualType: VisualType,
  profile: DatasetSemanticProfile,
  factBundle: DashboardFactBundle,
  params: {
    dimensionCol?: string;
    metricCol?: string;
    secondaryDimensionCol?: string;
    secondaryMetricCol?: string;
    aggregation?: AggregationType;
  }
): VisualFitnessCheck {
  const warnings: string[] = [];
  const colMap = new Map<string, SemanticColumn>(profile.columns.map((c) => [c.name, c]));
  const dimMeta = params.dimensionCol ? colMap.get(params.dimensionCol) : undefined;
  const metricMeta =
    params.metricCol && params.metricCol !== '__RECORD_COUNT__'
      ? colMap.get(params.metricCol)
      : undefined;
  const agg = params.aggregation || metricMeta?.defaultAggregation || 'COUNT';

  // Hard rule: never SUM an ID column or a ratio/rate column
  if (metricMeta && metricMeta.role === 'id' && (agg === 'SUM' || agg === 'AVG')) {
    return {
      eligible: false,
      score: 0,
      rationale: `Identifier column "${metricMeta.name}" cannot be aggregated with ${agg}.`,
      warnings: ['Identifier columns only support COUNT or DISTINCT_COUNT.'],
    };
  }
  if (metricMeta && metricMeta.role === 'ratio' && agg === 'SUM') {
    return {
      eligible: false,
      score: 0,
      rationale: `Ratio/percentage column "${metricMeta.name}" should not be summed; use AVG instead.`,
      warnings: ['Summing ratios produces distorted totals.'],
    };
  }

  if (visualType === 'line' || visualType === 'area') {
    const periodCount = factBundle.periodSeries.length;
    if (!dimMeta || dimMeta.role !== 'date') {
      return {
        eligible: false,
        score: 10,
        rationale: `${visualType} chart requires a validated date column.`,
        warnings: ['Use a bar chart for non-temporal categorical comparisons.'],
      };
    }
    if (periodCount < 4) {
      return {
        eligible: false,
        score: 25,
        rationale: `Only ${periodCount} chronological period(s) available; line/area trends require at least 4 periods.`,
        warnings: ['Fewer than 4 time periods — prefer a bar chart instead.'],
      };
    }
    return {
      eligible: true,
      score: 94,
      rationale: `${periodCount} valid chronological periods detected in ${dimMeta.label}.`,
      warnings,
    };
  }

  if (visualType === 'donut') {
    if (!dimMeta) {
      return {
        eligible: false,
        score: 0,
        rationale: 'Donut chart requires a categorical dimension.',
        warnings: [],
      };
    }
    if (metricMeta?.hasNegativeValues) {
      return {
        eligible: false,
        score: 0,
        rationale: `${metricMeta.label} contains negative values, which cannot be shown as donut slices.`,
        warnings: ['Use a horizontal bar chart when values can be negative.'],
      };
    }
    if (dimMeta.uniqueCount < 2) {
      return {
        eligible: false,
        score: 15,
        rationale: `${dimMeta.label} has fewer than 2 categories.`,
        warnings: [],
      };
    }
    if (dimMeta.uniqueCount > 5) {
      warnings.push(
        `${dimMeta.label} has ${dimMeta.uniqueCount} categories; top 4 plus an explicit "Other" bucket will be shown so shares total 100%.`
      );
      return {
        eligible: true,
        score: 76,
        rationale: `Part-to-whole composition using full-denominator shares with an Other bucket.`,
        warnings,
      };
    }
    return {
      eligible: true,
      score: 90,
      rationale: `${dimMeta.uniqueCount} non-negative categories ideal for donut part-to-whole comparison.`,
      warnings,
    };
  }

  if (visualType === 'scatter') {
    const xMeta = dimMeta;
    const yMeta = metricMeta;
    if (
      !xMeta ||
      !yMeta ||
      xMeta.name === yMeta.name ||
      xMeta.inferredType !== 'number' ||
      yMeta.inferredType !== 'number' ||
      xMeta.role === 'id' ||
      yMeta.role === 'id'
    ) {
      return {
        eligible: false,
        score: 0,
        rationale: 'Scatter chart requires two distinct numeric non-ID columns.',
        warnings: [],
      };
    }
    if (profile.rowCount < 6) {
      return {
        eligible: false,
        score: 20,
        rationale: 'At least 6 records are needed for a meaningful scatter dispersion plot.',
        warnings: [],
      };
    }
    return {
      eligible: true,
      score: 84,
      rationale: `Bivariate dispersion between ${xMeta.label} and ${yMeta.label}.`,
      warnings,
    };
  }

  if (visualType === 'histogram') {
    if (!metricMeta || metricMeta.inferredType !== 'number' || metricMeta.role === 'id') {
      return {
        eligible: false,
        score: 0,
        rationale: 'Histogram requires a numeric non-ID measure.',
        warnings: [],
      };
    }
    if (metricMeta.validNumericCount < 8) {
      return {
        eligible: false,
        score: 20,
        rationale: 'At least 8 numeric observations are required to form frequency bins.',
        warnings: [],
      };
    }
    return {
      eligible: true,
      score: 82,
      rationale: `Frequency distribution across ${metricMeta.validNumericCount.toLocaleString()} valid values of ${metricMeta.label}.`,
      warnings,
    };
  }

  if (visualType === 'stacked-bar') {
    const secMeta = params.secondaryDimensionCol ? colMap.get(params.secondaryDimensionCol) : undefined;
    if (!dimMeta || !secMeta || dimMeta.name === secMeta.name) {
      return {
        eligible: false,
        score: 0,
        rationale: 'Stacked bar requires two distinct categorical dimensions.',
        warnings: [],
      };
    }
    if (metricMeta?.hasNegativeValues) {
      return {
        eligible: false,
        score: 10,
        rationale: 'Stacked bar is misleading when negative values exist.',
        warnings: [],
      };
    }
    return {
      eligible: true,
      score: 85,
      rationale: `Multi-dimensional composition across ${dimMeta.label} and ${secMeta.label}.`,
      warnings,
    };
  }

  if (visualType === 'horizontal-bar') {
    if (!dimMeta) {
      return { eligible: false, score: 0, rationale: 'Requires a dimension column.', warnings: [] };
    }
    const preferred = dimMeta.avgLabelLength > 10 || dimMeta.uniqueCount > 6;
    return {
      eligible: true,
      score: preferred ? 92 : 84,
      rationale: preferred
        ? `Horizontal bars keep longer ${dimMeta.label} labels readable without rotation.`
        : `Clean ranked comparison across ${dimMeta.label}.`,
      warnings,
    };
  }

  if (visualType === 'bar') {
    if (!dimMeta) {
      return { eligible: false, score: 0, rationale: 'Requires a dimension column.', warnings: [] };
    }
    return {
      eligible: true,
      score: dimMeta.avgLabelLength <= 12 && dimMeta.uniqueCount <= 10 ? 90 : 78,
      rationale: `Ranked column comparison across ${dimMeta.label}.`,
      warnings,
    };
  }

  return {
    eligible: true,
    score: 80,
    rationale: `Structured ${visualType} view backed by verified dataset records.`,
    warnings,
  };
}

/**
 * Generates ranked, mathematically eligible visual candidates for a dataset.
 */
export function evaluateVisualCandidates(
  _rows: RawRow[],
  profile: DatasetSemanticProfile,
  factBundle: DashboardFactBundle
): VisualFitnessCandidate[] {
  const candidates: VisualFitnessCandidate[] = [];
  const colMap = new Map<string, SemanticColumn>(profile.columns.map((c) => [c.name, c]));
  const primaryMeasure = profile.primaryMeasureCol || '__RECORD_COUNT__';
  const primaryMeta = primaryMeasure !== '__RECORD_COUNT__' ? colMap.get(primaryMeasure) : undefined;
  const primaryAgg: AggregationType = primaryMeta ? primaryMeta.defaultAggregation : 'COUNT';
  const primaryLabel = primaryMeta ? primaryMeta.label : 'Record Count';
  const secondaryMeasure = profile.secondaryMeasureCol;
  const secondaryMeta = secondaryMeasure ? colMap.get(secondaryMeasure) : undefined;

  const primaryDim = profile.primaryEntityCol || profile.dimensionCols[0];
  const secondaryDim = profile.dimensionCols.find((d) => d !== primaryDim);
  const dateCol = profile.primaryDateCol;

  // 1. Temporal Trend (Line/Area only if >=4 periods; otherwise bar by date)
  if (dateCol) {
    const lineCheck = checkVisualFitness('area', profile, factBundle, {
      dimensionCol: dateCol,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
    });
    const visualType: VisualType = lineCheck.eligible ? 'area' : 'bar';
    candidates.push({
      id: 'cand-trend',
      visualType,
      title: `${primaryLabel} Over Time`,
      subtitle: lineCheck.eligible
        ? `Chronological trajectory across ${factBundle.periodSeries.length} periods`
        : `Period comparison by ${colMap.get(dateCol)?.label || dateCol}`,
      dimensionCol: dateCol,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
      sort: 'ASC',
      sortBy: 'DATE',
      limit: 24,
      width: 2,
      showLegend: false,
      showDataLabels: factBundle.periodSeries.length <= 8,
      score: lineCheck.eligible ? 96 : 82,
      eligible: true,
      rationale: lineCheck.eligible
        ? lineCheck.rationale
        : `${factBundle.periodSeries.length} period(s) detected; bar chart avoids implying continuous trend from sparse points.`,
      warnings: lineCheck.warnings,
    });
  }

  // 2. Primary Entity Ranked Breakdown
  if (primaryDim) {
    const dimMeta = colMap.get(primaryDim);
    const preferHorizontal = (dimMeta?.avgLabelLength ?? 0) > 10 || (dimMeta?.uniqueCount ?? 0) > 6;
    const barType: VisualType = preferHorizontal ? 'horizontal-bar' : 'bar';
    const barCheck = checkVisualFitness(barType, profile, factBundle, {
      dimensionCol: primaryDim,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
    });
    candidates.push({
      id: 'cand-primary-rank',
      visualType: barType,
      title: `${primaryLabel} by ${dimMeta?.label || primaryDim}`,
      subtitle: `Ranked contribution across ${dimMeta?.uniqueCount || 0} categories`,
      dimensionCol: primaryDim,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 8,
      width: 2,
      showLegend: false,
      showDataLabels: true,
      score: barCheck.score,
      eligible: barCheck.eligible,
      rationale: barCheck.rationale,
      warnings: barCheck.warnings,
    });
  }

  // 3. Composition Donut (only if eligible: non-negative, 2+ categories)
  const shareDim = secondaryDim || primaryDim;
  if (shareDim) {
    const donutCheck = checkVisualFitness('donut', profile, factBundle, {
      dimensionCol: shareDim,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
    });
    if (donutCheck.eligible) {
      candidates.push({
        id: 'cand-share-donut',
        visualType: 'donut',
        title: `${primaryLabel} Share by ${colMap.get(shareDim)?.label || shareDim}`,
        subtitle: 'Full-denominator part-to-whole composition',
        dimensionCol: shareDim,
        metricCol: primaryMeasure,
        aggregation: primaryAgg,
        sort: 'DESC',
        sortBy: 'METRIC',
        limit: 5,
        width: 2,
        showLegend: true,
        showDataLabels: true,
        score: donutCheck.score,
        eligible: true,
        rationale: donutCheck.rationale,
        warnings: donutCheck.warnings,
      });
    }
  }

  // 4. Stacked Bar if 2 dimensions exist and metric is non-negative
  if (primaryDim && secondaryDim) {
    const stackedCheck = checkVisualFitness('stacked-bar', profile, factBundle, {
      dimensionCol: primaryDim,
      secondaryDimensionCol: secondaryDim,
      metricCol: primaryMeasure,
      aggregation: primaryAgg,
    });
    if (stackedCheck.eligible) {
      candidates.push({
        id: 'cand-stacked',
        visualType: 'stacked-bar',
        title: `${primaryLabel} by ${colMap.get(primaryDim)?.label || primaryDim} & ${colMap.get(secondaryDim)?.label || secondaryDim}`,
        subtitle: 'Cross-dimensional composition',
        dimensionCol: primaryDim,
        secondaryDimensionCol: secondaryDim,
        metricCol: primaryMeasure,
        aggregation: primaryAgg,
        sort: 'DESC',
        sortBy: 'METRIC',
        limit: 8,
        width: 2,
        showLegend: true,
        showDataLabels: false,
        score: stackedCheck.score,
        eligible: true,
        rationale: stackedCheck.rationale,
        warnings: stackedCheck.warnings,
      });
    }
  }

  // 5. Scorecard Matrix Table
  if (primaryDim) {
    candidates.push({
      id: 'cand-scorecard-table',
      visualType: 'table',
      title: `${colMap.get(primaryDim)?.label || primaryDim} Scorecard`,
      subtitle: secondaryMeta
        ? `${primaryLabel} alongside ${secondaryMeta.label} and share`
        : `${primaryLabel}, share, and record counts`,
      dimensionCol: primaryDim,
      metricCol: primaryMeasure,
      secondaryMetricCol: secondaryMeta?.name,
      aggregation: primaryAgg,
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 12,
      width: 2,
      showLegend: false,
      showDataLabels: false,
      score: 86,
      eligible: true,
      rationale: 'Sortable summary table with direct row drill-through.',
      warnings: [],
    });
  }

  // 6. Scatter Relationship (when 2 distinct numeric measures exist)
  if (primaryMeta && secondaryMeta) {
    const scatterCheck = checkVisualFitness('scatter', profile, factBundle, {
      dimensionCol: primaryMeta.name,
      metricCol: secondaryMeta.name,
      secondaryDimensionCol: primaryDim,
    });
    if (scatterCheck.eligible) {
      candidates.push({
        id: 'cand-scatter',
        visualType: 'scatter',
        title: `${primaryMeta.label} vs. ${secondaryMeta.label}`,
        subtitle: primaryDim ? `Bivariate spread colored by ${colMap.get(primaryDim)?.label || primaryDim}` : 'Bivariate dispersion',
        dimensionCol: primaryMeta.name,
        metricCol: secondaryMeta.name,
        secondaryDimensionCol: primaryDim,
        aggregation: secondaryMeta.defaultAggregation,
        sort: 'DESC',
        sortBy: 'METRIC',
        width: 2,
        showLegend: false,
        showDataLabels: false,
        score: scatterCheck.score,
        eligible: true,
        rationale: scatterCheck.rationale,
        warnings: scatterCheck.warnings,
      });
    }
  }

  // 7. Distribution Histogram
  if (primaryMeta) {
    const histCheck = checkVisualFitness('histogram', profile, factBundle, {
      metricCol: primaryMeta.name,
    });
    if (histCheck.eligible) {
      candidates.push({
        id: 'cand-histogram',
        visualType: 'histogram',
        title: `${primaryMeta.label} Distribution`,
        subtitle: 'Equal-width frequency distribution',
        dimensionCol: primaryMeta.name,
        metricCol: primaryMeta.name,
        aggregation: 'COUNT',
        sort: 'ASC',
        sortBy: 'METRIC',
        width: 2,
        showLegend: false,
        showDataLabels: false,
        score: histCheck.score,
        eligible: true,
        rationale: histCheck.rationale,
        warnings: histCheck.warnings,
      });
    }
  }

  return candidates.sort((a, b) => b.score - a.score);
}
