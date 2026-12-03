import { formatNumber } from './metricEngine';
import { parseInternationalNumber } from './numberParser';

export interface ScenarioParams {
  priceChangePct: number;    // -50% to +50%
  volumeChangePct: number;   // -50% to +50%
  costInflationPct: number;  // -30% to +50%
  churnRatePct: number;      // 0% to 30%
}

export interface ScenarioResult {
  available: boolean;
  limitation?: string;
  rowsIncluded: number;
  rowsExcluded: number;
  baselineRevenue: number;
  simulatedRevenue: number;
  revenueVariance: number;
  revenueVariancePct: number;

  baselineProfit: number;
  simulatedProfit: number;
  profitVariance: number;
  profitVariancePct: number;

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
  if (!rows || rows.length === 0 || !revenueCol || !profitCol) {
    return {
      available: false,
      limitation: !revenueCol || !profitCol ? 'Map both a revenue and profit measure to run this scenario.' : 'No rows are available for this scenario.',
      rowsIncluded: 0,
      rowsExcluded: rows?.length || 0,
      baselineRevenue: 0,
      simulatedRevenue: 0,
      revenueVariance: 0,
      revenueVariancePct: 0,
      baselineProfit: 0,
      simulatedProfit: 0,
      profitVariance: 0,
      profitVariancePct: 0,
      baselineMarginPct: 0,
      simulatedMarginPct: 0,
      marginVariancePct: 0,
      formatted: {
        baselineRev: '$0',
        simulatedRev: '$0',
        revVar: '$0',
        baselineProf: '$0',
        simulatedProf: '$0',
        profVar: '$0',
        baselineMargin: '0.0%',
        simulatedMargin: '0.0%',
        marginVar: '0.0%',
      },
    };
  }

  const parseFinite = (value: unknown): number | null => {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const parsed = typeof value === 'number' ? { isValid: Number.isFinite(value), value } : parseInternationalNumber(value);
    return parsed.isValid && Number.isFinite(parsed.value) ? parsed.value : null;
  };
  const completeRows = rows.filter((row) => parseFinite(row[revenueCol]) !== null && parseFinite(row[profitCol]) !== null);
  if (completeRows.length === 0) {
    return {
      available: false,
      limitation: `No rows contain valid values for both ${revenueCol} and ${profitCol}.`,
      rowsIncluded: 0,
      rowsExcluded: rows.length,
      baselineRevenue: 0, simulatedRevenue: 0, revenueVariance: 0, revenueVariancePct: 0,
      baselineProfit: 0, simulatedProfit: 0, profitVariance: 0, profitVariancePct: 0,
      baselineMarginPct: 0, simulatedMarginPct: 0, marginVariancePct: 0,
      formatted: { baselineRev: '—', simulatedRev: '—', revVar: '—', baselineProf: '—', simulatedProf: '—', profVar: '—', baselineMargin: '—', simulatedMargin: '—', marginVar: '—' },
    };
  }
  const baseRev = completeRows.reduce((acc, row) => acc + (parseFinite(row[revenueCol]) ?? 0), 0);
  const baseProf = completeRows.reduce((acc, row) => acc + (parseFinite(row[profitCol]) ?? 0), 0);
  if (baseRev <= 0) {
    return {
      available: false,
      limitation: `The total ${revenueCol} must be positive to calculate scenario percentages.`,
      rowsIncluded: completeRows.length,
      rowsExcluded: rows.length - completeRows.length,
      baselineRevenue: baseRev, simulatedRevenue: 0, revenueVariance: 0, revenueVariancePct: 0,
      baselineProfit: baseProf, simulatedProfit: 0, profitVariance: 0, profitVariancePct: 0,
      baselineMarginPct: 0, simulatedMarginPct: 0, marginVariancePct: 0,
      formatted: { baselineRev: '—', simulatedRev: '—', revVar: '—', baselineProf: '—', simulatedProf: '—', profVar: '—', baselineMargin: '—', simulatedMargin: '—', marginVar: '—' },
    };
  }
  const baseCost = baseRev - baseProf;

