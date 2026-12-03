import { RawRow, RootCauseDecomposition, SemanticMetric } from '../types';
import { parseDateDeterministic } from './calendarEngine';
import { parseInternationalNumber } from './numberParser';
import { formatNumber } from './metricEngine';

type AnalysisStatus = RootCauseDecomposition['status'];

function unavailableResult(
  dimension: string,
  status: AnalysisStatus,
  reason: string,
  baselinePeriod = 'Unavailable',
  comparisonPeriod = 'Unavailable'
): RootCauseDecomposition {
  return {
    status,
    reason,
    dimension,
    baselinePeriod,
    comparisonPeriod,
    baselineValue: 0,
    comparisonValue: 0,
    varianceValue: 0,
    variancePct: 0,
    drivers: [],
    primaryDriverSegment: 'Unavailable',
    primaryDriverContributionPct: 0,
    narrativeExplanation: reason,
  };
}

function monthLabel(monthKey: string, lastDay?: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const monthName = new Date(Date.UTC(year, month - 1, 1)).toLocaleString('en', {
    month: 'short',
    timeZone: 'UTC',
  });
  return lastDay ? `${monthName} ${year} (1–${lastDay})` : `${monthName} ${year}`;
}

/**
 * Decompose an additive measure across a dimension for the latest two adjacent
 * calendar months. It intentionally refuses row-position comparisons and
 * non-additive ratios, for which segment variances cannot be summed meaningfully.
 */
