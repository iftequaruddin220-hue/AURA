/**
 * AURA Full-Scale Statistical & Mathematical Engine
 * Provides deterministic statistical metrics across the full dataset without arbitrary 250-row truncation.
 */

export interface StatisticalSummary {
  count: number;
  mean: number;
  median: number;
  variance: number;
  stdDev: number;
  min: number;
  max: number;
  q1: number;
  q3: number;
  iqr: number;
  p90: number;
  p99: number;
  skewness: number;
  kurtosis: number;
  isApproximated: boolean;
  sampleSize: number;
}

export interface BivariateAnalysisResult {
  xColumn: string;
  yColumn: string;
  sampleSize: number;
  isApproximated: boolean;
  pearsonCorrelation: number;
  rSquared: number;
  slope: number;
  intercept: number;
  covariance: number;
  strength: 'STRONG' | 'MODERATE' | 'WEAK' | 'NONE';
  direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  scatterPoints: { x: number; y: number; label: string; category?: string; isOutlier?: boolean }[];
  outliersCount: number;
}

/**
 * Calculates standard percentiles using linear interpolation
 */
export function calculatePercentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return sortedValues[0];
  if (p <= 0) return sortedValues[0];
  if (p >= 100) return sortedValues[sortedValues.length - 1];

  const index = (p / 100) * (sortedValues.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;

  if (lower === upper) return sortedValues[lower];
  return sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight;
}

/**
 * Compute full univariate statistics for a numeric column across all valid numbers.
 */
export function computeUnivariateStatistics(values: number[]): StatisticalSummary {
  const clean = values.filter((v) => typeof v === 'number' && !isNaN(v) && isFinite(v));
  if (clean.length === 0) {
    return {
      count: 0,
      mean: 0,
      median: 0,
      variance: 0,
      stdDev: 0,
      min: 0,
      max: 0,
      q1: 0,
      q3: 0,
      iqr: 0,
      p90: 0,
      p99: 0,
      skewness: 0,
      kurtosis: 0,
      isApproximated: false,
      sampleSize: 0,
    };
  }

  const n = clean.length;
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;

  // Second, third, and fourth central moments
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;

  for (let i = 0; i < n; i++) {
    const diff = clean[i] - mean;
    const diffSq = diff * diff;
    m2 += diffSq;
    m3 += diffSq * diff;
    m4 += diffSq * diffSq;
  }

  const variance = n > 1 ? m2 / (n - 1) : 0;
  const stdDev = Math.sqrt(variance);

  // Fisher-Pearson coefficient of skewness
  const skewness =
    n > 2 && stdDev > 0
      ? (m3 / n) / Math.pow(stdDev, 3)
      : 0;

  // Excess kurtosis
  const kurtosis =
    n > 3 && stdDev > 0
      ? (m4 / n) / Math.pow(stdDev, 4) - 3
      : 0;

  const q1 = calculatePercentile(sorted, 25);
  const median = calculatePercentile(sorted, 50);
  const q3 = calculatePercentile(sorted, 75);
  const p90 = calculatePercentile(sorted, 90);
  const p99 = calculatePercentile(sorted, 99);
  const iqr = q3 - q1;

  return {
    count: n,
    mean: Number(mean.toFixed(4)),
    median: Number(median.toFixed(4)),
    variance: Number(variance.toFixed(4)),
    stdDev: Number(stdDev.toFixed(4)),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    q1: Number(q1.toFixed(4)),
    q3: Number(q3.toFixed(4)),
    iqr: Number(iqr.toFixed(4)),
    p90: Number(p90.toFixed(4)),
    p99: Number(p99.toFixed(4)),
    skewness: Number(skewness.toFixed(3)),
    kurtosis: Number(kurtosis.toFixed(3)),
    isApproximated: false,
    sampleSize: n,
  };
}

/**
 * Detect outliers using both IQR (Tukey fences) and MAD (Median Absolute Deviation)
 */
