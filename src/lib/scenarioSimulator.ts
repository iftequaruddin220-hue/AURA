import { formatNumber } from './metricEngine';
import { parseInternationalNumber, detectColumnCurrencies } from './numberParser';
import { FORMULA_REGISTER, type AnalyticalStatus, isCellMissing } from './analyticalContract';

export interface ScenarioParams {
  priceChangePct: number;    // -50% to +50%
  volumeChangePct: number;   // -50% to +50%
  costInflationPct: number;  // -30% to +50%
  churnRatePct: number;      // 0% to 30%
  fixedCostShare?: number;   // 0 to 1 (proportion of baseline cost that does not scale with volume)
}

export interface ScenarioResult {
  available: boolean;
  status: AnalyticalStatus;
  limitation?: string;
  resultLabel: string;
  assumptions: string[];
  formulaId: string;
  formulaVersion: string;
  rowsIncluded: number;
  rowsExcluded: number;
  baselineRevenue: number;
  simulatedRevenue: number;
  revenueVariance: number;
  revenueVariancePct: number;

  baselineCost: number;
  simulatedCost: number;
  fixedCostShare: number;

  baselineProfit: number;
  simulatedProfit: number;
  profitVariance: number;
  profitVariancePct: number | null;

  baselineMarginRatio: number;
  simulatedMarginRatio: number;
  marginChangePercentagePoints: number;

  // Backward-compatible aliases preserving units explicitly documented above
  baselineMarginPct: number;
  simulatedMarginPct: number;
  marginVariancePct: number;

  formatted: {
    baselineRev: string;
    simulatedRev: string;
    revVar: string;
    baselineProf: string;
    simulatedProf: string;
    profVar: string;
    baselineMargin: string;
    simulatedMargin: string;
    marginVar: string;
  };
}

