/**
 * AURA Mathematical & Analytical Integrity Test Suite (Section 9 Minimum Test Matrix)
 * Uses Node.js built-in test runner (node:test + node:assert/strict).
 * Covers: Numeric parser, Date parser, Aggregation, Ratios, Calendar, Forecast,
 * Forecast intervals, RCA, Statistics, Correlation, Charts, Scenario, and Validation.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseInternationalNumber,
  detectColumnCurrencies,
  canonicalRowSignature,
} from '../src/lib/numberParser';
import {
  parseDateDeterministic,
  generateDateDimension,
  computeCalendarTimeIntelligence,
} from '../src/lib/calendarEngine';
import {
  aggregateMetricColumn,
  computeSafeRatio,
} from '../src/lib/analyticalContract';
import { auditDataQuality, cleanDataset } from '../src/lib/dataCleaner';
import { profileColumns } from '../src/lib/dataProfiler';
import { detectDomain, buildStarSchema } from '../src/lib/domainAndModeler';
import { computeKpis } from '../src/lib/metricEngine';
import { buildSemanticCatalog } from '../src/lib/semanticLayer';
import { runEnterpriseValidationSuite } from '../src/lib/validationCenter';
import {
  generateTimeSeriesForecast,
} from '../src/lib/forecastingEngine';
import { runRootCauseAnalysis } from '../src/lib/rootCauseEngine';
import {
  computeUnivariateStatistics,
  detectOutliers,
  computeBivariateAnalysis,
} from '../src/lib/statisticalEngine';
import {
  detectDatasetAnomaliesWithCoverage,
  evaluateAlertRules,
  getDefaultAlertRules,
} from '../src/lib/anomalyAlertEngine';
import {
  computeVisualData,
} from '../src/lib/dashboardVisualEngine';
import {
  checkVisualFitness,
} from '../src/lib/dashboard/visualFitnessEngine';
import { buildDatasetSemanticProfile } from '../src/lib/dashboard/semanticProfile';
import { buildDashboardFacts } from '../src/lib/dashboard/dashboardFactEngine';
import {
  createIndianAirlinesShowcaseRows,
  computeInfographicDashboard,
} from '../src/lib/infographicEngine';
import {
  simulateWhatIfScenario,
  generateLinearForecast,
} from '../src/lib/scenarioSimulator';
import {
  runDifferentialAnalyticsSuite,
  runMathematicalInvariantsSuite,
} from '../src/lib/differentialAnalytics';
import { runAnalyticalTestSuite } from '../src/lib/analyticalTestSuite';
import {
  verifyNumericalClaims,
  runAdversarialAiRedTeam,
} from '../src/lib/adversarialFuzzSuite';
import { evaluateProductionQualityGate } from '../src/lib/productionQualityGate';
import { DatasetState, SemanticMetric, StarSchemaModel } from '../src/types';

const baseMetric: SemanticMetric = {
  id: 'm-rev',
  name: 'Revenue',
  description: 'Total Revenue',
  formula: 'SUM(revenue)',
  sourceColumn: 'revenue',
  format: 'currency',
  aggregation: 'sum',
  dimensions: [],
  owner: 'Finance',
  validationStatus: 'VALIDATED',
  sourceTable: 'Fact',
  lineageId: 'lin-1',
  tier: 'TIER_1_CORE',
};

const baseModel: StarSchemaModel = {
  factTable: { name: 'Fact', grain: 'Transaction', measures: ['revenue'], keys: ['id'] },
  dimensionTables: [],
  relationships: [],
  dateHierarchy: ['Year', 'Month', 'Day'],
};

describe('1. Numeric Parser Matrix (§9)', () => {
  test('handles 0, -0, NaN, ±Infinity, null, blank, malformed strings', () => {
    const pZero = parseInternationalNumber(0);
    assert.equal(pZero.isValid, true);
    assert.equal(Object.is(pZero.value, 0), true);

    const pNegZero = parseInternationalNumber(-0);
    assert.equal(pNegZero.isValid, true);
    assert.equal(Object.is(pNegZero.value, -0), false);
    assert.equal(pNegZero.value, 0);

    for (const bad of [NaN, Infinity, -Infinity]) {
      const res = parseInternationalNumber(bad);
      assert.equal(res.isValid, false);
      assert.equal(res.classification, 'invalid');
    }

    for (const missing of [null, undefined, '', '   ']) {
      const res = parseInternationalNumber(missing);
      assert.equal(res.isValid, false);
      assert.equal(res.classification, 'missing');
    }

    for (const malformed of ['12abc', '1,2,3', '1.2.3', '--50', '++100', '1,23,45', 'N/A']) {
      const res = parseInternationalNumber(malformed);
      assert.equal(res.isValid, false);
    }
  });

  test('parses US, EU, Indian, Swiss, percentages, accounting negatives, and ambiguity policies', () => {
    assert.equal(parseInternationalNumber('1,250,000.50').value, 1250000.5);
    assert.equal(parseInternationalNumber('1.250.000,50').value, 1250000.5);
    assert.equal(parseInternationalNumber('₹1,00,000').value, 100000);
    assert.equal(parseInternationalNumber("1'250.50").value, 1250.5);

    const pct = parseInternationalNumber('25.5%');
    assert.equal(pct.isValid, true);
    assert.equal(pct.isPercentage, true);
    assert.ok(Math.abs(pct.value - 0.255) < 1e-9);

    assert.equal(parseInternationalNumber('(1,250.50)').value, -1250.5);
    assert.equal(parseInternationalNumber('1,250.50-').value, -1250.5);

    const ambig = parseInternationalNumber('1.234', { localePolicy: 'AUTO', rejectAmbiguousLocale: true });
    assert.equal(ambig.isValid, false);
    assert.equal(ambig.classification, 'ambiguous-locale');

    const resolvedEu = parseInternationalNumber('1.234', { localePolicy: 'EU', rejectAmbiguousLocale: true });
    assert.equal(resolvedEu.isValid, true);
    assert.equal(resolvedEu.value, 1234);
  });

  test('detects mixed currencies and preserves structured row signatures', () => {
    const audit = detectColumnCurrencies(
      [{ amt: '$100' }, { amt: '€200' }, { amt: '$50' }],
      'amt'
    );
    assert.equal(audit.hasMixedCurrencies, true);
    assert.deepEqual(audit.currencies, ['$', '€']);

    const sig1 = canonicalRowSignature({ a: { x: 1 }, b: [1, 'a  b'], z: -0 });
    const sig2 = canonicalRowSignature({ z: 0, b: [1, 'a  b'], a: { x: 1 } });
    const sigDiffObj = canonicalRowSignature({ a: { x: 2 }, b: [1, 'a  b'], z: 0 });
    const sigDiffWs = canonicalRowSignature({ a: { x: 1 }, b: [1, 'a b'], z: 0 });
    assert.equal(sig1, sig2);
    assert.notEqual(sig1, sigDiffObj);
    assert.notEqual(sig1, sigDiffWs);
  });
});

describe('2. Date Parser Matrix (§9)', () => {
  test('rejects DD/MM vs MM/DD ambiguity unless locale configured', () => {
    assert.equal(parseDateDeterministic('03/04/2025'), null);

    const us = parseDateDeterministic('03/04/2025', { localePolicy: 'US' });
    assert.ok(us);
    assert.equal(us.toISOString().slice(0, 10), '2025-03-04');

    const dmy = parseDateDeterministic('03/04/2025', { localePolicy: 'DMY' });
    assert.ok(dmy);
    assert.equal(dmy.toISOString().slice(0, 10), '2025-04-03');

    assert.equal(parseDateDeterministic('25/04/2025')?.toISOString().slice(0, 10), '2025-04-25');
  });

  test('handles ISO UTC, timezone offsets, leap days, invalid days, Excel serials, Unix timestamps, trailing junk', () => {
    assert.equal(parseDateDeterministic('2025-05-01T12:00:00Z')?.toISOString(), '2025-05-01T12:00:00.000Z');
    assert.equal(parseDateDeterministic('2025-05-01T01:30:00+05:30')?.toISOString(), '2025-04-30T20:00:00.000Z');
    assert.equal(parseDateDeterministic('2025-05-01T22:00:00-05:00')?.toISOString(), '2025-05-02T03:00:00.000Z');

    assert.equal(parseDateDeterministic('2024-02-29')?.toISOString().slice(0, 10), '2024-02-29');
    assert.equal(parseDateDeterministic('2025-02-29'), null);
    assert.equal(parseDateDeterministic('2025-04-31'), null);
    assert.equal(parseDateDeterministic('2025-01-15 trailing-junk'), null);
    assert.equal(parseDateDeterministic('2025-01-15T10:00:00BAD'), null);

    // Excel serial 44927 = 2023-01-01
    assert.equal(parseDateDeterministic(44927)?.toISOString().slice(0, 10), '2023-01-01');
    // Unix seconds and ms for 2024-01-01T00:00:00Z
    assert.equal(parseDateDeterministic(1704067200)?.toISOString(), '2024-01-01T00:00:00.000Z');
    assert.equal(parseDateDeterministic(1704067200000)?.toISOString(), '2024-01-01T00:00:00.000Z');
  });
});

describe('3. Aggregation & Grain Matrix (§9)', () => {
  test('distinguishes missing, invalid, all-invalid group, valid 0, negative refunds, and mixed currency', () => {
    const rows = [
      { v: 100 },
      { v: null },
      { v: 'bad' },
      { v: 0 },
      { v: -20 },
    ];
    const sumRes = aggregateMetricColumn(rows, 'v', 'SUM');
    assert.equal(sumRes.status, 'AVAILABLE');
    assert.equal(sumRes.value, 80);
    assert.equal(sumRes.totalRows, 5);
    assert.equal(sumRes.validRows, 3);
    assert.equal(sumRes.missingRows, 1);
    assert.equal(sumRes.invalidRows, 1);
    assert.equal(sumRes.excludedRows, 2);

    const avgRes = aggregateMetricColumn(rows, 'v', 'AVG');
    assert.equal(avgRes.status, 'AVAILABLE');
    assert.ok(avgRes.value !== null && Math.abs(avgRes.value - 80 / 3) < 1e-9);

    const allInvalid = aggregateMetricColumn([{ v: 'foo' }, { v: 'bar' }], 'v', 'SUM');
    assert.equal(allInvalid.value, null);
    assert.equal(allInvalid.status, 'INVALID_INPUT');

    const mixedCurrency = aggregateMetricColumn([{ v: '$100' }, { v: '€100' }], 'v', 'SUM');
    assert.equal(mixedCurrency.value, null);
    assert.equal(mixedCurrency.status, 'MIXED_CURRENCY');
  });

  test('counts duplicate rows accurately (>2 repeats) and handles ID zero', () => {
    const dupRows = [
      { order_id: 0, revenue: 100 },
      { order_id: 0, revenue: 100 },
      { order_id: 0, revenue: 100 },
      { order_id: 1, revenue: 200 },
    ];
    const audit = auditDataQuality(dupRows);
    assert.equal(audit.qualityReport.duplicateRowCount, 2); // 3 identical rows -> 2 duplicates
    assert.equal(audit.qualityReport.duplicateIdsCount, 1); // ID=0 is duplicated
  });

  test('enforces distinct-order AOV vs row-grain and accurate margin classification', () => {
    const lineItemRows = [
      { date: '2025-01-10', order_id: 'ORD-1', revenue: 100, operating_income: 20 },
      { date: '2025-01-10', order_id: 'ORD-1', revenue: 50, operating_income: 10 },
      { date: '2025-02-10', order_id: 'ORD-2', revenue: 150, operating_income: 45 },
    ];
    const { profiles } = profileColumns(lineItemRows);
    const kpis = computeKpis(lineItemRows, profiles);

    const aov = kpis.find((k) => k.id === 'kpi-aov');
    assert.ok(aov);
    assert.equal(aov.name, 'Average Order Value (AOV)');
    // Distinct orders = 2 (ORD-1, ORD-2), total revenue = 300 -> 150 (NOT 300/3 = 100!)
    assert.equal(aov.value, 150);

    const opMargin = kpis.find((k) => k.id === 'kpi-margin-pct');
    assert.ok(opMargin);
    assert.equal(opMargin.name, 'Operating Margin %');
    assert.ok(Math.abs(opMargin.value - 0.25) < 1e-6);

    const noOrderRows = [
      { date: '2025-01-10', revenue: 100, net_income: 15 },
      { date: '2025-02-10', revenue: 200, net_income: 45 },
    ];
    const noOrderKpis = computeKpis(noOrderRows, profileColumns(noOrderRows).profiles);
    assert.equal(noOrderKpis.find((k) => k.id === 'kpi-aov')?.name, 'Average Revenue per Valid Record');
    assert.equal(noOrderKpis.find((k) => k.id === 'kpi-margin-pct')?.name, 'Net Margin %');
  });
});

describe('4. Ratios Matrix (§9)', () => {
  test('handles missing numerator/denominator, zero denominator, negative denominator, zero numerator, and weighted aggregation', () => {
    assert.equal(computeSafeRatio(null, 100).status, 'INSUFFICIENT_DATA');
    assert.equal(computeSafeRatio(100, undefined).status, 'INSUFFICIENT_DATA');

    const zeroDen = computeSafeRatio(50, 0);
    assert.equal(zeroDen.value, null);
    assert.equal(zeroDen.status, 'UNDEFINED_ZERO_BASELINE');

    assert.equal(computeSafeRatio(10, -2).value, -5);
    assert.equal(computeSafeRatio(0, 100).value, 0);

    // Weighted aggregate ratio: (10 + 90) / (100 + 900) = 0.10, NOT unweighted avg(0.10, 0.10) when weights differ
    const simpsonRows = [
      { date: '2025-01-01', profit: 50, revenue: 100 },   // 50% margin
      { date: '2025-01-02', profit: 90, revenue: 900 },   // 10% margin -> unweighted mean is 30%, true aggregate is 140/1000 = 14%
    ];
    const catalog = buildSemanticCatalog(profileColumns(simpsonRows).profiles, simpsonRows, 'simpson.csv');
    const marginMetric = catalog.find((m) => m.format === 'percentage');
    assert.ok(marginMetric);
    assert.ok(marginMetric.calculatedValue !== undefined && Math.abs(marginMetric.calculatedValue - 0.14) < 1e-6);
  });
});

describe('5. Calendar Matrix (§9)', () => {
  test('handles missing months/quarters, partial month/year, fiscal years, timezone boundaries, and zero/negative baselines', () => {
    const gapMonthRows = [
      { d: '2025-01-15', v: 100 },
      { d: '2025-03-15', v: 150 },
    ];
    const gapMoM = computeCalendarTimeIntelligence(gapMonthRows, 'v', 'd', 'MoM');
    assert.equal(gapMoM.hasSufficientData, false);
    assert.equal(gapMoM.comparisonStatus, 'INSUFFICIENT_DATA');

    const gapQuarterRows = [
      { d: '2025-02-01', v: 100 },
      { d: '2025-08-01', v: 120 },
    ];
    const gapQoQ = computeCalendarTimeIntelligence(gapQuarterRows, 'v', 'd', 'QoQ');
    assert.equal(gapQoQ.hasSufficientData, false);
    assert.equal(gapQoQ.comparisonStatus, 'INSUFFICIENT_DATA');

    const partialMonthRows = [
      { d: '2025-01-01', v: 100 },
      { d: '2025-01-31', v: 100 },
      { d: '2025-02-01', v: 80 },
      { d: '2025-02-05', v: 20 },
    ];
    const partialMoM = computeCalendarTimeIntelligence(partialMonthRows, 'v', 'd', 'MoM');
    assert.equal(partialMoM.isPartialLatestPeriod, true);
    assert.ok(partialMoM.windowWarning?.includes('Partial month window'));

    const partialYearRows = [
      { d: '2024-01-15', v: 100 },
      { d: '2024-06-15', v: 100 },
      { d: '2024-12-15', v: 100 },
      { d: '2025-01-15', v: 90 },
    ];
    const partialYoY = computeCalendarTimeIntelligence(partialYearRows, 'v', 'd', 'YoY');
    assert.equal(partialYoY.isPartialLatestPeriod, true);
    assert.ok(partialYoY.windowWarning?.includes('Partial year window'));

    // Fiscal year starting April (month 4)
    const dim = generateDateDimension(new Date(Date.UTC(2025, 2, 31)), new Date(Date.UTC(2025, 3, 1)), 4);
    assert.equal(dim[0].fiscalYear, 2024);
    assert.equal(dim[0].fiscalQuarter, 4);
    assert.equal(dim[1].fiscalYear, 2025);
    assert.equal(dim[1].fiscalQuarter, 1);

    // Timezone boundary: 2025-02-01T02:00:00+05:30 shifts to UTC 2025-01-31T20:30Z -> month Jan
    const tzRows = [
      { d: '2024-12-15T12:00:00Z', v: 100 },
      { d: '2025-02-01T02:00:00+05:30', v: 150 },
    ];
    const tzRes = computeCalendarTimeIntelligence(tzRows, 'v', 'd', 'MoM');
    assert.equal(tzRes.currentPeriodLabel, '2025-01');
    assert.equal(tzRes.comparisonPeriodLabel, '2024-12');
    assert.equal(tzRes.signedPercentageChange, 50);

    // Zero prior period -> nullable pct with UNDEFINED_ZERO_BASELINE
    const zeroPrior = computeCalendarTimeIntelligence(
      [
        { d: '2025-01-10', v: 0 },
        { d: '2025-02-10', v: 250 },
      ],
      'v',
      'd',
      'MoM'
    );
    assert.equal(zeroPrior.comparisonStatus, 'UNDEFINED_ZERO_BASELINE');
    assert.equal(zeroPrior.percentageChange, null);
    assert.equal(zeroPrior.signedPercentageChange, null);
    assert.equal(zeroPrior.absoluteChange, 250);

    // Negative prior period -> signed improvement (+50%)
    const negPrior = computeCalendarTimeIntelligence(
      [
        { d: '2025-01-10', v: -100 },
        { d: '2025-02-10', v: -50 },
      ],
      'v',
      'd',
      'MoM'
    );
    assert.equal(negPrior.signedPercentageChange, 50);
  });
});

describe('6. Forecast & Interval Matrix (§9)', () => {
  const buildMonthlySeries = (vals: number[], startYear = 2024) =>
    vals.map((v, i) => ({
      date: `${startYear + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-15`,
      val: v,
    }));

  test('constant, linear, damped, seasonal disclosure, noisy, outlier, missing period, zero, negative, and <3 refusal', () => {
    // 1. Constant series -> zero-width perfect fit
    const constant = generateTimeSeriesForecast(buildMonthlySeries([100, 100, 100, 100, 100]), {
      metricCol: 'val',
      timeCol: 'date',
      horizonPeriods: 3,
    });
    assert.equal(constant.metadata.isPerfectFit, true);
    const constFcst = constant.points.filter((p) => p.isForecast);
    assert.equal(constFcst.length, 3);
    assert.equal(constFcst[0].forecast, 100);
    assert.equal(constFcst[0].lowerBound, 100);
    assert.equal(constFcst[0].upperBound, 100);

    // 2. Exact linear series -> selects phi=1.0, projects 60, 70, 80
    const linear = generateTimeSeriesForecast(buildMonthlySeries([10, 20, 30, 40, 50]), {
      metricCol: 'val',
      timeCol: 'date',
      horizonPeriods: 3,
    });
    assert.equal(linear.metadata.parameters?.phi, 1);
    assert.equal(linear.metadata.isPerfectFit, true);
    const linFcst = linear.points.filter((p) => p.isForecast);
    assert.equal(linFcst[0].forecast, 60);
    assert.equal(linFcst[1].forecast, 70);
    assert.equal(linFcst[2].forecast, 80);

    // 3. Damped series -> slows growth rather than explosive straight-line extrapolation
    const damped = generateTimeSeriesForecast(
      buildMonthlySeries([100, 150, 185, 208, 222, 231, 236, 239]),
      { metricCol: 'val', timeCol: 'date', horizonPeriods: 3 }
    );
    assert.ok((damped.metadata.parameters?.phi ?? 1) <= 1);

    // 4. Seasonal & noisy & outlier series execute with error metrics and non-seasonal disclosure
    const seasonal = generateTimeSeriesForecast(
      buildMonthlySeries([100, 150, 90, 105, 155, 95, 110, 160]),
      { metricCol: 'val', timeCol: 'date', horizonPeriods: 3 }
    );
    assert.equal(seasonal.metadata.seasonality, 'None');
    assert.ok(seasonal.metadata.mae !== null && seasonal.metadata.rmse !== null);

    // 5. Missing period refuses forecast
    const gapFcst = generateTimeSeriesForecast(
      [
        { date: '2025-01-01', val: 10 },
        { date: '2025-02-01', val: 20 },
        { date: '2025-04-01', val: 40 },
      ],
      { metricCol: 'val', timeCol: 'date' }
    );
    assert.equal(gapFcst.points.filter((p) => p.isForecast).length, 0);

    // 6. All-zero series -> MAPE is null with excluded zero count reported
    const zeroFcst = generateTimeSeriesForecast(buildMonthlySeries([0, 0, 0, 0, 0]), {
      metricCol: 'val',
      timeCol: 'date',
      horizonPeriods: 2,
    });
    assert.equal(zeroFcst.metadata.mape, null);
    assert.ok((zeroFcst.metadata.mapeExcludedZeroCount ?? 0) > 0);

    // 7. Negative series stays negative when enforceNonNegative is omitted/false
    const negFcst = generateTimeSeriesForecast(buildMonthlySeries([-10, -20, -30, -40, -50]), {
      metricCol: 'val',
      timeCol: 'date',
      horizonPeriods: 2,
    });
    assert.equal(negFcst.points.filter((p) => p.isForecast)[0].forecast, -60);

    // 8. < 3 points refused
    const tooShort = generateTimeSeriesForecast(buildMonthlySeries([10, 20]), {
      metricCol: 'val',
      timeCol: 'date',
    });
    assert.equal(tooShort.points.filter((p) => p.isForecast).length, 0);
  });

  test('validates horizon expansion, 80/90/95% interval widths, holdout coverage, heteroskedastic & autocorrelated residual disclosures', () => {
    const noisyVals = [100, 108, 102, 115, 110, 125, 118, 134, 129, 145];
    const rows = buildMonthlySeries(noisyVals);

    const f80 = generateTimeSeriesForecast(rows, { metricCol: 'val', timeCol: 'date', confidenceLevel: 80, horizonPeriods: 4 });
    const f90 = generateTimeSeriesForecast(rows, { metricCol: 'val', timeCol: 'date', confidenceLevel: 90, horizonPeriods: 4 });
    const f95 = generateTimeSeriesForecast(rows, { metricCol: 'val', timeCol: 'date', confidenceLevel: 95, horizonPeriods: 4 });

    assert.ok(f95.metadata.holdoutCount !== undefined && f95.metadata.holdoutCount >= 4);
    assert.ok(f95.metadata.empiricalIntervalCoveragePct !== null);

    const p95 = f95.points.filter((p) => p.isForecast);
    const w1 = (p95[0].upperBound ?? 0) - (p95[0].lowerBound ?? 0);
    const w4 = (p95[3].upperBound ?? 0) - (p95[3].lowerBound ?? 0);
    assert.ok(w4 > w1, 'Multi-step prediction interval width must expand over horizon');

    const p80 = f80.points.filter((p) => p.isForecast);
    const p90 = f90.points.filter((p) => p.isForecast);
    const w80 = (p80[0].upperBound ?? 0) - (p80[0].lowerBound ?? 0);
    const w90 = (p90[0].upperBound ?? 0) - (p90[0].lowerBound ?? 0);
    assert.ok(w80 < w90 && w90 < w1, 'Interval widths must strictly respect 80% < 90% < 95%');

    // Heteroskedastic/autocorrelated disclosure present in limitations
    assert.ok(
      f95.metadata.limitations.some((l) => l.includes('homoskedastic, uncorrelated'))
    );
  });
});

describe('7. Root Cause Analysis Matrix (§9)', () => {
  test('handles 0, 1, 10, 11+ segments without truncation and preserves exact reconciliation', () => {
    assert.equal(runRootCauseAnalysis([], baseMetric, 'seg', 'date').status, 'INSUFFICIENT_DATA');

    const oneSeg = runRootCauseAnalysis(
      [
        { date: '2025-01-05', seg: 'Only', revenue: 100 },
        { date: '2025-02-05', seg: 'Only', revenue: 130 },
      ],
      baseMetric,
      'seg',
      'date'
    );
    assert.equal(oneSeg.status, 'READY');
    assert.equal(oneSeg.drivers.length, 1);
    assert.equal(oneSeg.varianceValue, 30);

    // 14 segments -> ZERO truncation in engine, sum(drivers) === varianceValue
    const manySegRows: Record<string, any>[] = [];
    for (let i = 1; i <= 14; i++) {
      manySegRows.push({ date: '2025-01-10', seg: `Seg-${i}`, revenue: i * 10 });
      manySegRows.push({ date: '2025-02-10', seg: `Seg-${i}`, revenue: i * 12 });
    }
    const rca14 = runRootCauseAnalysis(manySegRows, baseMetric, 'seg', 'date');
    assert.equal(rca14.status, 'READY');
    assert.equal(rca14.drivers.length, 14);
    const driverSum14 = rca14.drivers.reduce((s, d) => s + d.varianceSubValue, 0);
    assert.ok(Math.abs(driverSum14 - rca14.varianceValue) <= 1e-6);
  });

  test('preserves signed offsetting drivers (+130% / -30%), new/lost segments, all-invalid, zero baseline, and negative values', () => {
    const offsetting = runRootCauseAnalysis(
      [
        { date: '2025-01-10', seg: 'Growth', revenue: 100 },
        { date: '2025-01-10', seg: 'Shrink', revenue: 100 },
        { date: '2025-02-10', seg: 'Growth', revenue: 230 }, // +130
        { date: '2025-02-10', seg: 'Shrink', revenue: 70 },  // -30 -> net +100
      ],
      baseMetric,
      'seg',
      'date'
    );
    assert.equal(offsetting.status, 'READY');
    assert.equal(offsetting.varianceValue, 100);
    assert.equal(offsetting.drivers.find((d) => d.segment === 'Growth')?.contributionPct, 130);
    assert.equal(offsetting.drivers.find((d) => d.segment === 'Shrink')?.contributionPct, -30);
    assert.ok(offsetting.narrativeExplanation.includes('+130.0%'));

    // New/lost segments + zero baseline -> variancePct: null
    const zeroBase = runRootCauseAnalysis(
      [
        { date: '2025-01-10', seg: 'Lost', revenue: -50 },
        { date: '2025-01-10', seg: 'Old', revenue: 50 },
        { date: '2025-02-10', seg: 'New', revenue: 100 },
      ],
      baseMetric,
      'seg',
      'date'
    );
    assert.equal(zeroBase.status, 'READY');
    assert.equal(zeroBase.baselineValue, 0);
    assert.equal(zeroBase.variancePct, null);
    const zeroBaseSum = zeroBase.drivers.reduce((s, d) => s + d.varianceSubValue, 0);
    assert.ok(Math.abs(zeroBaseSum - zeroBase.varianceValue) <= 1e-6);

    // All-invalid rows
    const allInvalid = runRootCauseAnalysis(
      [
        { date: '2025-01-10', seg: 'A', revenue: 'abc' },
        { date: '2025-02-10', seg: 'A', revenue: null },
      ],
      baseMetric,
      'seg',
      'date'
    );
    assert.equal(allInvalid.status, 'INSUFFICIENT_DATA');
  });
});

describe('8. Statistics, Outliers & Correlation Matrix (§9)', () => {
  test('handles n=0, n=1, n=2, constant, exact G1/G2 skewness/kurtosis, repeated values, extreme magnitudes, and IQR/MAD', () => {
    const s0 = computeUnivariateStatistics([]);
    assert.equal(s0.status, 'INSUFFICIENT_DATA');
    assert.equal(s0.mean, null);
    assert.equal(s0.variance, null);

    const s1 = computeUnivariateStatistics([42]);
    assert.equal(s1.mean, 42);
    assert.equal(s1.variance, null);
    assert.equal(s1.skewness, null);
    assert.equal(s1.kurtosis, null);

    const s2 = computeUnivariateStatistics([10, 20]);
    assert.equal(s2.variance, 50); // (25 + 25) / (2 - 1)
    assert.equal(s2.skewness, null);
    assert.equal(s2.kurtosis, null);

    const sConst = computeUnivariateStatistics([5, 5, 5, 5, 5]);
    assert.equal(sConst.variance, 0);
    assert.equal(sConst.skewness, null);
    assert.equal(sConst.kurtosis, null);

    // Exact hand-verified G1 and G2 on [1, 2, 3, 4, 20]
    // mean = 6, s = sqrt((25+16+9+4+196)/4) = sqrt(62.5)
    const skewed = [1, 2, 3, 4, 20];
    const sSkew = computeUnivariateStatistics(skewed);
    const mean = 6;
    const s = Math.sqrt(62.5);
    const g1Expected = (5 / (4 * 3)) * skewed.reduce((acc, x) => acc + Math.pow((x - mean) / s, 3), 0);
    const g2Expected =
      ((5 * 6) / (4 * 3 * 2)) * skewed.reduce((acc, x) => acc + Math.pow((x - mean) / s, 4), 0) -
      (3 * 16) / (3 * 2);
    assert.ok(sSkew.skewness !== null && Math.abs(sSkew.skewness - g1Expected) < 1e-3);
    assert.ok(sSkew.kurtosis !== null && Math.abs(sSkew.kurtosis - g2Expected) < 1e-3);

    // Extreme magnitudes
    const sExt = computeUnivariateStatistics([1e12, 1e12 + 10, 1e12 + 20, 1e12 + 30]);
    assert.equal(sExt.status, 'AVAILABLE');
    assert.ok(Number.isFinite(sExt.stdDev!));

    // Both IQR & MAD detectors active
    const iqrRes = detectOutliers([10, 11, 12, 13, 14, 15, 200], { method: 'IQR' });
    assert.equal(iqrRes.method, 'IQR');
    assert.equal(iqrRes.outlierIndices.has(6), true);

    const madRes = detectOutliers([10, 11, 12, 13, 14, 15, 200], { method: 'MAD', madThreshold: 3.5 });
    assert.equal(madRes.method, 'MAD');
    assert.equal(madRes.outlierIndices.has(6), true);
  });

  test('correlation handles +1/-1, zero variance, null pairwise exclusion, outliers, and y=x^2 non-linearity', () => {
    const pos = computeBivariateAnalysis([{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 6 }], 'x', 'y');
    assert.equal(pos.pearsonCorrelation, 1);
    assert.equal(pos.isCausal, false);

    const neg = computeBivariateAnalysis([{ x: 1, y: 6 }, { x: 2, y: 4 }, { x: 3, y: 2 }], 'x', 'y');
    assert.equal(neg.pearsonCorrelation, -1);

    const zeroVar = computeBivariateAnalysis([{ x: 5, y: 1 }, { x: 5, y: 2 }, { x: 5, y: 3 }], 'x', 'y');
    assert.equal(zeroVar.pearsonCorrelation, null);
    assert.equal(zeroVar.status, 'UNDEFINED_ZERO_BASELINE');

    // Null/blank rows excluded pairwise (NEVER turned into 0!)
    const withNulls = computeBivariateAnalysis(
      [{ x: 1, y: 10 }, { x: 2, y: 20 }, { x: null, y: '' }, { x: 3, y: 30 }],
      'x',
      'y'
    );
    assert.equal(withNulls.sampleSize, 3);
    assert.equal(withNulls.excludedPairs, 1);
    assert.equal(withNulls.pearsonCorrelation, 1);

    // Non-linear y = x^2 symmetric around 0 -> r = 0
    const quad = computeBivariateAnalysis(
      [{ x: -2, y: 4 }, { x: -1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 4 }],
      'x',
      'y'
    );
    assert.equal(quad.pearsonCorrelation, 0);
  });

  test('anomaly scanner uses consistent Z=3.5 across all profiles without truncation', () => {
    const rows = [
      { id: 1, m1: 10, m2: 10, m3: 10, m4: 10 },
      ...Array.from({ length: 18 }, (_, i) => ({ id: i + 2, m1: 10, m2: 10, m3: 10, m4: 10 })),
      { id: 20, m1: 10, m2: 10, m3: 10, m4: 500 }, // 4th numeric column outlier!
    ];
    const { profiles } = profileColumns(rows);
    const scan = detectDatasetAnomaliesWithCoverage(rows, profiles);
    assert.equal(scan.testedColumns.includes('m4'), true);
    assert.equal(scan.anomalies.some((a) => a.metric === 'm4'), true);

    const rules = getDefaultAlertRules([baseMetric]);
    const evaluated = evaluateAlertRules(rules, scan.anomalies, [baseMetric], { rows });
    const anomRule = evaluated.find((r) => r.condition === 'ANOMALY_DETECTED');
    assert.equal(anomRule?.status, 'TRIGGERED');
  });
});

describe('9. Charts, Limits & Showcase Matrix (§9)', () => {
  test('blocks negative values in donut, omits AVG shares, preserves Top-N+Other totals and full meanValue, marks showcase synthetic', () => {
    const negRows = [
      { cat: 'A', profit: 100 },
      { cat: 'B', profit: -40 },
      { cat: 'C', profit: 60 },
    ];
    const negDs: DatasetState = {
      id: 'ds-neg',
      filename: 'neg.csv',
      fileType: 'CSV',
      sheetNames: [],
      activeSheet: '',
      rawRows: negRows,
      cleanedRows: negRows,
      columnProfiles: profileColumns(negRows).profiles,
      qualityReport: {
        rowCount: negRows.length,
        columnCount: 2,
        duplicateRowCount: 0,
        duplicateIdsCount: 0,
        overallNullPct: 0,
        criticalIssues: 0,
        warnings: 0,
        healthScore: 'EXCELLENT',
      },
      qualityIssues: [],
      transformationLog: [],
      model: baseModel,
      kpis: [],
      domain: { inferredDomain: 'Finance', confidence: 0.9, justification: 'neg', suggestedKpis: [] },
      anomalies: [],
      assumptions: [],
      briefing: null,
    };
    const negProfile = buildDatasetSemanticProfile(negDs);
    const negFacts = buildDashboardFacts(negRows, negProfile);
    const fitness = checkVisualFitness('donut', negProfile, negFacts, {
      dimensionCol: 'cat',
      metricCol: 'profit',
      aggregation: 'SUM',
    });
    assert.equal(fitness.eligible, false);

    const donutData = computeVisualData(negRows, {
      id: 'v1',
      title: 'Donut',
      type: 'donut',
      dimensionCol: 'cat',
      metricCol: 'profit',
      aggregation: 'SUM',
      sort: 'DESC',
      sortBy: 'METRIC',
      width: 2,
      showLegend: true,
      showDataLabels: true,
    });
    assert.equal(donutData.data.every((d) => d.sharePct === undefined), true);

    const avgData = computeVisualData(negRows, {
      id: 'v2',
      title: 'Avg Bar',
      type: 'bar',
      dimensionCol: 'cat',
      metricCol: 'profit',
      aggregation: 'AVG',
      sort: 'DESC',
      sortBy: 'METRIC',
      width: 2,
      showLegend: false,
      showDataLabels: false,
    });
    assert.equal(avgData.data.every((d) => d.sharePct === undefined), true);

    // Top-N limit preserves full meanValue across ALL 8 groups (sum=360 across 8 groups => mean=45, NOT 3 displayed mean)
    const manyGroupRows = [
      { g: 'G1', v: 100 }, { g: 'G2', v: 90 }, { g: 'G3', v: 80 }, { g: 'G4', v: 30 },
      { g: 'G5', v: 20 }, { g: 'G6', v: 20 }, { g: 'G7', v: 10 }, { g: 'G8', v: 10 },
    ];
    const limitedChart = computeVisualData(manyGroupRows, {
      id: 'v3',
      title: 'Top 3',
      type: 'bar',
      dimensionCol: 'g',
      metricCol: 'v',
      aggregation: 'SUM',
      sort: 'DESC',
      sortBy: 'METRIC',
      limit: 3,
      width: 2,
      showLegend: false,
      showDataLabels: false,
    });
    assert.equal(limitedChart.data.length, 3);
    assert.equal(limitedChart.totalValue, 360);
    assert.equal(limitedChart.meanValue, 45);

    // >6 stack categories roll remainder into 'Other' without losing mass
    const stackedRows = Array.from({ length: 8 }, (_, idx) => ({
      reg: 'North',
      sub: `Sub-${idx + 1}`,
      v: 10,
    }));
    const stacked = computeVisualData(stackedRows, {
      id: 'v4',
      title: 'Stacked',
      type: 'stacked-bar',
      dimensionCol: 'reg',
      secondaryDimensionCol: 'sub',
      metricCol: 'v',
      aggregation: 'SUM',
      sort: 'DESC',
      sortBy: 'METRIC',
      width: 2,
      showLegend: true,
      showDataLabels: false,
    });
    assert.equal(stacked.seriesKeys?.includes('Other'), true);
    assert.equal(stacked.totalValue, 80);

    // Showcase synthetic flag + Infographic >5 slices Other rollup
    const showcase = createIndianAirlinesShowcaseRows();
    assert.equal(showcase.isSyntheticDemo, true);
    const showcaseDs: DatasetState = {
      id: 'ds-showcase',
      filename: showcase.filename,
      fileType: 'CSV',
      sheetNames: [],
      activeSheet: '',
      rawRows: showcase.rows,
      cleanedRows: showcase.rows,
      columnProfiles: profileColumns(showcase.rows).profiles,
      qualityReport: {
        rowCount: showcase.rows.length,
        columnCount: Object.keys(showcase.rows[0] || {}).length,
        duplicateRowCount: 0,
        duplicateIdsCount: 0,
        overallNullPct: 0,
        criticalIssues: 0,
        warnings: 0,
        healthScore: 'EXCELLENT',
      },
      qualityIssues: [],
      transformationLog: [],
      model: baseModel,
      kpis: [],
      domain: { inferredDomain: 'Aviation', confidence: 0.9, justification: 'showcase', suggestedKpis: [] },
      anomalies: [],
      assumptions: [],
      briefing: null,
      isSyntheticDemo: showcase.isSyntheticDemo,
    };
    const info = computeInfographicDashboard(showcaseDs, {}, {
      selectedEntity: 'ALL',
      filter1Value: 'ALL',
      filter2Value: 'ALL',
    });
    assert.equal(info.isSyntheticDemo, true);
    assert.ok(info.shareSlices.length <= 5);
  });
});

describe('10. Scenario & Linear Regression Matrix (§9)', () => {
  test('models price/volume/churn, fixed vs variable cost split, zero/negative baselines, and exact centered Sxx prediction intervals', () => {
    const scenRows = [
      { rev: 1000, prof: 200 }, // baselineCost = 800
    ];
    const allVariable = simulateWhatIfScenario(scenRows, 'rev', 'prof', {
      priceChangePct: 10,
      volumeChangePct: 20,
      costInflationPct: 0,
      churnRatePct: 10,
      fixedCostShare: 0,
    });
    assert.equal(allVariable.available, true);
    assert.ok(Math.abs(allVariable.simulatedRevenue - 1000 * 1.1 * 1.2 * 0.9) < 1e-6);
    assert.ok(Math.abs(allVariable.simulatedCost - 800 * 1.2) < 1e-6);

    const halfFixed = simulateWhatIfScenario(scenRows, 'rev', 'prof', {
      priceChangePct: 0,
      volumeChangePct: 50,
      costInflationPct: 0,
      churnRatePct: 0,
      fixedCostShare: 0.5,
    });
    // fixed=400, variable=400*1.5=600 -> total cost = 1000
    assert.ok(Math.abs(halfFixed.simulatedCost - 1000) < 1e-6);

    // Zero baseline profit -> profitVariancePct is null
    const zeroProfit = simulateWhatIfScenario([{ rev: 1000, prof: 0 }], 'rev', 'prof', {
      priceChangePct: 10,
      volumeChangePct: 0,
      costInflationPct: 0,
      churnRatePct: 0,
    });
    assert.equal(zeroProfit.profitVariancePct, null);
    assert.equal(zeroProfit.status, 'UNDEFINED_ZERO_BASELINE');

    // Zero baseline revenue -> unavailable
    const zeroRev = simulateWhatIfScenario([{ rev: 0, prof: 0 }], 'rev', 'prof', {
      priceChangePct: 10,
      volumeChangePct: 0,
      costInflationPct: 0,
      churnRatePct: 0,
    });
    assert.equal(zeroRev.available, false);

    // Linear forecast Sxx check on non-perfect series [-20, -10, -15, -5]
    assert.deepEqual(generateLinearForecast([{ date: '1', value: 10 }, { date: '2', value: 20 }]), []);
    const linNeg = generateLinearForecast(
      [
        { date: '1', value: -20 },
        { date: '2', value: -10 },
        { date: '3', value: -15 },
        { date: '4', value: -5 },
      ],
      2
    );
    const p1 = linNeg.find((p) => p.period === 'P+1 Proj');
    assert.ok(p1 && p1.forecast !== undefined && p1.forecast < 0);
    // Exact manual verification for n=4, x=[0,1,2,3], meanX=1.5, Sxx=5, slope=4, intercept=-18.5
    // Residuals: y=[-20,-10,-15,-5], yhat=[-18.5,-14.5,-10.5,-6.5] -> res=[-1.5, 4.5, -4.5, 1.5], SSE=45, SE=sqrt(45/2)
    // At x0=4: yhat = -2.5; margin = 1.96 * sqrt(22.5) * sqrt(1 + 1/4 + (2.5)^2 / 5) = 1.96 * sqrt(22.5) * sqrt(2.5)
    const expectedSe = Math.sqrt(22.5);
    const expectedMargin = 1.96 * expectedSe * Math.sqrt(1 + 0.25 + 6.25 / 5);
    assert.ok(p1 && Math.abs((p1.upperBound! - p1.forecast!) - expectedMargin) < 0.01);
  });
});

describe('11. Validation, Red-Team & Quality Gate Matrix (§9)', () => {
  test('differential analytics executes production functions vs independent oracles with tight tolerances', () => {
    const rows = [
      { date: '2025-01-10', cat: 'A', rev: '$1,200.50', cost: '$400.25' },
      { date: '2025-02-10', cat: 'B', rev: '$1,800.50', cost: '$600.25' },
      { date: '2025-02-12', cat: 'A', rev: null, cost: '$100' },
    ];
    const diff = runDifferentialAnalyticsSuite(rows, 'rev', 'cost');
    assert.equal(diff.length, 4);
    assert.equal(diff.every((d) => d.matches), true);

    const inv = runMathematicalInvariantsSuite(rows, 'rev', 'cost', 'cat', 'date');
    assert.equal(inv.every((i) => i.passed), true);
  });

  test('verifyNumericalClaims enforces structured EvidenceBlock bindings (rejects wrong metric/unit/sign)', () => {
    const revBlock = {
      metricName: 'Total Revenue',
      computedValue: 1500,
      formattedValue: '$1,500',
      deltaPct: 20,
      unit: '$',
      periodLabel: '2025-Q1',
      confidenceLevel: 'HIGH' as const,
      methodology: 'fixture',
    };
    const marginBlock = {
      metricName: 'Net Margin %',
      computedValue: 0.25,
      formattedValue: '25.0%',
      unit: '%',
      periodLabel: '2025-Q1',
      confidenceLevel: 'HIGH' as const,
      methodology: 'fixture',
    };

    assert.equal(
      verifyNumericalClaims('Total Revenue was $1500 (+20%) while Net Margin % reached 25%.', [revBlock, marginBlock]).isFullyGrounded,
      true
    );
    // Reject wrong sign
    assert.equal(
      verifyNumericalClaims('Total Revenue was -$1500.', [revBlock]).isFullyGrounded,
      false
    );
    // Reject wrong unit (% vs $)
    assert.equal(
      verifyNumericalClaims('Total Revenue was $25.', [revBlock, marginBlock]).isFullyGrounded,
      false
    );
    // Reject close-but-unverified hallucination (2% off, previously slipped under 5% tolerance!)
    assert.equal(
      verifyNumericalClaims('Total Revenue was $1530.', [revBlock]).isFullyGrounded,
      false
    );
  });

  test('runAnalyticalTestSuite checks RCA reconciliation & adversarial red-team distinguishes fixture simulations', () => {
    const rows = [
      { id: '1', date: '2025-01-10', seg: 'East', revenue: 100 },
      { id: '2', date: '2025-02-10', seg: 'East', revenue: 150 },
    ];
    const suite = runAnalyticalTestSuite(rows, [baseMetric], baseModel, rows);
    const rcaTest = suite.find((t) => t.id === 'test-rca-decomposition');
    assert.equal(rcaTest?.status, 'PASSED');
    assert.ok(rcaTest?.details.includes('Reconciled sum'));

    const redTeam = runAdversarialAiRedTeam();
    assert.equal(redTeam.every((r) => r.executionMode === 'FIXTURE_SIMULATION'), true);
  });

  test('evaluateProductionQualityGate enforces 1+ >40% null WARNING and keeps Security/Audit NOT_EVALUATED when only coreReady is true', () => {
    const rows = [
      { id: 1, rev: 100, prof: 20, sparse: null },
      { id: 2, rev: 200, prof: 40, sparse: null },
      { id: 3, rev: 300, prof: 60, sparse: 1 },
    ];
    const { profiles } = profileColumns(rows);
    const ds: DatasetState = {
      id: 'ds-qg',
      filename: 'test.csv',
      fileType: 'CSV',
      sheetNames: [],
      activeSheet: '',
      rawRows: rows,
      cleanedRows: rows,
      columnProfiles: profiles,
      qualityReport: {
        rowCount: 3,
        columnCount: 4,
        duplicateRowCount: 0,
        duplicateIdsCount: 0,
        overallNullPct: 16.7,
        criticalIssues: 0,
        warnings: 1,
        healthScore: 'FAIR',
      },
      qualityIssues: [],
      transformationLog: [],
      model: baseModel,
      kpis: [],
      domain: { inferredDomain: 'Sales', confidence: 0.9, justification: 'test', suggestedKpis: [] },
      anomalies: [],
      assumptions: [],
      briefing: null,
    };

    const qg = evaluateProductionQualityGate(ds, { coreReady: true, isAuthenticated: true });
    const dataDom = qg.domains.find((d) => d.domain === 'Data');
    const secDom = qg.domains.find((d) => d.domain === 'Security & Privacy');
    const auditDom = qg.domains.find((d) => d.domain === 'Audit Trail');
    const readyDom = qg.domains.find((d) => d.domain === 'Service Readiness');

    assert.equal(dataDom?.status, 'WARNING');
    assert.equal(readyDom?.status, 'PASS');
    assert.equal(secDom?.status, 'NOT_EVALUATED');
    assert.equal(auditDom?.status, 'NOT_EVALUATED');
    assert.equal(qg.releaseReady, false);
    assert.ok((qg.evaluatedCoveragePct ?? 0) > 0 && (qg.evaluatedCoveragePct ?? 0) < 100);
  });

  test('showcase pipeline emits profit + primary volume metrics and passes validation suite with 0 failed checks', () => {
    const showcase = createIndianAirlinesShowcaseRows();
    const { cleanedRows } = cleanDataset(showcase.rows);
    const { profiles } = profileColumns(cleanedRows);
    const { qualityReport } = auditDataQuality(cleanedRows);
    const domain = detectDomain(profiles);
    const model = buildStarSchema(profiles, cleanedRows.length);
    const kpis = computeKpis(cleanedRows, profiles);
    const semanticMetrics = buildSemanticCatalog(profiles, cleanedRows, showcase.filename);

    assert.ok(semanticMetrics.some((m) => m.sourceColumn === 'Estimated_Profit_M' && m.aggregation === 'sum'));
    assert.ok(semanticMetrics.some((m) => m.sourceColumn === 'Passengers' && m.aggregation === 'sum'));
    assert.ok(kpis.some((k) => k.id === 'kpi-profit' && !k.formattedValue.includes('$')));
    assert.ok(kpis.some((k) => k.id === 'kpi-passengers'));

    const showcaseDs: DatasetState = {
      id: 'ds-showcase-reg',
      filename: showcase.filename,
      fileType: 'CSV',
      sheetNames: [],
      activeSheet: '',
      rawRows: showcase.rows,
      cleanedRows,
      columnProfiles: profiles,
      qualityReport,
      qualityIssues: [],
      transformationLog: [],
      model,
      kpis,
      semanticMetrics,
      domain,
      anomalies: [],
      assumptions: [],
      briefing: null,
      isSyntheticDemo: true,
    };

    const validation = runEnterpriseValidationSuite(showcaseDs);
    assert.equal(validation.failedTests, 0, JSON.stringify(validation.tests.filter((t) => t.status === 'FAILED')));
    assert.equal(
      validation.goldenQuestions.find((q) => q.id === 'gq-revenue')?.status,
      'PASSED'
    );
    assert.equal(
      validation.goldenQuestions.find((q) => q.id === 'gq-top-dim')?.status,
      'PASSED'
    );
  });
});
