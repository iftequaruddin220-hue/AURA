/**
 * AURA Full-Scale Statistical & Mathematical Engine
 * Provides deterministic sample/population statistics, IQR and MAD outlier detection,
 * and pairwise-complete bivariate correlation without missing-to-zero distortion.
 */

import { parseInternationalNumber } from './numberParser';
import { FORMULA_REGISTER, type AnalyticalStatus } from './analyticalContract';

export type VarianceEstimator = 'SAMPLE_N_MINUS_1' | 'POPULATION_N';

export interface StatisticalSummary {
  count: number;
  mean: number | null;
  median: number | null;
  variance: number | null;
  stdDev: number | null;
  populationVariance: number | null;
  populationStdDev: number | null;
  min: number | null;
  max: number | null;
  q1: number | null;
  q3: number | null;
  iqr: number | null;
  p90: number | null;
  p99: number | null;
  skewness: number | null;
  kurtosis: number | null;
  isApproximated: boolean;
  sampleSize: number;
  estimator: VarianceEstimator;
  percentileMethod: 'LINEAR_INTERPOLATION';
  status: AnalyticalStatus;
  formulaIds: string[];
  limitations: string[];
}

export interface BivariateAnalysisResult {
  xColumn: string;
  yColumn: string;
  sampleSize: number;
  excludedPairs: number;
  isApproximated: boolean;
  scatterDisplaySampled: boolean;
  pearsonCorrelation: number | null;
  rSquared: number | null;
  slope: number | null;
  intercept: number | null;
  covariance: number | null;
  status: AnalyticalStatus;
  formulaId: string;
  formulaVersion: string;
  isCausal: false;
  nonCausalNote: string;
  limitations: string[];
  strength: 'STRONG' | 'MODERATE' | 'WEAK' | 'NONE';
  direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  scatterPoints: { x: number; y: number; label: string; category?: string; isOutlier?: boolean }[];
  outliersCount: number;
}

export interface OutlierDetectionOptions {
  method?: 'IQR' | 'MAD';
  iqrMultiplier?: number;
  madThreshold?: number;
}

export interface OutlierDetectionResult {
  outlierIndices: Set<number>;
  iqrBounds: { lower: number | null; upper: number | null };
  madStats?: { median: number; mad: number; threshold: number };
  method: 'IQR' | 'MAD';
  status: AnalyticalStatus;
  formulaId: string;
  disclaimer: string;
}

function normalizeZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

/**
 * Calculates standard percentiles using linear interpolation.
 */
export function calculatePercentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  if (sortedValues.length === 1) return normalizeZero(sortedValues[0]);
  if (p <= 0) return normalizeZero(sortedValues[0]);
  if (p >= 100) return normalizeZero(sortedValues[sortedValues.length - 1]);

  const index = (p / 100) * (sortedValues.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const weight = index - lower;

  if (lower === upper) return normalizeZero(sortedValues[lower]);
  return normalizeZero(sortedValues[lower] * (1 - weight) + sortedValues[upper] * weight);
}

/**
 * Compute full univariate statistics across all valid finite numbers.
 * Returns null metrics with INSUFFICIENT_DATA for empty input rather than zeros.
 */
