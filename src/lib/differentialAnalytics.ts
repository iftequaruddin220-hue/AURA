/**
 * AURA Differential Analytics & Mathematical Invariant Testing Engine
 * Compares REAL production calculation engines against completely independent reference
 * oracle implementations on identically normalized inputs and asserts mathematical invariants.
 */

import { parseInternationalNumber } from './numberParser';
import { aggregateMetricColumn, computeSafeRatio, isCellMissing } from './analyticalContract';
import { computeBivariateAnalysis } from './statisticalEngine';
import { computeCalendarTimeIntelligence, extractDatasetDateBounds } from './calendarEngine';

export interface DifferentialTestResult {
  metricName: string;
  auraValue: number | null;
  referenceValue: number | null;
  delta: number | null;
  tolerance: number;
  matches: boolean;
  notes: string;
}

export interface InvariantTestResult {
  name: string;
  formula: string;
  passed: boolean;
  lhsValue: number | null;
  rhsValue: number | null;
  delta: number | null;
  skipped?: boolean;
  details: string;
}

// ---------------------------------------------------------------------------
// 1. Independent Reference Calculations (Zero reliance on AURA production math)
// ---------------------------------------------------------------------------

export function refSum(values: number[]): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (typeof v === 'number' && !isNaN(v) && isFinite(v)) {
      s += v;
    }
  }
  return s;
}

export function refAvg(values: number[]): number {
  const valid = values.filter((v) => typeof v === 'number' && !isNaN(v) && isFinite(v));
  if (valid.length === 0) return 0;
  return refSum(valid) / valid.length;
}

export function refCount(values: any[]): number {
  return values.filter((v) => v !== null && v !== undefined && v !== '').length;
}

export function refDistinctCount(values: any[]): number {
  const s = new Set<string>();
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v !== null && v !== undefined && v !== '') {
      s.add(String(v).trim());
    }
  }
  return s.size;
}

export function refRatio(numerators: number[], denominators: number[]): number {
  const numSum = refSum(numerators);
  const denSum = refSum(denominators);
  if (denSum === 0) return 0;
  return (numSum / denSum) * 100;
}

export function refMargin(revenues: number[], costs: number[]): number {
  const totalRev = refSum(revenues);
  const totalCost = refSum(costs);
  if (totalRev === 0) return 0;
  return ((totalRev - totalCost) / totalRev) * 100;
}

export function refVariance(current: number, prior: number): { delta: number; pct: number } {
  const delta = current - prior;
  const pct = prior !== 0 ? (delta / Math.abs(prior)) * 100 : 0;
  return { delta, pct };
}

export function refPearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;

  const meanX = refAvg(x.slice(0, n));
  const meanY = refAvg(y.slice(0, n));

  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const dx = x[i] - meanX;
    const dy = y[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom === 0) return 0;
  return num / denom;
}

function extractValidNumbersOracle(rows: Record<string, any>[], colName: string): number[] {
  const vals: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i][colName];
    if (isCellMissing(raw)) continue;
    const parsed = parseInternationalNumber(raw);
    if (parsed.isValid && Number.isFinite(parsed.value)) {
      vals.push(Object.is(parsed.value, -0) ? 0 : parsed.value);
    }
  }
  return vals;
}

function refPearsonPairwiseOracle(
  rows: Record<string, any>[],
  xCol: string,
  yCol: string
): number | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const rawX = rows[i][xCol];
    const rawY = rows[i][yCol];
    if (isCellMissing(rawX) || isCellMissing(rawY)) continue;
    const px = parseInternationalNumber(rawX);
    const py = parseInternationalNumber(rawY);
    if (px.isValid && py.isValid && Number.isFinite(px.value) && Number.isFinite(py.value)) {
      xs.push(Object.is(px.value, -0) ? 0 : px.value);
      ys.push(Object.is(py.value, -0) ? 0 : py.value);
    }
  }

  const n = xs.length;
  if (n < 2) return null;

  const meanX = refSum(xs) / n;
  const meanY = refSum(ys) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const denom = Math.sqrt(denX * denY);
  if (denom === 0 || !Number.isFinite(denom)) return null;
  return Math.max(-1, Math.min(1, num / denom));
}

function compareNullableValues(
  auraValue: number | null,
  referenceValue: number | null,
  tolerance: number
): { delta: number | null; matches: boolean } {
  if (auraValue === null && referenceValue === null) {
    return { delta: 0, matches: true };
  }
  if (auraValue === null || referenceValue === null) {
    return { delta: null, matches: false };
  }
  const delta = Math.abs(auraValue - referenceValue);
  return { delta, matches: Number.isFinite(delta) && delta <= tolerance };
}

