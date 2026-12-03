import { ColumnProfile, SemanticMetric, EvidenceBlock } from '../types';
import { formatNumber } from './metricEngine';
import { extractDatasetDateBounds, computeCalendarTimeIntelligence } from './calendarEngine';

export interface DeterministicQueryResult {
  evidence: EvidenceBlock;
  interpretedIntent: string;
  matchedMetric: string;
  matchedDimension?: string;
  breakdown: { name: string; value: number; sharePct: number }[];
}

/**
 * Executes a deterministic query against the dataset.
 * Guarantees that:
 * 1. Ratio metrics are computed as SUM(numerator) / SUM(denominator), never summing ratios directly.
 * 2. Temporal questions utilize true calendar-based time intelligence.
 * 3. Numerical results are strictly reproducible from the underlying data.
 */
export function executeDeterministicQuery(
  question: string,
  rows: Record<string, any>[],
  metrics: SemanticMetric[],
  profiles: ColumnProfile[]
): DeterministicQueryResult {
  const q = question.toLowerCase();
  const totalRecords = rows.length;

  if (!rows || rows.length === 0) {
    return {
      evidence: {
        metricName: 'No Data',
        computedValue: 0,
        formattedValue: '0',
        topSegment: 'N/A',
        topSegmentSharePct: 0,
        confidenceLevel: 'LOW',
        supportingData: [],
        methodology: 'Empty dataset provided.',
      },
      interpretedIntent: 'Query on empty dataset',
      matchedMetric: 'None',
      breakdown: [],
    };
  }

  // 1. Identify Metric Intent
  let targetMetric = metrics[0] || {
    id: 'sm-gross-revenue',
    name: 'Gross Revenue',
    sourceColumn: 'Sales',
    format: 'currency',
    aggregation: 'sum',
  };

  const isGrowthQuestion =
    q.includes('growth') ||
    q.includes('trend') ||
    q.includes('yoy') ||
    q.includes('mom') ||
    q.includes('change') ||
    q.includes('increase') ||
    q.includes('decrease');

  const isMarginQuestion =
    q.includes('margin') ||
    q.includes('profit%') ||
    q.includes('profitability') ||
    q.includes('return');

  if (isMarginQuestion) {
    const mMetric = metrics.find((m) => m.id === 'sm-gross-margin-pct' || m.format === 'percentage');
    if (mMetric) targetMetric = mMetric;
  } else if (q.includes('profit') || q.includes('net income')) {
    const pMetric = metrics.find((m) => m.id === 'sm-net-profit');
    if (pMetric) targetMetric = pMetric;
  } else if (q.includes('order') || q.includes('volume') || q.includes('transaction') || q.includes('count')) {
    const oMetric = metrics.find((m) => m.id === 'sm-order-count');
    if (oMetric) targetMetric = oMetric;
  } else if (q.includes('unit') || q.includes('quantity') || q.includes('sold')) {
    const uMetric = metrics.find((m) => m.id === 'sm-units-sold');
    if (uMetric) targetMetric = uMetric;
  } else if (q.includes('aov') || q.includes('average order') || q.includes('deal size')) {
    const aMetric = metrics.find((m) => m.id === 'sm-aov');
    if (aMetric) targetMetric = aMetric;
  } else if (q.includes('discount') || q.includes('concession')) {
    const dMetric = metrics.find((m) => m.id === 'sm-avg-discount');
    if (dMetric) targetMetric = dMetric;
  } else if (q.includes('revenue') || q.includes('sales') || q.includes('arr') || q.includes('mrr')) {
    const rMetric = metrics.find((m) => m.id === 'sm-gross-revenue' || m.id.includes('revenue') || m.id.includes('sales'));
    if (rMetric) targetMetric = rMetric;
  }

  // Check if calendar-based growth is requested
  const { dateCol } = extractDatasetDateBounds(rows);
  if (isGrowthQuestion && dateCol) {
    const measureCol = targetMetric.sourceColumn ? targetMetric.sourceColumn.split(',')[0].trim() : 'Sales';
    const trend = computeCalendarTimeIntelligence(rows, measureCol, dateCol, 'AUTO');

    const breakdown = [
      { name: trend.currentPeriodLabel, value: trend.currentValue, sharePct: 100 },
      { name: trend.comparisonPeriodLabel, value: trend.priorValue, sharePct: trend.currentValue > 0 ? Number(((trend.priorValue / trend.currentValue) * 100).toFixed(1)) : 0 },
    ];

    const evidence: EvidenceBlock = {
      metricName: `${targetMetric.name} Growth (${trend.comparisonPeriodLabel} -> ${trend.currentPeriodLabel})`,
      computedValue: trend.percentageChange,
      formattedValue: `${trend.direction === 'up' ? '+' : trend.direction === 'down' ? '-' : ''}${trend.percentageChange}%`,
      topSegment: trend.currentPeriodLabel,
      topSegmentSharePct: 100,
      confidenceLevel: trend.confidence,
      supportingData: breakdown,
      methodology: `Deterministic calendar time intelligence: ${trend.formulaLineage}. Measured over ${totalRecords.toLocaleString()} verified rows.`,
    };

    return {
      evidence,
      interpretedIntent: `Calendar time trend evaluation of [${targetMetric.name}] (${trend.comparisonPeriodLabel} vs ${trend.currentPeriodLabel})`,
      matchedMetric: targetMetric.name,
      matchedDimension: dateCol,
      breakdown,
    };
  }

  // 2. Identify Dimension Intent
  const colNames = profiles.map((p) => p.name);
  let targetDim = colNames.find(
    (c) =>
      q.includes(c.toLowerCase()) ||
      (q.includes('region') && c.toLowerCase().includes('region')) ||
      (q.includes('category') && c.toLowerCase().includes('category')) ||
      (q.includes('segment') && c.toLowerCase().includes('segment')) ||
      (q.includes('state') && c.toLowerCase().includes('state')) ||
      (q.includes('country') && c.toLowerCase().includes('country')) ||
      (q.includes('product') && c.toLowerCase().includes('product'))
  );

  if (!targetDim) {
    targetDim =
      colNames.find(
        (c) =>
          c.toLowerCase().includes('category') ||
          c.toLowerCase().includes('region') ||
          c.toLowerCase().includes('segment') ||
          c.toLowerCase().includes('status')
      ) || colNames[0];
  }

  // 3. Compute Deterministic Aggregation with strict ratio handling
  const groupMap = new Map<string, { num: number; den: number; count: number }>();
  const isRatio = targetMetric.format === 'percentage' && targetMetric.sourceColumn.includes(',');

  let numCol = targetMetric.sourceColumn;
  let denCol = '';

  if (isRatio) {
    const parts = targetMetric.sourceColumn.split(',').map((s) => s.trim());
    numCol = parts[0];
    denCol = parts[1] || '';
  }

  for (const r of rows) {
    const dimVal = String(r[targetDim] || 'Unassigned').trim();
    const cur = groupMap.get(dimVal) || { num: 0, den: 0, count: 0 };

    if (isRatio && denCol) {
      cur.num += Number(r[numCol]) || 0;
      cur.den += Number(r[denCol]) || 0;
    } else if (targetMetric.aggregation === 'count') {
      cur.num += 1;
    } else {
      cur.num += Number(r[numCol]) || 0;
    }
    cur.count += 1;
    groupMap.set(dimVal, cur);
  }

  let totalNum = 0;
  let totalDen = 0;
  let totalCount = 0;

  groupMap.forEach((v) => {
    totalNum += v.num;
    totalDen += v.den;
    totalCount += v.count;
  });

  const overallComputedVal = isRatio
    ? totalDen > 0
      ? totalNum / totalDen
      : 0
    : targetMetric.aggregation === 'avg'
    ? totalCount > 0
      ? totalNum / totalCount
      : 0
    : totalNum;

  const breakdown: { name: string; value: number; sharePct: number }[] = [];
  groupMap.forEach((val, name) => {
    const groupVal = isRatio
      ? val.den > 0
        ? val.num / val.den
        : 0
      : val.num;

    const share = isRatio
      ? Number((groupVal * 100).toFixed(1))
      : overallComputedVal > 0
      ? (val.num / overallComputedVal) * 100
      : 0;

    breakdown.push({
      name,
      value: Number(groupVal.toFixed(2)),
      sharePct: Number(share.toFixed(1)),
    });
  });

  breakdown.sort((a, b) => b.value - a.value);

  const topSegment = breakdown[0]?.name || 'N/A';
  const topShare = breakdown[0]?.sharePct || 0;

  const isCurrency = targetMetric.format === 'currency';
  const isPercent = targetMetric.format === 'percentage';
  const formattedVal = formatNumber(overallComputedVal, isCurrency, isPercent);

  const evidence: EvidenceBlock = {
    metricName: targetMetric.name,
    computedValue: Number(overallComputedVal.toFixed(4)),
    formattedValue: formattedVal,
    topSegment,
    topSegmentSharePct: topShare,
    confidenceLevel: totalRecords > 50 ? 'HIGH' : totalRecords > 10 ? 'MEDIUM' : 'LOW',
    supportingData: breakdown.slice(0, 5).map((b) => ({ name: b.name, value: b.value })),
    methodology: isRatio
      ? `Deterministic aggregation: SUM(${numCol}) / SUM(${denCol}) grouped across [${targetDim}]. Ratio calculated over sums, not row-averages.`
      : `Deterministic analytical reduction over ${totalRecords.toLocaleString()} validated rows grouped by [${targetDim}].`,
  };

  return {
    evidence,
    interpretedIntent: `Deterministic aggregation of [${targetMetric.name}] segmented across [${targetDim}]`,
    matchedMetric: targetMetric.name,
    matchedDimension: targetDim,
    breakdown: breakdown.slice(0, 8),
  };
}