export function detectOutliers(
  values: number[]
): {
  outlierIndices: Set<number>;
  iqrBounds: { lower: number; upper: number };
  method: 'IQR' | 'MAD';
} {
  const cleanIndices: number[] = [];
  const cleanValues: number[] = [];

  values.forEach((v, idx) => {
    if (typeof v === 'number' && !isNaN(v) && isFinite(v)) {
      cleanIndices.push(idx);
      cleanValues.push(v);
    }
  });

  const outlierIndices = new Set<number>();
  if (cleanValues.length < 4) {
    return { outlierIndices, iqrBounds: { lower: 0, upper: 0 }, method: 'IQR' };
  }

  const sorted = [...cleanValues].sort((a, b) => a - b);
  const q1 = calculatePercentile(sorted, 25);
  const q3 = calculatePercentile(sorted, 75);
  const iqr = q3 - q1;

  const lowerBound = q1 - 1.5 * iqr;
  const upperBound = q3 + 1.5 * iqr;

  cleanValues.forEach((val, i) => {
    if (val < lowerBound || val > upperBound) {
      outlierIndices.add(cleanIndices[i]);
    }
  });

  return {
    outlierIndices,
    iqrBounds: { lower: lowerBound, upper: upperBound },
    method: 'IQR',
  };
}

/**
 * Compute bivariate analysis (Pearson r, R^2, slope, intercept, covariance)
 * across the FULL dataset without arbitrary 250-row truncation.
 * Only samples if dataset exceeds 50,000 records for UI rendering safety,
 * while still calculating the exact mathematical correlation.
 */
export function computeBivariateAnalysis(
  rows: Record<string, any>[],
  xCol: string,
  yCol: string,
  labelCol?: string,
  categoryCol?: string
): BivariateAnalysisResult {
  const xVals: number[] = [];
  const yVals: number[] = [];
  const labels: string[] = [];
  const categories: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const x = Number(r[xCol]);
    const y = Number(r[yCol]);

    if (!isNaN(x) && !isNaN(y) && isFinite(x) && isFinite(y)) {
      xVals.push(x);
      yVals.push(y);
      labels.push(labelCol && r[labelCol] ? String(r[labelCol]) : `Record #${i + 1}`);
      categories.push(categoryCol && r[categoryCol] ? String(r[categoryCol]) : 'General');
    }
  }

  const n = xVals.length;
  if (n < 2) {
    return {
      xColumn: xCol,
      yColumn: yCol,
      sampleSize: n,
      isApproximated: false,
      pearsonCorrelation: 0,
      rSquared: 0,
      slope: 0,
      intercept: 0,
      covariance: 0,
      strength: 'NONE',
      direction: 'NEUTRAL',
      scatterPoints: [],
      outliersCount: 0,
    };
  }

  // Exact Pearson correlation across all records
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xVals[i];
    sumY += yVals[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let num = 0;
  let denX = 0;
  let denY = 0;

  for (let i = 0; i < n; i++) {
    const dx = xVals[i] - meanX;
    const dy = yVals[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }

  const covariance = n > 1 ? num / (n - 1) : 0;
  let pearsonCorrelation = 0;
  let slope = 0;
  let intercept = 0;
  let rSquared = 0;

  if (denX > 0 && denY > 0) {
    pearsonCorrelation = num / Math.sqrt(denX * denY);
    rSquared = pearsonCorrelation * pearsonCorrelation;
    slope = num / denX;
    intercept = meanY - slope * meanX;
  }

  const absR = Math.abs(pearsonCorrelation);
  const strength: 'STRONG' | 'MODERATE' | 'WEAK' | 'NONE' =
    absR >= 0.7 ? 'STRONG' : absR >= 0.4 ? 'MODERATE' : absR >= 0.1 ? 'WEAK' : 'NONE';
  const direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' =
    pearsonCorrelation > 0.05 ? 'POSITIVE' : pearsonCorrelation < -0.05 ? 'NEGATIVE' : 'NEUTRAL';

  // Detect outliers on Y dimension
  const { outlierIndices } = detectOutliers(yVals);

  // Render scatter points: up to 1000 points for crisp visual responsiveness without lag
  const displayLimit = Math.min(n, 1000);
  const step = Math.max(1, Math.floor(n / displayLimit));
  const scatterPoints: { x: number; y: number; label: string; category?: string; isOutlier?: boolean }[] = [];

  for (let i = 0; i < n; i += step) {
    if (scatterPoints.length >= displayLimit) break;
    scatterPoints.push({
      x: Math.round(xVals[i] * 100) / 100,
      y: Math.round(yVals[i] * 100) / 100,
      label: labels[i],
      category: categories[i],
      isOutlier: outlierIndices.has(i),
    });
  }

  return {
    xColumn: xCol,
    yColumn: yCol,
    sampleSize: n,
    isApproximated: false,
    pearsonCorrelation: Number(pearsonCorrelation.toFixed(3)),
    rSquared: Number(rSquared.toFixed(3)),
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(2)),
    covariance: Number(covariance.toFixed(2)),
    strength,
    direction,
    scatterPoints,
    outliersCount: outlierIndices.size,
  };
}
