import { RawRow, ForecastDataPoint, ForecastModelMetadata } from '../types';
import { parseDateDeterministic } from './calendarEngine';
import { parseInternationalNumber } from './numberParser';
import { FORMULA_REGISTER, isCellMissing } from './analyticalContract';

export interface ForecastOptions {
  metricCol: string;
  timeCol?: string;
  horizonPeriods?: number; // e.g. 6 periods
  confidenceLevel?: 80 | 90 | 95;
  granularity?: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';
  enforceNonNegative?: boolean;
}

interface HoltFitResult {
  level: number;
  trend: number;
  fitted: number[];
  residuals: number[];
  sse: number;
  alpha: number;
  beta: number;
  phi: number;
}

function dampedTrendFactor(phi: number, h: number): number {
  if (h <= 0) return 0;
  if (Math.abs(1 - phi) < 1e-9) return h;
  return (phi * (1 - Math.pow(phi, h))) / (1 - phi);
}

/**
 * Standard Gardner-McKenzie Damped Holt recurrence:
 *   y_hat_{t|t-1} = l_{t-1} + phi * b_{t-1}
 *   l_t = alpha * y_t + (1 - alpha) * (l_{t-1} + phi * b_{t-1})
 *   b_t = beta * (l_t - l_{t-1}) + (1 - beta) * phi * b_{t-1}
 */
function runDampedHolt(
  series: number[],
  alpha: number,
  beta: number,
  phi: number
): HoltFitResult {
  let level = series[0];
  let trend = series.length > 1 ? series[1] - series[0] : 0;
  const fitted: number[] = [level];
  const residuals: number[] = [0];
  let sse = 0;

  for (let t = 1; t < series.length; t++) {
    const prevLevel = level;
    const predicted = prevLevel + phi * trend;
    const residual = series[t] - predicted;
    fitted.push(predicted);
    residuals.push(residual);
    sse += residual * residual;
    level = alpha * series[t] + (1 - alpha) * predicted;
    trend = beta * (level - prevLevel) + (1 - beta) * phi * trend;
  }

  return { level, trend, fitted, residuals, sse, alpha, beta, phi };
}

function fitOptimalDampedHolt(series: number[]): HoltFitResult {
  const alphas = [0.2, 0.35, 0.5, 0.7, 0.9];
  const betas = [0.05, 0.15, 0.3, 0.5];
  const phis = [0.8, 0.85, 0.9, 0.95, 0.98, 1.0];

  let best = runDampedHolt(series, 0.35, 0.15, 0.95);
  for (const alpha of alphas) {
    for (const beta of betas) {
      for (const phi of phis) {
        const candidate = runDampedHolt(series, alpha, beta, phi);
        if (candidate.sse < best.sse - 1e-10) {
          best = candidate;
        }
      }
    }
  }
  return best;
}

/**
 * ETS(A, Ad, N) h-step forecast error standard deviation:
 *   sigma_h = sigma * sqrt(1 + sum_{j=1..h-1} (alpha + alpha * beta * sum_{i=1..j} phi^i)^2)
 */
function computeHorizonStandardError(
  sigma: number,
  alpha: number,
  beta: number,
  phi: number,
  h: number
): number {
  if (sigma <= 0) return 0;
  let varianceFactor = 1;
  for (let j = 1; j <= h - 1; j++) {
    const cj = alpha + alpha * beta * dampedTrendFactor(phi, j);
    varianceFactor += cj * cj;
  }
  return sigma * Math.sqrt(varianceFactor);
}

function computeAccuracyMetrics(
  pairs: { actual: number; forecast: number; covered?: boolean }[]
): {
  mae: number | null;
  rmse: number | null;
  smape: number | null;
  mape: number | null;
  mapeValidDenominatorCount: number;
  mapeExcludedZeroCount: number;
  empiricalIntervalCoveragePct: number | null;
} {
  if (pairs.length === 0) {
    return {
      mae: null,
      rmse: null,
      smape: null,
      mape: null,
      mapeValidDenominatorCount: 0,
      mapeExcludedZeroCount: 0,
      empiricalIntervalCoveragePct: null,
    };
  }

  let absErrSum = 0;
  let sqErrSum = 0;
  let smapeSum = 0;
  let absPctErrSum = 0;
  let mapeValidDenominatorCount = 0;
  let mapeExcludedZeroCount = 0;
  let coveredEvalCount = 0;
  let coveredHitCount = 0;

  for (const p of pairs) {
    const err = p.actual - p.forecast;
    const absErr = Math.abs(err);
    absErrSum += absErr;
    sqErrSum += err * err;

    const denomSmape = Math.abs(p.actual) + Math.abs(p.forecast);
    smapeSum += denomSmape > 0 ? (200 * absErr) / denomSmape : 0;

    if (Math.abs(p.actual) > 1e-9) {
      absPctErrSum += (absErr / Math.abs(p.actual)) * 100;
      mapeValidDenominatorCount++;
    } else {
      mapeExcludedZeroCount++;
    }

    if (typeof p.covered === 'boolean') {
      coveredEvalCount++;
      if (p.covered) coveredHitCount++;
    }
  }

  return {
    mae: Number((absErrSum / pairs.length).toFixed(4)),
    rmse: Number(Math.sqrt(sqErrSum / pairs.length).toFixed(4)),
    smape: Number((smapeSum / pairs.length).toFixed(2)),
    mape: mapeValidDenominatorCount > 0 ? Number((absPctErrSum / mapeValidDenominatorCount).toFixed(2)) : null,
    mapeValidDenominatorCount,
    mapeExcludedZeroCount,
    empiricalIntervalCoveragePct:
      coveredEvalCount > 0 ? Number(((coveredHitCount / coveredEvalCount) * 100).toFixed(1)) : null,
  };
}