export function computeUnivariateStatistics(
  values: number[],
  options?: { estimator?: VarianceEstimator }
): StatisticalSummary {
  const estimator: VarianceEstimator = options?.estimator || 'SAMPLE_N_MINUS_1';
  const clean = values
    .filter((v) => typeof v === 'number' && Number.isFinite(v))
    .map((v) => normalizeZero(v));

  if (clean.length === 0) {
    return {
      count: 0,
      mean: null,
      median: null,
      variance: null,
      stdDev: null,
      populationVariance: null,
      populationStdDev: null,
      min: null,
      max: null,
      q1: null,
      q3: null,
      iqr: null,
      p90: null,
      p99: null,
      skewness: null,
      kurtosis: null,
      isApproximated: false,
      sampleSize: 0,
      estimator,
      percentileMethod: 'LINEAR_INTERPOLATION',
      status: 'INSUFFICIENT_DATA',
      formulaIds: [
        estimator === 'SAMPLE_N_MINUS_1'
          ? FORMULA_REGISTER.VARIANCE_SAMPLE.id
          : FORMULA_REGISTER.VARIANCE_POPULATION.id,
      ],
      limitations: ['No valid finite numeric observations available; summary values are null.'],
    };
  }

  const n = clean.length;
  const sorted = [...clean].sort((a, b) => a - b);
  const sum = clean.reduce((acc, v) => acc + v, 0);
  const mean = normalizeZero(sum / n);

  let m2 = 0;
  for (let i = 0; i < n; i++) {
    const diff = clean[i] - mean;
    m2 += diff * diff;
  }

  const populationVariance = normalizeZero(m2 / n);
  const populationStdDev = normalizeZero(Math.sqrt(populationVariance));
  const sampleVariance = n > 1 ? normalizeZero(m2 / (n - 1)) : null;
  const sampleStdDev = sampleVariance !== null ? normalizeZero(Math.sqrt(sampleVariance)) : null;

  const variance = estimator === 'POPULATION_N' ? populationVariance : sampleVariance;
  const stdDev = estimator === 'POPULATION_N' ? populationStdDev : sampleStdDev;

  const limitations: string[] = [];
  if (estimator === 'SAMPLE_N_MINUS_1' && n < 2) {
    limitations.push('Sample variance and standard deviation require at least 2 observations (n >= 2).');
  }

  // Adjusted Fisher-Pearson sample skewness (G1) using sample standard deviation s
  let skewness: number | null = null;
  if (n >= 3 && sampleStdDev !== null && sampleStdDev > 0) {
    let sumStdCubed = 0;
    for (let i = 0; i < n; i++) {
      sumStdCubed += Math.pow((clean[i] - mean) / sampleStdDev, 3);
    }
    const g1 = (n / ((n - 1) * (n - 2))) * sumStdCubed;
    skewness = normalizeZero(Number(g1.toFixed(4)));
  } else if (n < 3) {
    limitations.push('Adjusted Fisher-Pearson sample skewness (G1) requires at least 3 observations (n >= 3).');
  } else {
    limitations.push('Skewness is undefined for a constant series (sample standard deviation = 0).');
  }

  // Sample excess kurtosis (G2) using sample standard deviation s
  let kurtosis: number | null = null;
  if (n >= 4 && sampleStdDev !== null && sampleStdDev > 0) {
    let sumStdQuad = 0;
    for (let i = 0; i < n; i++) {
      sumStdQuad += Math.pow((clean[i] - mean) / sampleStdDev, 4);
    }
    const term1 = ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * sumStdQuad;
    const term2 = (3 * (n - 1) * (n - 1)) / ((n - 2) * (n - 3));
    kurtosis = normalizeZero(Number((term1 - term2).toFixed(4)));
  } else if (n < 4) {
    limitations.push('Sample excess kurtosis (G2) requires at least 4 observations (n >= 4).');
  } else {
    limitations.push('Excess kurtosis is undefined for a constant series (sample standard deviation = 0).');
  }

  const q1 = calculatePercentile(sorted, 25);
  const median = calculatePercentile(sorted, 50);
  const q3 = calculatePercentile(sorted, 75);
  const p90 = calculatePercentile(sorted, 90);
  const p99 = calculatePercentile(sorted, 99);
  const iqr = normalizeZero(q3 - q1);

  return {
    count: n,
    mean: normalizeZero(Number(mean.toFixed(4))),
    median: normalizeZero(Number(median.toFixed(4))),
    variance: variance === null ? null : normalizeZero(Number(variance.toFixed(4))),
    stdDev: stdDev === null ? null : normalizeZero(Number(stdDev.toFixed(4))),
    populationVariance: normalizeZero(Number(populationVariance.toFixed(4))),
    populationStdDev: normalizeZero(Number(populationStdDev.toFixed(4))),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    q1: normalizeZero(Number(q1.toFixed(4))),
    q3: normalizeZero(Number(q3.toFixed(4))),
    iqr: normalizeZero(Number(iqr.toFixed(4))),
    p90: normalizeZero(Number(p90.toFixed(4))),
    p99: normalizeZero(Number(p99.toFixed(4))),
    skewness,
    kurtosis,
    isApproximated: false,
    sampleSize: n,
    estimator,
    percentileMethod: 'LINEAR_INTERPOLATION',
    status: 'AVAILABLE',
    formulaIds: [
      estimator === 'SAMPLE_N_MINUS_1'
        ? FORMULA_REGISTER.VARIANCE_SAMPLE.id
        : FORMULA_REGISTER.VARIANCE_POPULATION.id,
      FORMULA_REGISTER.SKEW_FISHER_PEARSON_G1.id,
      FORMULA_REGISTER.KURT_SAMPLE_EXCESS_G2.id,
    ],
    limitations,
  };
}

/**
 * Detect statistical outliers using explicit Tukey IQR fences or MAD modified Z-score.
 */
