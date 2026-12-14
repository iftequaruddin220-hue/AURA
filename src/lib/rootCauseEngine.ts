import { RawRow, RootCauseDecomposition, SemanticMetric } from '../types';
import { parseDateDeterministic } from './calendarEngine';
import { parseInternationalNumber } from './numberParser';
import { formatNumber } from './metricEngine';
import {
  FORMULA_REGISTER,
  isCellMissing,
  type PopulationAccounting,
} from './analyticalContract';

type AnalysisStatus = RootCauseDecomposition['status'];

function unavailableResult(
  dimension: string,
  status: AnalysisStatus,
  reason: string,
  baselinePeriod = 'Unavailable',
  comparisonPeriod = 'Unavailable',
  populationAccounting?: PopulationAccounting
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
    variancePct: null,
    drivers: [],
    primaryDriverSegment: 'Unavailable',
    primaryDriverContributionPct: 0,
    narrativeExplanation: reason,
    formulaId: FORMULA_REGISTER.RCA_VARIANCE_DECOMP.id,
    formulaVersion: FORMULA_REGISTER.RCA_VARIANCE_DECOMP.version,
    populationAccounting,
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
 * calendar months using one canonical valid-row population for both headline
 * totals and every segment delta so sum(Delta_i) === Delta_total without truncation.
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

  if (
    !isCount &&
    (targetMetric.aggregation !== 'sum' ||
      targetMetric.additivity === 'non_additive_ratio' ||
      targetMetric.format === 'percentage')
  ) {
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

  const extractValidEntries = (periodRows: RawRow[]) => {
    const entries: { segment: string; value: number }[] = [];
    let valid = 0;
    let missing = 0;
    let invalid = 0;

    for (const row of periodRows) {
      const rawSegment = row[dimensionCol];
      const segment = isCellMissing(rawSegment) ? 'Unassigned' : String(rawSegment).trim();

      if (isCount) {
        valid++;
        entries.push({ segment, value: 1 });
        continue;
      }

      const rawVal = row[metricCol];
      if (isCellMissing(rawVal)) {
        missing++;
        continue;
      }
      const parsed = parseInternationalNumber(rawVal);
      if (!parsed.isValid || !Number.isFinite(parsed.value)) {
        invalid++;
        continue;
      }
      valid++;
      entries.push({ segment, value: Object.is(parsed.value, -0) ? 0 : parsed.value });
    }
    return { entries, valid, missing, invalid };
  };

  const basePop = extractValidEntries(baselineRows);
  const compPop = extractValidEntries(comparisonRows);
  const totalPeriodRows = baselineRows.length + comparisonRows.length;
  const totalValidRows = basePop.valid + compPop.valid;
  const populationAccounting: PopulationAccounting = {
    totalRows: totalPeriodRows,
    validRows: totalValidRows,
    missingRows: basePop.missing + compPop.missing,
    invalidRows: basePop.invalid + compPop.invalid,
    excludedRows: totalPeriodRows - totalValidRows,
  };

  if (totalValidRows === 0) {
    return unavailableResult(
      dimensionCol,
      'INSUFFICIENT_DATA',
      'No valid finite metric observations were found in either period.',
      monthLabel(baselineMonth),
      monthLabel(comparisonMonth),
      populationAccounting
    );
  }

  const aggregateEntriesBySegment = (entries: { segment: string; value: number }[]): Map<string, number> => {
    const totals = new Map<string, number>();
    for (const entry of entries) {
      totals.set(entry.segment, (totals.get(entry.segment) ?? 0) + entry.value);
    }
    return totals;
  };

  const baselineBySegment = aggregateEntriesBySegment(basePop.entries);
  const comparisonBySegment = aggregateEntriesBySegment(compPop.entries);

  // Derive headline totals strictly from the same validated segment sums so reconciliation is exact
  let baselineTotal = 0;
  for (const val of baselineBySegment.values()) baselineTotal += val;
  let comparisonTotal = 0;
  for (const val of comparisonBySegment.values()) comparisonTotal += val;

  const totalVariance = comparisonTotal - baselineTotal;
  const totalVariancePct = baselineTotal !== 0 ? (totalVariance / Math.abs(baselineTotal)) * 100 : null;

  const segments = new Set([...baselineBySegment.keys(), ...comparisonBySegment.keys()]);
  const drivers = [...segments]
    .map((segment) => {
      const baselineSubValue = baselineBySegment.get(segment) ?? 0;
      const comparisonSubValue = comparisonBySegment.get(segment) ?? 0;
      const varianceSubValue = comparisonSubValue - baselineSubValue;
      const contributionPct = Math.abs(totalVariance) > 1e-9 ? (varianceSubValue / totalVariance) * 100 : 0;
      const impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' =
        varianceSubValue > 1e-6 ? 'POSITIVE' : varianceSubValue < -1e-6 ? 'NEGATIVE' : 'NEUTRAL';
      return {
        segment,
        baselineSubValue: Number(baselineSubValue.toFixed(6)),
        comparisonSubValue: Number(comparisonSubValue.toFixed(6)),
        varianceSubValue: Number(varianceSubValue.toFixed(6)),
        contributionPct: Number(contributionPct.toFixed(2)),
        impact,
      };
    })
    .sort((a, b) => Math.abs(b.varianceSubValue) - Math.abs(a.varianceSubValue));

  const primaryDriver = drivers[0];
  const baselineLabel = monthLabel(baselineMonth);
  const comparisonLabel = monthLabel(comparisonMonth);
  const metricFormat = targetMetric.format === 'currency';
  const formattedBase = formatNumber(baselineTotal, metricFormat);
  const formattedComp = formatNumber(comparisonTotal, metricFormat);
  const formattedVar = formatNumber(Math.abs(totalVariance), metricFormat);
  const direction = totalVariance > 0 ? 'increased' : totalVariance < 0 ? 'declined' : 'did not change';
  const primaryContribution = primaryDriver?.contributionPct ?? 0;
  const signedPrimaryStr = `${primaryContribution >= 0 ? '+' : ''}${primaryContribution.toFixed(1)}%`;
  const variancePctText =
    totalVariancePct === null
      ? 'percentage change unavailable due to zero baseline'
      : `${totalVariancePct >= 0 ? '+' : ''}${totalVariancePct.toFixed(1)}%`;

  const narrative = `Between ${baselineLabel} and ${comparisonLabel}, ${targetMetric.name} ${direction} by ${formattedVar} (${variancePctText}), moving from ${formattedBase} to ${formattedComp}. “${primaryDriver?.segment ?? 'No segment'}” had a signed contribution to net variance of ${signedPrimaryStr} across “${dimensionCol}” (positive and negative segment contributions can offset and sum to +100% when net variance is non-zero). This is a descriptive decomposition, not a causal finding.`;

  return {
    status: 'READY',
    reason: '',
    dimension: dimensionCol,
    baselinePeriod: baselineLabel,
    comparisonPeriod: comparisonLabel,
    baselineValue: Number(baselineTotal.toFixed(6)),
    comparisonValue: Number(comparisonTotal.toFixed(6)),
    varianceValue: Number(totalVariance.toFixed(6)),
    variancePct: totalVariancePct === null ? null : Number(totalVariancePct.toFixed(2)),
    drivers,
    primaryDriverSegment: primaryDriver?.segment ?? 'No change',
    primaryDriverContributionPct: primaryContribution,
    narrativeExplanation: narrative,
    formulaId: FORMULA_REGISTER.RCA_VARIANCE_DECOMP.id,
    formulaVersion: FORMULA_REGISTER.RCA_VARIANCE_DECOMP.version,
    populationAccounting,
  };
}
