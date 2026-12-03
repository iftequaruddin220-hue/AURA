import { RawRow, ForecastDataPoint, ForecastModelMetadata } from '../types';
import { parseDateDeterministic } from './calendarEngine';

export interface ForecastOptions {
  metricCol: string;
  timeCol?: string;
  horizonPeriods?: number; // e.g. 6 periods
  confidenceLevel?: 80 | 90 | 95;
  granularity?: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';
}

export function generateTimeSeriesForecast(
  rows: RawRow[],
  options: ForecastOptions
): { points: ForecastDataPoint[]; metadata: ForecastModelMetadata } {
  const { metricCol, timeCol, confidenceLevel = 95, granularity = 'Monthly' } = options;
  const horizonPeriods = Number.isFinite(options.horizonPeriods)
    ? Math.min(120, Math.max(1, Math.floor(options.horizonPeriods!)))
    : 6;

  const metadata = (
    trainingPeriodStart: string,
    trainingPeriodEnd: string,
    mape: number | null,
    limitations: string[]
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
    mape,
    assumptions: [
      'Historical underlying trajectory remains representative over the selected horizon.',
      'Missing numeric values are treated as zero; confirm this matches the source-data rules.',
      'Exogenous market shocks and seasonal effects are not modeled.',
    ],
    limitations,
  });

  if (!rows || rows.length === 0) {
    return {
      points: [],
      metadata: metadata('N/A', 'N/A', null, ['Forecast cannot be computed without input rows.']),
    };
  }

  // Group only rows with valid dates. Never invent historical dates or split
  // records by row position to make an under-specified series look forecastable.
  const bucketMap = new Map<string, { timestamp: number; sum: number; count: number }>();

  for (const r of rows) {
    const rawDate = timeCol ? r[timeCol] : r['Date'] || r['Order_Date'] || r['Transaction_Date'];
    const parsed = parseDateDeterministic(rawDate);
    if (!parsed) continue;
    const numericValue = Number(r[metricCol]);
    const val = Number.isFinite(numericValue) ? numericValue : 0;

    const year = parsed.getUTCFullYear();
    const month = parsed.getUTCMonth();
    let bucketKey: string;
    let bucketTime: number;

    if (granularity === 'Daily') {
      bucketKey = parsed.toISOString().slice(0, 10);
      bucketTime = Date.UTC(year, month, parsed.getUTCDate());
    } else if (granularity === 'Weekly') {
      const monday = new Date(Date.UTC(year, month, parsed.getUTCDate()));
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

  // Sort historical periods chronologically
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
      ? `No valid dates were found in ${timeCol || 'the detected date fields'}.`
      : `Only ${historicalBuckets.length} distinct ${granularity.toLowerCase()} period(s) were found; at least 3 are required.`;
    return {
      points: historicalPoints,
      metadata: metadata(
        historicalBuckets[0]?.key || 'N/A',
        historicalBuckets[historicalBuckets.length - 1]?.key || 'N/A',
        null,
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
        metadata: metadata(
          historicalBuckets[0].key,
          historicalBuckets[historicalBuckets.length - 1].key,
          null,
          ['The observed time series contains missing periods. Missing periods are not assumed to be zero, so no forecast was generated.']
        ),
      };
    }
  }

  const n = historicalBuckets.length;
  const series = historicalBuckets.map((b) => b.sum);

  // 2. Holt's Linear Trend / Exponential Smoothing Parameters
  const alpha = 0.35; // level smoothing
  const beta = 0.15;  // trend smoothing

  let level = series[0];
  let trend = series.length > 1 ? series[1] - series[0] : 0;
  const fitted: number[] = [level];
  const residuals: number[] = [0];

  for (let t = 1; t < n; t++) {
    const prevLevel = level;
    const actual = series[t];
    const predicted = prevLevel + trend;
    fitted.push(predicted);
    residuals.push(actual - predicted);
    level = alpha * actual + (1 - alpha) * predicted;
    trend = beta * (level - prevLevel) + (1 - beta) * trend;
  }

  // Compute Mean Absolute Percentage Error (MAPE) and Residual Variance
  let absPctErrorSum = 0;
  let residualSumSq = 0;
  let validCount = 0;

  for (let t = 1; t < n; t++) {
    const actual = series[t];
    const fit = fitted[t];
    if (Math.abs(actual) > 0.0001) {
      absPctErrorSum += Math.abs((actual - fit) / actual);
      validCount++;
    }
    residualSumSq += Math.pow(residuals[t], 2);
  }

  const mape = validCount > 0 ? (absPctErrorSum / validCount) * 100 : null;
  const residualError = Math.sqrt(residualSumSq / Math.max(1, n - 2));
  const standardError = residualError || Math.abs(series[n - 1] * 0.08);

  // Critical z-score for confidence level
  const zScore = confidenceLevel === 95 ? 1.96 : confidenceLevel === 90 ? 1.645 : 1.282;

  // 3. Assemble Output Points: Historical + Forecast
  const resultPoints: ForecastDataPoint[] = [...historicalPoints];

  // Generate Future Forecast Points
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

    // Projected point: level + h * trend (with slight damping factor 0.96)
    const damping = Math.pow(0.96, h);
    const forecastVal = level + trend * h * damping;

    // Confidence interval expands with square root of forecast horizon
    const horizonError = standardError * Math.sqrt(h);
    const margin = zScore * horizonError;
    const lowerBound = forecastVal - margin;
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

  return {
    points: resultPoints,
    metadata: metadata(
      historicalBuckets[0]?.key || 'N/A',
      lastBucket.key,
      mape === null ? null : Number(mape.toFixed(2)),
      [
        `Uncertainty bounds expand by the square root of the forecast horizon; they are model estimates, not guarantees.`,
        ...(mape === null ? ['MAPE is unavailable because the observed values do not support percentage error calculation.'] : []),
      ]
    ),
  };
}