export function detectOutliers(
  values: number[],
  options?: OutlierDetectionOptions
): OutlierDetectionResult {
  const method: 'IQR' | 'MAD' = options?.method || 'IQR';
  const iqrMultiplier = options?.iqrMultiplier ?? 1.5;
  const madThreshold = options?.madThreshold ?? 3.5;
  const disclaimer =
    'Statistical outlier status reflects mathematical extremity, not confirmed business anomaly or root cause; requires domain review.';

  const cleanIndices: number[] = [];
  const cleanValues: number[] = [];

  values.forEach((v, idx) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      cleanIndices.push(idx);
      cleanValues.push(normalizeZero(v));
    }
  });

  const outlierIndices = new Set<number>();

  if (method === 'MAD') {
    if (cleanValues.length < 3) {
      return {
        outlierIndices,
        iqrBounds: { lower: null, upper: null },
        method: 'MAD',
        status: 'INSUFFICIENT_DATA',
        formulaId: FORMULA_REGISTER.OUTLIER_MAD.id,
        disclaimer,
      };
    }
    const sorted = [...cleanValues].sort((a, b) => a - b);
    const median = calculatePercentile(sorted, 50);
    const absDevs = cleanValues.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
    const mad = calculatePercentile(absDevs, 50);
    if (mad === 0) {
      return {
        outlierIndices,
        iqrBounds: { lower: null, upper: null },
        madStats: { median, mad: 0, threshold: madThreshold },
        method: 'MAD',
        status: 'UNDEFINED_ZERO_BASELINE',
        formulaId: FORMULA_REGISTER.OUTLIER_MAD.id,
        disclaimer,
      };
    }

    cleanValues.forEach((val, i) => {
      const modifiedZ = Math.abs((0.6745 * (val - median)) / mad);
      if (modifiedZ > madThreshold) {
        outlierIndices.add(cleanIndices[i]);
      }
    });

    return {
      outlierIndices,
      iqrBounds: { lower: null, upper: null },
      madStats: { median, mad, threshold: madThreshold },
      method: 'MAD',
      status: 'AVAILABLE',
      formulaId: FORMULA_REGISTER.OUTLIER_MAD.id,
      disclaimer,
    };
  }

  // IQR method
  if (cleanValues.length < 4) {
    return {
      outlierIndices,
      iqrBounds: { lower: null, upper: null },
      method: 'IQR',
      status: 'INSUFFICIENT_DATA',
      formulaId: FORMULA_REGISTER.OUTLIER_IQR.id,
      disclaimer,
    };
  }

  const sorted = [...cleanValues].sort((a, b) => a - b);
  const q1 = calculatePercentile(sorted, 25);
  const q3 = calculatePercentile(sorted, 75);
  const iqr = q3 - q1;

  const lowerBound = normalizeZero(q1 - iqrMultiplier * iqr);
  const upperBound = normalizeZero(q3 + iqrMultiplier * iqr);

  cleanValues.forEach((val, i) => {
    if (val < lowerBound || val > upperBound) {
      outlierIndices.add(cleanIndices[i]);
    }
  });

  return {
    outlierIndices,
    iqrBounds: { lower: lowerBound, upper: upperBound },
    method: 'IQR',
    status: 'AVAILABLE',
    formulaId: FORMULA_REGISTER.OUTLIER_IQR.id,
    disclaimer,
  };
}