  const priceFactor = 1 + Math.max(-50, Math.min(50, Number.isFinite(params.priceChangePct) ? params.priceChangePct : 0)) / 100;
  const volumeFactor = 1 + Math.max(-50, Math.min(50, Number.isFinite(params.volumeChangePct) ? params.volumeChangePct : 0)) / 100;
  const costFactor = 1 + Math.max(-30, Math.min(50, Number.isFinite(params.costInflationPct) ? params.costInflationPct : 0)) / 100;
  const retentionFactor = 1 - Math.max(0, Math.min(30, Number.isFinite(params.churnRatePct) ? params.churnRatePct : 0)) / 100;

  // Effective simulated revenue: BaseRev * PriceFactor * VolumeFactor * RetentionFactor
  const simRev = baseRev * priceFactor * volumeFactor * retentionFactor;
  // Effective simulated cost: BaseCost * CostFactor * VolumeFactor
  const simCost = baseCost * costFactor * volumeFactor;
  const simProf = simRev - simCost;

  const revVar = simRev - baseRev;
  const revVarPct = baseRev > 0 ? (revVar / baseRev) * 100 : 0;

  const profVar = simProf - baseProf;
  const profVarPct = baseProf !== 0 ? (profVar / Math.abs(baseProf)) * 100 : 0;

  const baseMargin = baseRev > 0 ? baseProf / baseRev : 0;
  const simMargin = simRev > 0 ? simProf / simRev : 0;
  const marginVarPct = (simMargin - baseMargin) * 100;

  return {
    available: true,
    rowsIncluded: completeRows.length,
    rowsExcluded: rows.length - completeRows.length,
    baselineRevenue: baseRev,
    simulatedRevenue: simRev,
    revenueVariance: revVar,
    revenueVariancePct: revVarPct,

    baselineProfit: baseProf,
    simulatedProfit: simProf,
    profitVariance: profVar,
    profitVariancePct: profVarPct,

    baselineMarginPct: baseMargin,
    simulatedMarginPct: simMargin,
    marginVariancePct: marginVarPct,

    formatted: {
      baselineRev: formatNumber(baseRev),
      simulatedRev: formatNumber(simRev),
      revVar: `${revVar >= 0 ? '+' : ''}${formatNumber(revVar)} (${revVarPct >= 0 ? '+' : ''}${revVarPct.toFixed(1)}%)`,
      baselineProf: formatNumber(baseProf),
      simulatedProf: formatNumber(simProf),
      profVar: `${profVar >= 0 ? '+' : ''}${formatNumber(profVar)} (${profVarPct >= 0 ? '+' : ''}${profVarPct.toFixed(1)}%)`,
      baselineMargin: `${(baseMargin * 100).toFixed(1)}%`,
      simulatedMargin: `${(simMargin * 100).toFixed(1)}%`,
      marginVar: `${marginVarPct >= 0 ? '+' : ''}${marginVarPct.toFixed(1)} pts`,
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

export function generateLinearForecast(
  timeSeries: { date: string; value: number }[],
  periodsAhead = 4
): ForecastPoint[] {
  if (!timeSeries || timeSeries.length < 2) return [];

  const points: ForecastPoint[] = timeSeries.map((t) => ({
    period: t.date,
    actual: t.value,
  }));

  const n = timeSeries.length;
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;

  for (let i = 0; i < n; i++) {
    const x = i;
    const y = timeSeries[i].value;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumX2 += x * x;
  }

  const denominator = n * sumX2 - sumX * sumX;
  const slope = denominator !== 0 ? (n * sumXY - sumX * sumY) / denominator : 0;
  const intercept = (sumY - slope * sumX) / n;

  // Compute residual standard error
  let sumResidualSq = 0;
  for (let i = 0; i < n; i++) {
    const predicted = intercept + slope * i;
    sumResidualSq += Math.pow(timeSeries[i].value - predicted, 2);
  }
  const stdError = Math.sqrt(sumResidualSq / Math.max(1, n - 2)) || (sumY / n) * 0.1;

  // Project future periods
  for (let step = 1; step <= periodsAhead; step++) {
    const futureIndex = n - 1 + step;
    const projectedVal = Math.max(0, intercept + slope * futureIndex);
    const uncertaintyBand = stdError * 1.96 * Math.sqrt(1 + 1 / n + Math.pow(futureIndex - sumX / n, 2) / sumX2);

    points.push({
      period: `P+${step} Proj`,
      forecast: Math.round(projectedVal),
      lowerBound: Math.round(Math.max(0, projectedVal - uncertaintyBand)),
      upperBound: Math.round(projectedVal + uncertaintyBand),
    });
  }

  return points;
}