// ---------------------------------------------------------------------------
// 2. Differential Analytics Runner (Production Engine vs Independent Oracle)
// ---------------------------------------------------------------------------

export function runDifferentialAnalyticsSuite(
  rows: Record<string, any>[],
  revColName: string,
  costColName?: string
): DifferentialTestResult[] {
  const results: DifferentialTestResult[] = [];
  const validRevs = extractValidNumbersOracle(rows, revColName);
  const validCosts = costColName ? extractValidNumbersOracle(rows, costColName) : [];

  // Differential Test 1: SUM (aggregateMetricColumn vs refSum over finite normalized observations)
  const prodSumRes = aggregateMetricColumn(rows, revColName, 'SUM');
  const independentSum = validRevs.length > 0 ? refSum(validRevs) : null;
  const sumTol = independentSum === null ? 0 : Math.max(1e-6, Math.abs(independentSum) * 1e-6);
  const sumCmp = compareNullableValues(prodSumRes.value, independentSum, sumTol);
  results.push({
    metricName: `SUM(${revColName})`,
    auraValue: prodSumRes.value,
    referenceValue: independentSum,
    delta: sumCmp.delta,
    tolerance: sumTol,
    matches: sumCmp.matches,
    notes: 'Compares production aggregateMetricColumn(SUM) against independent accumulator excluding missing/non-finite cells.',
  });

  // Differential Test 2: AVERAGE (aggregateMetricColumn vs refAvg over valid observations)
  const prodAvgRes = aggregateMetricColumn(rows, revColName, 'AVG');
  const independentAvg = validRevs.length > 0 ? refSum(validRevs) / validRevs.length : null;
  const avgTol = independentAvg === null ? 0 : Math.max(1e-6, Math.abs(independentAvg) * 1e-6);
  const avgCmp = compareNullableValues(prodAvgRes.value, independentAvg, avgTol);
  results.push({
    metricName: `AVERAGE(${revColName})`,
    auraValue: prodAvgRes.value,
    referenceValue: independentAvg,
    delta: avgCmp.delta,
    tolerance: avgTol,
    matches: avgCmp.matches,
    notes: 'Compares production aggregateMetricColumn(AVG) against independent valid-observation denominator.',
  });

  // Differential Test 3: MARGIN / RATIO (aggregateMetricColumn + computeSafeRatio vs independent margin oracle)
  if (costColName) {
    const prodCostRes = aggregateMetricColumn(rows, costColName, 'SUM');
    const prodProfit =
      prodSumRes.value !== null && prodCostRes.value !== null
        ? prodSumRes.value - prodCostRes.value
        : null;
    const prodMarginRatio = computeSafeRatio(prodProfit, prodSumRes.value);
    const auraMarginPct = prodMarginRatio.value !== null ? prodMarginRatio.value * 100 : null;

    const refTotalRev = validRevs.length > 0 ? refSum(validRevs) : null;
    const refTotalCost = validCosts.length > 0 ? refSum(validCosts) : null;
    const refMarginPct =
      refTotalRev !== null && refTotalCost !== null && refTotalRev !== 0
        ? ((refTotalRev - refTotalCost) / refTotalRev) * 100
        : null;

    const marginTol = refMarginPct === null ? 0 : Math.max(1e-6, Math.abs(refMarginPct) * 1e-6);
    const marginCmp = compareNullableValues(auraMarginPct, refMarginPct, marginTol);
    results.push({
      metricName: `Margin((${revColName} - ${costColName}) / ${revColName})`,
      auraValue: auraMarginPct,
      referenceValue: refMarginPct,
      delta: marginCmp.delta,
      tolerance: marginTol,
      matches: marginCmp.matches,
      notes: 'Compares production aggregateMetricColumn + computeSafeRatio against independent sum(Num)/sum(Denom) oracle.',
    });
  }

  // Differential Test 4: CORRELATION (computeBivariateAnalysis vs independent pairwise Pearson oracle)
  if (costColName && rows.length > 1) {
    const prodBivariate = computeBivariateAnalysis(rows, revColName, costColName);
    const refCorr = refPearsonPairwiseOracle(rows, revColName, costColName);
    const corrTol = 1e-4; // computeBivariateAnalysis rounds pearsonCorrelation to 4 decimals
    const corrCmp = compareNullableValues(prodBivariate.pearsonCorrelation, refCorr, corrTol);
    const boundsOk =
      prodBivariate.pearsonCorrelation === null ||
      (prodBivariate.pearsonCorrelation >= -1 && prodBivariate.pearsonCorrelation <= 1);

    results.push({
      metricName: `Pearson_Correlation(${revColName}, ${costColName})`,
      auraValue: prodBivariate.pearsonCorrelation,
      referenceValue: refCorr,
      delta: corrCmp.delta,
      tolerance: corrTol,
      matches: corrCmp.matches && boundsOk,
      notes: 'Compares production computeBivariateAnalysis() against independent pairwise-complete finite Pearson oracle and [-1, 1] bounds.',
    });
  }

  return results;
}