export function simulateWhatIfScenario(
  rows: Record<string, any>[],
  revenueCol: string | undefined,
  profitCol: string | undefined,
  params: ScenarioParams
): ScenarioResult {
  const fixedCostShare = Math.max(
    0,
    Math.min(1, Number.isFinite(params.fixedCostShare) ? params.fixedCostShare! : 0)
  );
  const resultLabel = 'Scenario estimate under supplied assumptions (deterministic sensitivity model, not an empirical forecast).';
  const baseAssumptions = [
    `Fixed cost share of baseline cost = ${(fixedCostShare * 100).toFixed(0)}%; variable cost share = ${((1 - fixedCostShare) * 100).toFixed(0)}%.`,
    'Retention factor multiplies revenue only; variable cost scales linearly with volume factor and cost inflation.',
    'Demand price elasticity, taxes, capacity limits, and stochastic market shocks are not modeled.',
  ];

  const makeUnavailable = (
    status: AnalyticalStatus,
    limitation: string,
    rowsIncluded: number,
    rowsExcluded: number,
    baselineRevenue = 0,
    baselineProfit = 0
  ): ScenarioResult => ({
    available: false,
    status,
    limitation,
    resultLabel,
    assumptions: baseAssumptions,
    formulaId: FORMULA_REGISTER.SCENARIO_SENSITIVITY.id,
    formulaVersion: FORMULA_REGISTER.SCENARIO_SENSITIVITY.version,
    rowsIncluded,
    rowsExcluded,
    baselineRevenue,
    simulatedRevenue: 0,
    revenueVariance: 0,
    revenueVariancePct: 0,
    baselineCost: 0,
    simulatedCost: 0,
    fixedCostShare,
    baselineProfit,
    simulatedProfit: 0,
    profitVariance: 0,
    profitVariancePct: null,
    baselineMarginRatio: 0,
    simulatedMarginRatio: 0,
    marginChangePercentagePoints: 0,
    baselineMarginPct: 0,
    simulatedMarginPct: 0,
    marginVariancePct: 0,
    formatted: {
      baselineRev: '—',
      simulatedRev: '—',
      revVar: '—',
      baselineProf: '—',
      simulatedProf: '—',
      profVar: '—',
      baselineMargin: '—',
      simulatedMargin: '—',
      marginVar: '—',
    },
  });

  if (!rows || rows.length === 0 || !revenueCol || !profitCol) {
    return makeUnavailable(
      'INSUFFICIENT_DATA',
      !revenueCol || !profitCol
        ? 'Map both a revenue and profit measure to run this scenario.'
        : 'No rows are available for this scenario.',
      0,
      rows?.length || 0
    );
  }

  const revCurrencies = detectColumnCurrencies(rows, revenueCol);
  const profCurrencies = detectColumnCurrencies(rows, profitCol);
  if (revCurrencies.hasMixedCurrencies || profCurrencies.hasMixedCurrencies) {
    return makeUnavailable(
      'MIXED_CURRENCY',
      'Mixed currencies detected in mapped revenue or profit column. Normalize to a single currency before scenario simulation.',
      0,
      rows.length
    );
  }

  const parseFinite = (value: unknown): number | null => {
    if (isCellMissing(value)) return null;
    const parsed = parseInternationalNumber(value);
    return parsed.isValid && Number.isFinite(parsed.value)
      ? (Object.is(parsed.value, -0) ? 0 : parsed.value)
      : null;
  };

  const completePairs: { rev: number; prof: number }[] = [];
  for (const row of rows) {
    const rev = parseFinite(row[revenueCol]);
    const prof = parseFinite(row[profitCol]);
    if (rev !== null && prof !== null) {
      completePairs.push({ rev, prof });
    }
  }

  if (completePairs.length === 0) {
    return makeUnavailable(
      'INSUFFICIENT_DATA',
      `No rows contain valid finite values for both ${revenueCol} and ${profitCol}.`,
      0,
      rows.length
    );
  }

  const baseRev = completePairs.reduce((acc, p) => acc + p.rev, 0);
  const baseProf = completePairs.reduce((acc, p) => acc + p.prof, 0);
  if (baseRev <= 0) {
    return makeUnavailable(
      'UNDEFINED_ZERO_BASELINE',
      `The total ${revenueCol} must be positive to compute scenario margin and revenue percentages.`,
      completePairs.length,
      rows.length - completePairs.length,
      baseRev,
      baseProf
    );
  }

  const baseCost = baseRev - baseProf;
  const priceFactor = 1 + Math.max(-50, Math.min(50, Number.isFinite(params.priceChangePct) ? params.priceChangePct : 0)) / 100;
  const volumeFactor = 1 + Math.max(-50, Math.min(50, Number.isFinite(params.volumeChangePct) ? params.volumeChangePct : 0)) / 100;
  const costFactor = 1 + Math.max(-30, Math.min(50, Number.isFinite(params.costInflationPct) ? params.costInflationPct : 0)) / 100;
  const retentionFactor = 1 - Math.max(0, Math.min(30, Number.isFinite(params.churnRatePct) ? params.churnRatePct : 0)) / 100;

  const simRev = baseRev * priceFactor * volumeFactor * retentionFactor;
  const fixedCost = baseCost * fixedCostShare * costFactor;
  const variableCost = baseCost * (1 - fixedCostShare) * volumeFactor * costFactor;
  const simCost = fixedCost + variableCost;
  const simProf = simRev - simCost;

  const revVar = simRev - baseRev;
  const revVarPct = (revVar / baseRev) * 100;

  const profVar = simProf - baseProf;
  const profVarPct = baseProf !== 0 ? (profVar / Math.abs(baseProf)) * 100 : null;

  const baseMarginRatio = baseProf / baseRev;
  const simMarginRatio = simRev > 0 ? simProf / simRev : 0;
  const marginChangePercentagePoints = (simMarginRatio - baseMarginRatio) * 100;

  const detectedCurrency = revCurrencies.currencies[0] || profCurrencies.currencies[0];
  const isCurrency = Boolean(detectedCurrency);

  return {
    available: true,
    status: profVarPct === null ? 'UNDEFINED_ZERO_BASELINE' : 'AVAILABLE',
    resultLabel,
    assumptions: baseAssumptions,
    formulaId: FORMULA_REGISTER.SCENARIO_SENSITIVITY.id,
    formulaVersion: FORMULA_REGISTER.SCENARIO_SENSITIVITY.version,
    rowsIncluded: completePairs.length,
    rowsExcluded: rows.length - completePairs.length,
    baselineRevenue: baseRev,
    simulatedRevenue: simRev,
    revenueVariance: revVar,
    revenueVariancePct: revVarPct,

    baselineCost: baseCost,
    simulatedCost: simCost,
    fixedCostShare,

    baselineProfit: baseProf,
    simulatedProfit: simProf,
    profitVariance: profVar,
    profitVariancePct: profVarPct,

    baselineMarginRatio: baseMarginRatio,
    simulatedMarginRatio: simMarginRatio,
    marginChangePercentagePoints,

    baselineMarginPct: baseMarginRatio,
    simulatedMarginPct: simMarginRatio,
    marginVariancePct: marginChangePercentagePoints,

    formatted: {
      baselineRev: formatNumber(baseRev, isCurrency, false, '', 'ratio', detectedCurrency),
      simulatedRev: formatNumber(simRev, isCurrency, false, '', 'ratio', detectedCurrency),
      revVar: `${revVar >= 0 ? '+' : ''}${formatNumber(revVar, isCurrency, false, '', 'ratio', detectedCurrency)} (${revVarPct >= 0 ? '+' : ''}${revVarPct.toFixed(1)}%)`,
      baselineProf: formatNumber(baseProf, isCurrency, false, '', 'ratio', detectedCurrency),
      simulatedProf: formatNumber(simProf, isCurrency, false, '', 'ratio', detectedCurrency),
      profVar:
        profVarPct === null
          ? `${profVar >= 0 ? '+' : ''}${formatNumber(profVar, isCurrency, false, '', 'ratio', detectedCurrency)} (N/A — 0 baseline)`
          : `${profVar >= 0 ? '+' : ''}${formatNumber(profVar, isCurrency, false, '', 'ratio', detectedCurrency)} (${profVarPct >= 0 ? '+' : ''}${profVarPct.toFixed(1)}%)`,
      baselineMargin: `${(baseMarginRatio * 100).toFixed(1)}%`,
      simulatedMargin: `${(simMarginRatio * 100).toFixed(1)}%`,
      marginVar: `${marginChangePercentagePoints >= 0 ? '+' : ''}${marginChangePercentagePoints.toFixed(1)} pts`,
    },
  };
}