export function runRootCauseAnalysis(
  rows: RawRow[],
  targetMetric: SemanticMetric | undefined,
  dimensionCol: string,
  dateCol?: string
): RootCauseDecomposition {
  if (!rows?.length) {
    return unavailableResult(dimensionCol, 'INSUFFICIENT_DATA', 'No rows are available for comparison.');
  }

  if (!targetMetric) {
    return unavailableResult(dimensionCol, 'INVALID_MAPPING', 'Choose a mapped additive metric before comparing drivers.');
  }

  if (!dateCol) {
    return unavailableResult(dimensionCol, 'INSUFFICIENT_DATA', 'A valid date column is required for a calendar-period comparison.');
  }

  if (!dimensionCol || !Object.prototype.hasOwnProperty.call(rows[0], dimensionCol)) {
    return unavailableResult(dimensionCol, 'INVALID_MAPPING', 'Choose a categorical dimension present in the dataset.');
  }

  const isCount = targetMetric.aggregation === 'count' || targetMetric.sourceColumn === '*';
  if (!isCount && (!targetMetric.sourceColumn || targetMetric.sourceColumn.includes(','))) {
    return unavailableResult(dimensionCol, 'INVALID_MAPPING', 'The selected metric must map to one source column.');
  }

  if (!isCount && (targetMetric.aggregation !== 'sum' || targetMetric.additivity === 'non_additive_ratio' || targetMetric.format === 'percentage')) {
    return unavailableResult(
      dimensionCol,
      'UNSUPPORTED_METRIC',
      'This view decomposes additive sums and record counts. Ratio and average metrics need a separate numerator/denominator analysis.'
    );
  }

  const metricCol = targetMetric.sourceColumn;
  if (!isCount && !Object.prototype.hasOwnProperty.call(rows[0], metricCol)) {
    return unavailableResult(dimensionCol, 'INVALID_MAPPING', `Metric column “${metricCol}” is not present in the dataset.`);
  }

  const datedRows = rows.flatMap((row) => {
    const date = parseDateDeterministic(row[dateCol]);
    if (!date) return [];
    const monthKey = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    return [{ row, date, monthKey }];
  });

  const months = [...new Set(datedRows.map(({ monthKey }) => monthKey))].sort();
  if (months.length < 2) {
    return unavailableResult(
      dimensionCol,
      'INSUFFICIENT_DATA',
      'At least two adjacent calendar months with valid dates are required. No row-order fallback is used.'
    );
  }

  const comparisonMonth = months[months.length - 1];
  const [year, month] = comparisonMonth.split('-').map(Number);
  const priorDate = new Date(Date.UTC(year, month - 2, 1));
  const baselineMonth = `${priorDate.getUTCFullYear()}-${String(priorDate.getUTCMonth() + 1).padStart(2, '0')}`;
  if (months[months.length - 2] !== baselineMonth) {
    return unavailableResult(
      dimensionCol,
      'INSUFFICIENT_DATA',
      'The latest dated month has no immediately preceding month in the data, so a period-over-period decomposition is unavailable.',
      monthLabel(baselineMonth),
      monthLabel(comparisonMonth)
    );
  }

  const comparisonRows = datedRows.filter(({ monthKey }) => monthKey === comparisonMonth).map(({ row }) => row);
  const baselineRows = datedRows.filter(({ monthKey }) => monthKey === baselineMonth).map(({ row }) => row);
  const validValue = (row: RawRow): number | null => {
    if (isCount) return 1;
    const parsed = parseInternationalNumber(row[metricCol]);
    return parsed.isValid && Number.isFinite(parsed.value) ? parsed.value : null;
  };

  const sumValues = (periodRows: RawRow[]): number => periodRows.reduce((sum, row) => sum + (validValue(row) ?? 0), 0);
  const baselineTotal = sumValues(baselineRows);
  const comparisonTotal = sumValues(comparisonRows);
  const totalVariance = comparisonTotal - baselineTotal;
  const totalVariancePct = baselineTotal !== 0 ? (totalVariance / Math.abs(baselineTotal)) * 100 : 0;

  const sumBySegment = (periodRows: RawRow[]): Map<string, number> => {
    const totals = new Map<string, number>();
    for (const row of periodRows) {
      const value = validValue(row);
      if (value === null) continue;
      const rawSegment = row[dimensionCol];
      const segment = rawSegment === null || rawSegment === undefined || String(rawSegment).trim() === ''
        ? 'Unassigned'
        : String(rawSegment).trim();
      totals.set(segment, (totals.get(segment) ?? 0) + value);
    }
    return totals;
  };

  const baselineBySegment = sumBySegment(baselineRows);
  const comparisonBySegment = sumBySegment(comparisonRows);
  const segments = new Set([...baselineBySegment.keys(), ...comparisonBySegment.keys()]);
  const drivers = [...segments].map((segment) => {
    const baselineSubValue = baselineBySegment.get(segment) ?? 0;
    const comparisonSubValue = comparisonBySegment.get(segment) ?? 0;
    const varianceSubValue = comparisonSubValue - baselineSubValue;
    const contributionPct = Math.abs(totalVariance) > 0.0001 ? (varianceSubValue / totalVariance) * 100 : 0;
    const impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' =
      varianceSubValue > 0.001 ? 'POSITIVE' : varianceSubValue < -0.001 ? 'NEGATIVE' : 'NEUTRAL';
    return {
      segment,
      baselineSubValue: Number(baselineSubValue.toFixed(2)),
      comparisonSubValue: Number(comparisonSubValue.toFixed(2)),
      varianceSubValue: Number(varianceSubValue.toFixed(2)),
      contributionPct: Number(contributionPct.toFixed(1)),
      impact,
    };
  }).sort((a, b) => Math.abs(b.varianceSubValue) - Math.abs(a.varianceSubValue));

  const primaryDriver = drivers[0];
  const baselineLabel = monthLabel(baselineMonth);
  const comparisonLabel = monthLabel(comparisonMonth);
  const metricFormat = targetMetric.format === 'currency';
  const formattedBase = formatNumber(baselineTotal, metricFormat);
  const formattedComp = formatNumber(comparisonTotal, metricFormat);
  const formattedVar = formatNumber(Math.abs(totalVariance), metricFormat);
  const direction = totalVariance > 0 ? 'increased' : totalVariance < 0 ? 'declined' : 'did not change';
  const primaryContribution = primaryDriver?.contributionPct ?? 0;
  const narrative = `Between ${baselineLabel} and ${comparisonLabel}, ${targetMetric.name} ${direction} by ${formattedVar} (${totalVariancePct >= 0 ? '+' : ''}${totalVariancePct.toFixed(1)}%), moving from ${formattedBase} to ${formattedComp}. “${primaryDriver?.segment ?? 'No segment'}” contributed ${Math.abs(primaryContribution).toFixed(1)}% of the net change across “${dimensionCol}”. This is a descriptive decomposition, not a causal finding.`;

  return {
    status: 'READY',
    reason: '',
    dimension: dimensionCol,
    baselinePeriod: baselineLabel,
    comparisonPeriod: comparisonLabel,
    baselineValue: Number(baselineTotal.toFixed(2)),
    comparisonValue: Number(comparisonTotal.toFixed(2)),
    varianceValue: Number(totalVariance.toFixed(2)),
    variancePct: Number(totalVariancePct.toFixed(2)),
    drivers: drivers.slice(0, 10),
    primaryDriverSegment: primaryDriver?.segment ?? 'No change',
    primaryDriverContributionPct: primaryContribution,
    narrativeExplanation: narrative,
  };
}