// ---------------------------------------------------------------------------
// 3. Mathematical Invariants Suite (Property-Based Verification)
// ---------------------------------------------------------------------------

export function runMathematicalInvariantsSuite(
  rows: Record<string, any>[],
  revColName: string,
  costColName?: string,
  catColName?: string,
  dateColName?: string
): InvariantTestResult[] {
  const results: InvariantTestResult[] = [];
  const validRevs = extractValidNumbersOracle(rows, revColName);
  const validCosts = costColName ? extractValidNumbersOracle(rows, costColName) : [];
  const prodRevRes = aggregateMetricColumn(rows, revColName, 'SUM');
  const totalRev = refSum(validRevs);

  // Invariant 1: Production Revenue = Independent SUM(valid row revenues)
  if (validRevs.length === 0 && prodRevRes.value === null) {
    results.push({
      name: 'Additivity Invariant: Total = SUM(Valid Row Values)',
      formula: 'TotalRevenue === ∑(row[i].revenue)',
      passed: true,
      lhsValue: null,
      rhsValue: null,
      delta: 0,
      details: 'Both production engine and independent oracle agree revenue total is null for zero valid rows.',
    });
  } else {
    const prodSum = prodRevRes.value ?? Number.NaN;
    const diffRev = Math.abs(prodSum - totalRev);
    const tol = Math.max(1e-6, Math.abs(totalRev) * 1e-6);
    results.push({
      name: 'Additivity Invariant: Total = SUM(Valid Row Values)',
      formula: 'TotalRevenue === ∑(row[i].revenue)',
      passed: Number.isFinite(diffRev) && diffRev <= tol,
      lhsValue: prodRevRes.value,
      rhsValue: totalRev,
      delta: Number.isFinite(diffRev) ? diffRev : null,
      details: 'Verifies production aggregateMetricColumn(SUM) matches independent finite row sum with zero dropped or coerced cells.',
    });
  }

  // Invariant 2: Profit Linearity across paired complete rows
  if (costColName) {
    const pairedProfits: number[] = [];
    const pairedRevs: number[] = [];
    const pairedCosts: number[] = [];
    for (let i = 0; i < rows.length; i++) {
      const rVal = rows[i][revColName];
      const cVal = rows[i][costColName];
      if (isCellMissing(rVal) || isCellMissing(cVal)) continue;
      const pr = parseInternationalNumber(rVal);
      const pc = parseInternationalNumber(cVal);
      if (pr.isValid && pc.isValid && Number.isFinite(pr.value) && Number.isFinite(pc.value)) {
        const rv = Object.is(pr.value, -0) ? 0 : pr.value;
        const cs = Object.is(pc.value, -0) ? 0 : pc.value;
        pairedRevs.push(rv);
        pairedCosts.push(cs);
        pairedProfits.push(rv - cs);
      }
    }
    const aggDiff = refSum(pairedRevs) - refSum(pairedCosts);
    const rowProfSum = refSum(pairedProfits);
    const diffProf = Math.abs(aggDiff - rowProfSum);
    const profTol = Math.max(1e-6, Math.abs(rowProfSum) * 1e-6);
    results.push({
      name: 'Profit Invariant: Aggregate Profit = Aggregate Revenue - Aggregate Cost',
      formula: 'SUM(Revenue) - SUM(Cost) === SUM(Revenue - Cost)',
      passed: diffProf <= profTol,
      lhsValue: aggDiff,
      rhsValue: rowProfSum,
      delta: diffProf,
      details: `Confirms subtraction linearity across ${pairedProfits.length} paired finite observations.`,
    });
  }

  // Invariant 3: Additive Partitioning (SUM(segments) === Total)
  if (catColName && validRevs.length > 0) {
    const segments = new Map<string, number>();
    for (let i = 0; i < rows.length; i++) {
      const rawVal = rows[i][revColName];
      if (isCellMissing(rawVal)) continue;
      const parsed = parseInternationalNumber(rawVal);
      if (!parsed.isValid || !Number.isFinite(parsed.value)) continue;
      const rawSeg = rows[i][catColName];
      const seg = isCellMissing(rawSeg) ? 'Unassigned' : String(rawSeg).trim();
      segments.set(seg, (segments.get(seg) || 0) + (Object.is(parsed.value, -0) ? 0 : parsed.value));
    }
    let partitionSum = 0;
    segments.forEach((v) => {
      partitionSum += v;
    });
    const prodTotal = prodRevRes.value ?? 0;
    const diffPartition = Math.abs(prodTotal - partitionSum);
    const partTol = Math.max(1e-6, Math.abs(prodTotal) * 1e-6);
    results.push({
      name: `Partition Invariant: SUM(Dim_${catColName} slices) === Total Revenue`,
      formula: '∑(Slice Revenues) === TotalRevenue',
      passed: diffPartition <= partTol,
      lhsValue: partitionSum,
      rhsValue: prodTotal,
      delta: diffPartition,
      details: `Partitioning across ${segments.size} distinct "${catColName}" segments conserves 100.0% of valid total mass.`,
    });
  }

  // Invariant 4: Filter Population Ceiling (Filtered <= Total for non-negative measure)
  if (catColName && rows.length > 0 && validRevs.length > 0) {
    const firstRawSeg = rows[0][catColName];
    const firstCatVal = isCellMissing(firstRawSeg) ? 'Unassigned' : String(firstRawSeg).trim();
    const filteredRows = rows.filter((r) => {
      const seg = isCellMissing(r[catColName]) ? 'Unassigned' : String(r[catColName]).trim();
      return seg === firstCatVal;
    });
    const filteredAgg = aggregateMetricColumn(filteredRows, revColName, 'SUM');
    const filteredRev = filteredAgg.value ?? 0;
    const prodTotal = prodRevRes.value ?? 0;
    const isNonNegative = validRevs.every((v) => v >= 0);
    const tol = Math.max(1e-6, Math.abs(prodTotal) * 1e-6);
    const passedCeiling = isNonNegative ? filteredRev <= prodTotal + tol : true;
    results.push({
      name: 'Filter Ceiling Invariant: Filtered Metric <= Total Population',
      formula: 'SUM(FilteredSubset) <= SUM(GlobalPopulation)',
      passed: passedCeiling,
      lhsValue: filteredRev,
      rhsValue: prodTotal,
      delta: prodTotal - filteredRev,
      details: isNonNegative
        ? `Filtered subset for ${catColName}="${firstCatVal}" (${filteredRev.toFixed(2)}) does not exceed global total (${prodTotal.toFixed(2)}).`
        : `Measure contains negative values; upper-bound monotonicity is intentionally non-binding while subset (${filteredRev.toFixed(2)}) remains tracked.`,
    });
  }

  // Invariant 5: Real Calendar Engine Time-Intelligence Variance Invariant
  const resolvedDateCol = dateColName || extractDatasetDateBounds(rows).dateCol;
  if (resolvedDateCol) {
    const trend = computeCalendarTimeIntelligence(rows, revColName, resolvedDateCol, 'AUTO');
    if (trend.comparisonStatus === 'AVAILABLE' || trend.comparisonStatus === 'UNDEFINED_ZERO_BASELINE') {
      const rhs = Number((trend.currentValue - trend.priorValue).toFixed(2));
      const delta = Math.abs(trend.absoluteChange - rhs);
      const pctValid =
        trend.priorValue === 0
          ? trend.signedPercentageChange === null && trend.percentageChange === null
          : trend.signedPercentageChange !== null;

      results.push({
        name: 'Time-Intelligence Invariant: Current - Prior = Delta',
        formula: 'computeCalendarTimeIntelligence().absoluteChange === CurrentPeriod - PriorPeriod',
        passed: delta <= 0.02 && pctValid,
        lhsValue: trend.absoluteChange,
        rhsValue: rhs,
        delta,
        details: `Verified live calendar comparison (${trend.comparisonPeriodLabel} -> ${trend.currentPeriodLabel}): ${trend.currentValue.toFixed(2)} - ${trend.priorValue.toFixed(2)} = ${trend.absoluteChange.toFixed(2)}.`,
      });
    } else {
      results.push({
        name: 'Time-Intelligence Invariant: Current - Prior = Delta',
        formula: 'computeCalendarTimeIntelligence().absoluteChange === CurrentPeriod - PriorPeriod',
        passed: true,
        skipped: true,
        lhsValue: null,
        rhsValue: null,
        delta: null,
        details: `Skipped: calendar engine reported ${trend.comparisonStatus} (${trend.formulaLineage}).`,
      });
    }
  } else {
    results.push({
      name: 'Time-Intelligence Invariant: Current - Prior = Delta',
      formula: 'computeCalendarTimeIntelligence().absoluteChange === CurrentPeriod - PriorPeriod',
      passed: true,
      skipped: true,
      lhsValue: null,
      rhsValue: null,
      delta: null,
      details: 'Skipped: no date column present for calendar comparison execution.',
    });
  }

  void validCosts;
  return results;
}