/**
 * Compute bivariate analysis (Pearson r, R^2, slope, intercept, covariance)
 * using pairwise-complete finite observations via parseInternationalNumber.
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
    const parsedX = parseInternationalNumber(r[xCol]);
    const parsedY = parseInternationalNumber(r[yCol]);

    if (
      parsedX.isValid &&
      parsedY.isValid &&
      Number.isFinite(parsedX.value) &&
      Number.isFinite(parsedY.value)
    ) {
      xVals.push(normalizeZero(parsedX.value));
      yVals.push(normalizeZero(parsedY.value));
      labels.push(labelCol && r[labelCol] !== undefined && r[labelCol] !== null ? String(r[labelCol]) : `Record #${i + 1}`);
      categories.push(categoryCol && r[categoryCol] !== undefined && r[categoryCol] !== null ? String(r[categoryCol]) : 'General');
    }
  }

  const n = xVals.length;
  const excludedPairs = rows.length - n;
  const nonCausalNote =
    'Pearson correlation and OLS slope measure linear co-movement only; correlation does not establish causation.';

  if (n < 2) {
    return {
      xColumn: xCol,
      yColumn: yCol,
      sampleSize: n,
      excludedPairs,
      isApproximated: false,
      scatterDisplaySampled: false,
      pearsonCorrelation: null,
      rSquared: null,
      slope: null,
      intercept: null,
      covariance: null,
      status: 'INSUFFICIENT_DATA',
      formulaId: FORMULA_REGISTER.PEARSON_R.id,
      formulaVersion: FORMULA_REGISTER.PEARSON_R.version,
      isCausal: false,
      nonCausalNote,
      limitations: [
        `Only ${n} valid finite observation pair(s) found (${excludedPairs} excluded); at least 2 pairs are required.`,
      ],
      strength: 'NONE',
      direction: 'NEUTRAL',
      scatterPoints: [],
      outliersCount: 0,
    };
  }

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

  const covariance = normalizeZero(num / (n - 1));
  const { outlierIndices } = detectOutliers(yVals, { method: 'IQR' });

  const displayLimit = Math.min(n, 1000);
  const scatterDisplaySampled = n > displayLimit;
  const step = Math.max(1, Math.floor(n / displayLimit));
  const scatterPoints: { x: number; y: number; label: string; category?: string; isOutlier?: boolean }[] = [];

  for (let i = 0; i < n; i += step) {
    if (scatterPoints.length >= displayLimit) break;
    scatterPoints.push({
      x: normalizeZero(Math.round(xVals[i] * 100) / 100),
      y: normalizeZero(Math.round(yVals[i] * 100) / 100),
      label: labels[i],
      category: categories[i],
      isOutlier: outlierIndices.has(i),
    });
  }

  const limitations: string[] = [];
  if (excludedPairs > 0) {
    limitations.push(`${excludedPairs} row(s) with missing or invalid values were excluded pairwise.`);
  }
  if (scatterDisplaySampled) {
    limitations.push(
      `Scatter plot displays a ${scatterPoints.length}-point display sample; correlation and regression statistics were computed over all ${n} valid pairs.`
    );
  }

  if (denX === 0 || denY === 0) {
    limitations.push(
      denX === 0 && denY === 0
        ? 'Both variables have zero variance; Pearson correlation and linear regression slope are undefined.'
        : denX === 0
          ? `"${xCol}" has zero variance; Pearson correlation and linear regression slope are undefined.`
          : `"${yCol}" has zero variance; Pearson correlation is undefined.`
    );
    return {
      xColumn: xCol,
      yColumn: yCol,
      sampleSize: n,
      excludedPairs,
      isApproximated: false,
      scatterDisplaySampled,
      pearsonCorrelation: null,
      rSquared: null,
      slope: denX > 0 ? 0 : null,
      intercept: denX > 0 ? normalizeZero(Number(meanY.toFixed(4))) : null,
      covariance: normalizeZero(Number(covariance.toFixed(4))),
      status: 'UNDEFINED_ZERO_BASELINE',
      formulaId: FORMULA_REGISTER.PEARSON_R.id,
      formulaVersion: FORMULA_REGISTER.PEARSON_R.version,
      isCausal: false,
      nonCausalNote,
      limitations,
      strength: 'NONE',
      direction: 'NEUTRAL',
      scatterPoints,
      outliersCount: outlierIndices.size,
    };
  }

  const rawR = Math.max(-1, Math.min(1, num / Math.sqrt(denX * denY)));
  const rSquaredVal = rawR * rawR;
  const slopeVal = num / denX;
  const interceptVal = meanY - slopeVal * meanX;

  const absR = Math.abs(rawR);
  const strength: 'STRONG' | 'MODERATE' | 'WEAK' | 'NONE' =
    absR >= 0.7 ? 'STRONG' : absR >= 0.4 ? 'MODERATE' : absR >= 0.1 ? 'WEAK' : 'NONE';
  const direction: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL' =
    rawR > 0.05 ? 'POSITIVE' : rawR < -0.05 ? 'NEGATIVE' : 'NEUTRAL';

  return {
    xColumn: xCol,
    yColumn: yCol,
    sampleSize: n,
    excludedPairs,
    isApproximated: false,
    scatterDisplaySampled,
    pearsonCorrelation: normalizeZero(Number(rawR.toFixed(4))),
    rSquared: normalizeZero(Number(rSquaredVal.toFixed(4))),
    slope: normalizeZero(Number(slopeVal.toFixed(4))),
    intercept: normalizeZero(Number(interceptVal.toFixed(4))),
    covariance: normalizeZero(Number(covariance.toFixed(4))),
    status: 'AVAILABLE',
    formulaId: FORMULA_REGISTER.PEARSON_R.id,
    formulaVersion: FORMULA_REGISTER.PEARSON_R.version,
    isCausal: false,
    nonCausalNote,
    limitations,
    strength,
    direction,
    scatterPoints,
    outliersCount: outlierIndices.size,
  };
}