export function generateTimeSeriesForecast(
  rows: RawRow[],
  options: ForecastOptions
): { points: ForecastDataPoint[]; metadata: ForecastModelMetadata } {
  const { metricCol, timeCol, confidenceLevel = 95, granularity = 'Monthly', enforceNonNegative = false } = options;
  const horizonPeriods = Number.isFinite(options.horizonPeriods)
    ? Math.min(120, Math.max(1, Math.floor(options.horizonPeriods!)))
    : 6;

  const buildMetadata = (
    trainingPeriodStart: string,
    trainingPeriodEnd: string,
    limitations: string[],
    extras: Partial<ForecastModelMetadata> = {}
  ): ForecastModelMetadata => ({
    metricName: metricCol,
    timeCol: timeCol || 'None',
    horizonPeriods,
    granularity,
    confidenceLevel,
    seasonality: 'None',
    modelAlgorithm: 'Damped Holt Trend',
    trainingPeriodStart,
    trainingPeriodEnd,
    mape: extras.mape ?? null,
    parameters: extras.parameters,
    mae: extras.mae ?? null,
    rmse: extras.rmse ?? null,
    smape: extras.smape ?? null,
    mapeValidDenominatorCount: extras.mapeValidDenominatorCount ?? 0,
    mapeExcludedZeroCount: extras.mapeExcludedZeroCount ?? 0,
    empiricalIntervalCoveragePct: extras.empiricalIntervalCoveragePct ?? null,
    holdoutCount: extras.holdoutCount ?? 0,
    isPerfectFit: extras.isPerfectFit ?? false,
    formulaId: FORMULA_REGISTER.FORECAST_DAMPED_HOLT.id,
    formulaVersion: FORMULA_REGISTER.FORECAST_DAMPED_HOLT.version,
    assumptions: [
      'Gardner-McKenzie Damped Holt (ETS(A,Ad,N)) projects level and damped slope from contiguous observed periods.',
      'Missing or non-finite metric values are excluded before period aggregation rather than imputed as zero.',
      'Exogenous shocks and multi-seasonality effects are not explicitly modeled.',
    ],
    limitations,
  });

  if (!rows || rows.length === 0) {
    return {
      points: [],
      metadata: buildMetadata('N/A', 'N/A', ['Forecast cannot be computed without input rows.']),
    };
  }

  let skippedMissingOrInvalid = 0;
  let skippedInvalidDate = 0;
  const bucketMap = new Map<string, { timestamp: number; sum: number; count: number }>();

  for (const r of rows) {
    const rawDate = timeCol ? r[timeCol] : r['Date'] || r['Order_Date'] || r['Transaction_Date'];
    const parsedDate = parseDateDeterministic(rawDate);
    if (!parsedDate) {
      skippedInvalidDate++;
      continue;
    }

    const rawMetric = r[metricCol];
    if (isCellMissing(rawMetric)) {
      skippedMissingOrInvalid++;
      continue;
    }
    const parsedVal = parseInternationalNumber(rawMetric);
    if (!parsedVal.isValid || !Number.isFinite(parsedVal.value)) {
      skippedMissingOrInvalid++;
      continue;
    }
    const val = Object.is(parsedVal.value, -0) ? 0 : parsedVal.value;

    const year = parsedDate.getUTCFullYear();
    const month = parsedDate.getUTCMonth();
    let bucketKey: string;
    let bucketTime: number;

    if (granularity === 'Daily') {
      bucketKey = parsedDate.toISOString().slice(0, 10);
      bucketTime = Date.UTC(year, month, parsedDate.getUTCDate());
    } else if (granularity === 'Weekly') {
      const monday = new Date(Date.UTC(year, month, parsedDate.getUTCDate()));
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
      bucketKey = monday.toISOString().slice(0, 10);
      bucketTime = monday.getTime();
    } else if (granularity === 'Quarterly') {
      const quarterStartMonth = Math.floor(month / 3) * 3;
      bucketKey = `${year}-Q${Math.floor(month / 3) + 1}`;
      bucketTime = Date.UTC(year, quarterStartMonth, 1);
    } else {
      bucketKey = `${year}-${String(month + 1).padStart(2, '0')}`;
      bucketTime = Date.UTC(year, month, 1);
    }

    const existing = bucketMap.get(bucketKey);
    if (existing) {
      existing.sum += val;
      existing.count += 1;
    } else {
      bucketMap.set(bucketKey, { timestamp: bucketTime, sum: val, count: 1 });
    }
  }

  const historicalBuckets = Array.from(bucketMap.entries())
    .map(([key, data]) => ({ key, ...data }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const historicalPoints: ForecastDataPoint[] = historicalBuckets.map((bucket) => ({
    date: bucket.key,
    timestamp: bucket.timestamp,
    actual: Number(bucket.sum.toFixed(2)),
    forecast: undefined,
    isForecast: false,
  }));

  if (historicalBuckets.length < 3) {
    const reason = historicalBuckets.length === 0
      ? `No valid chronological observations were found for "${metricCol}" in ${timeCol || 'the detected date fields'}.`
      : `Only ${historicalBuckets.length} distinct valid ${granularity.toLowerCase()} period(s) were found; at least 3 are required.`;
    return {
      points: historicalPoints,
      metadata: buildMetadata(
        historicalBuckets[0]?.key || 'N/A',
        historicalBuckets[historicalBuckets.length - 1]?.key || 'N/A',
        [reason, 'No forecast was generated because the available time series is insufficient.']
      ),
    };
  }

  for (let index = 1; index < historicalBuckets.length; index++) {
    const expected = new Date(historicalBuckets[index - 1].timestamp);
    if (granularity === 'Daily') expected.setUTCDate(expected.getUTCDate() + 1);
    else if (granularity === 'Weekly') expected.setUTCDate(expected.getUTCDate() + 7);
    else if (granularity === 'Quarterly') expected.setUTCMonth(expected.getUTCMonth() + 3);
    else expected.setUTCMonth(expected.getUTCMonth() + 1);
    if (expected.getTime() !== historicalBuckets[index].timestamp) {
      return {
        points: historicalPoints,
        metadata: buildMetadata(
          historicalBuckets[0].key,
          historicalBuckets[historicalBuckets.length - 1].key,
          ['The observed time series contains missing periods. Missing periods are not assumed to be zero, so no forecast was generated.']
        ),
      };
    }
  }

  const n = historicalBuckets.length;
  const series = historicalBuckets.map((b) => b.sum);
  const zScore = confidenceLevel === 95 ? 1.96 : confidenceLevel === 90 ? 1.645 : 1.282;

  // Optimize Gardner-McKenzie damped Holt parameters on the full series
  const fullFit = fitOptimalDampedHolt(series);
  const dof = Math.max(1, n - 2);
  let sse = 0;
  for (let t = 1; t < n; t++) {
    sse += fullFit.residuals[t] * fullFit.residuals[t];
  }
  const sigma = Math.sqrt(sse / dof);
  const isPerfectFit = sigma <= 1e-10;

  // Rolling-origin holdout backtest (1-step ahead from expanding origins when n >= 5)
  const holdoutPairs: { actual: number; forecast: number; covered: boolean }[] = [];
  if (n >= 5) {
    const startOrigin = Math.max(3, Math.floor(n * 0.5));
    for (let originLen = startOrigin; originLen < n; originLen++) {
      const subSeries = series.slice(0, originLen);
      const subFit = fitOptimalDampedHolt(subSeries);
      let subSse = 0;
      for (let t = 1; t < originLen; t++) {
        subSse += subFit.residuals[t] * subFit.residuals[t];
      }
      const subSigma = Math.sqrt(subSse / Math.max(1, originLen - 2));
      const oneStepForecast = subFit.level + subFit.phi * subFit.trend;
      const margin = zScore * subSigma;
      const actual = series[originLen];
      const tol = subSigma <= 1e-10 ? 1e-6 : 0;
      const covered = actual >= oneStepForecast - margin - tol && actual <= oneStepForecast + margin + tol;
      holdoutPairs.push({ actual, forecast: oneStepForecast, covered });
    }
  }

  const accuracySourcePairs =
    holdoutPairs.length > 0
      ? holdoutPairs
      : series.slice(1).map((actual, idx) => ({ actual, forecast: fullFit.fitted[idx + 1] }));

  const accuracy = computeAccuracyMetrics(accuracySourcePairs);

  const resultPoints: ForecastDataPoint[] = [...historicalPoints];
  const lastBucket = historicalBuckets[n - 1];

  for (let h = 1; h <= horizonPeriods; h++) {
    const futureDateObj = new Date(lastBucket.timestamp);
    if (granularity === 'Daily') futureDateObj.setUTCDate(futureDateObj.getUTCDate() + h);
    else if (granularity === 'Weekly') futureDateObj.setUTCDate(futureDateObj.getUTCDate() + 7 * h);
    else if (granularity === 'Quarterly') futureDateObj.setUTCMonth(futureDateObj.getUTCMonth() + 3 * h);
    else futureDateObj.setUTCMonth(futureDateObj.getUTCMonth() + h);
    const futureTime = futureDateObj.getTime();
    let futureLabel = '';

    if (granularity === 'Daily' || granularity === 'Weekly') {
      futureLabel = futureDateObj.toISOString().slice(0, 10);
    } else if (granularity === 'Quarterly') {
      const q = Math.floor(futureDateObj.getUTCMonth() / 3) + 1;
      futureLabel = `${futureDateObj.getUTCFullYear()}-Q${q}`;
    } else {
      futureLabel = `${futureDateObj.getUTCFullYear()}-${String(futureDateObj.getUTCMonth() + 1).padStart(2, '0')}`;
    }

    const rawForecast = fullFit.level + fullFit.trend * dampedTrendFactor(fullFit.phi, h);
    const forecastVal = enforceNonNegative ? Math.max(0, rawForecast) : rawForecast;
    const horizonSigma = computeHorizonStandardError(sigma, fullFit.alpha, fullFit.beta, fullFit.phi, h);
    const margin = zScore * horizonSigma;
    const lowerBound = enforceNonNegative ? Math.max(0, forecastVal - margin) : forecastVal - margin;
    const upperBound = forecastVal + margin;

    resultPoints.push({
      date: futureLabel,
      timestamp: futureTime,
      forecast: Number(forecastVal.toFixed(2)),
      lowerBound: Number(lowerBound.toFixed(2)),
      upperBound: Number(upperBound.toFixed(2)),
      isForecast: true,
    });
  }

  const limitations: string[] = [];
  if (skippedMissingOrInvalid > 0) {
    limitations.push(`${skippedMissingOrInvalid} row(s) with missing or non-numeric "${metricCol}" values were excluded.`);
  }
  if (skippedInvalidDate > 0) {
    limitations.push(`${skippedInvalidDate} row(s) with invalid or unparseable dates were excluded.`);
  }
  if (isPerfectFit) {
    limitations.push(
      'In-sample residuals equal zero (perfect deterministic fit); prediction intervals have zero width and do not reflect external structural risk.'
    );
  } else {
    limitations.push(
      'Prediction intervals use ETS(A,Ad,N) Gaussian state-space error propagation assuming homoskedastic, uncorrelated 1-step residuals.'
    );
  }
  if (holdoutPairs.length === 0) {
    limitations.push(
      'Fewer than 5 historical periods available; MAE/RMSE/sMAPE reflect 1-step in-sample training errors and empirical interval coverage is unavailable.'
    );
  } else if (
    accuracy.empiricalIntervalCoveragePct !== null &&
    accuracy.empiricalIntervalCoveragePct < confidenceLevel
  ) {
    limitations.push(
      `Rolling-origin empirical coverage was ${accuracy.empiricalIntervalCoveragePct}% across ${holdoutPairs.length} holdout steps (below nominal ${confidenceLevel}%).`
    );
  }
  if (accuracy.mape === null) {
    limitations.push('MAPE is unavailable because all evaluated actual observations equal zero; inspect MAE, RMSE, and sMAPE instead.');
  } else if (accuracy.mapeExcludedZeroCount > 0) {
    limitations.push(
      `MAPE excluded ${accuracy.mapeExcludedZeroCount} zero-valued actual observation(s) (valid denominator count: ${accuracy.mapeValidDenominatorCount}).`
    );
  }

  return {
    points: resultPoints,
    metadata: buildMetadata(historicalBuckets[0].key, lastBucket.key, limitations, {
      parameters: {
        alpha: fullFit.alpha,
        beta: fullFit.beta,
        phi: fullFit.phi,
      },
      mae: accuracy.mae,
      rmse: accuracy.rmse,
      smape: accuracy.smape,
      mape: accuracy.mape,
      mapeValidDenominatorCount: accuracy.mapeValidDenominatorCount,
      mapeExcludedZeroCount: accuracy.mapeExcludedZeroCount,
      empiricalIntervalCoveragePct: accuracy.empiricalIntervalCoveragePct,
      holdoutCount: holdoutPairs.length,
      isPerfectFit,
    }),
  };
}