export interface ForecastPoint {
  period: string;
  actual?: number;
  forecast?: number;
  lowerBound?: number;
  upperBound?: number;
}

export interface LinearForecastOptions {
  enforceNonNegative?: boolean;
}

/**
 * OLS linear regression projection with centered sum-of-squares S_xx prediction interval:
 *   margin = 1.96 * s * sqrt(1 + 1/n + (x0 - x_bar)^2 / S_xx)
 * Requires n >= 3 finite observations for residual degrees of freedom (n - 2 >= 1).
 */
export function generateLinearForecast(
  timeSeries: { date: string; value: number }[],
  periodsAhead = 4,
  options?: LinearForecastOptions
): ForecastPoint[] {
  if (!timeSeries || timeSeries.length < 3) return [];

  const clean = timeSeries.filter((pt) => typeof pt.value === 'number' && Number.isFinite(pt.value));
  if (clean.length < 3) return [];

  const n = clean.length;
  const horizon = Number.isFinite(periodsAhead) ? Math.max(1, Math.min(120, Math.floor(periodsAhead))) : 4;
  const enforceNonNegative = options?.enforceNonNegative === true;

  const points: ForecastPoint[] = clean.map((t) => ({
    period: t.date,
    actual: Object.is(t.value, -0) ? 0 : t.value,
  }));

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += clean[i].value;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = i - meanX;
    const dy = clean[i].value - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
  }

  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;

  let sumResidualSq = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * i;
    const residual = clean[i].value - predicted;
    sumResidualSq += residual * residual;
  }

  // Degrees of freedom n - 2 (>= 1 since n >= 3); never use negative or arbitrary fallback SE
  const stdError = Math.sqrt(sumResidualSq / (n - 2));

  for (let step = 1; step <= horizon; step++) {
    const futureIndex = n - 1 + step;
    const rawProjected = intercept + slope * futureIndex;
    const projectedVal = enforceNonNegative ? Math.max(0, rawProjected) : rawProjected;
    const leverage = sxx > 0 ? Math.pow(futureIndex - meanX, 2) / sxx : 0;
    const margin = stdError * 1.96 * Math.sqrt(1 + 1 / n + leverage);
    const lowerRaw = projectedVal - margin;
    const upperRaw = projectedVal + margin;

    points.push({
      period: `P+${step} Proj`,
      forecast: Number(projectedVal.toFixed(4)),
      lowerBound: Number((enforceNonNegative ? Math.max(0, lowerRaw) : lowerRaw).toFixed(4)),
      upperBound: Number(upperRaw.toFixed(4)),
    });
  }

  return points;
}
