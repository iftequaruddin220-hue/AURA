import { ColumnProfile, SemanticMetric, EvidenceBlock } from '../types';
import { formatNumber } from './metricEngine';
import { extractDatasetDateBounds, computeCalendarTimeIntelligence } from './calendarEngine';
import { parseInternationalNumber, detectColumnCurrencies } from './numberParser';
import { isCellMissing, computeSafeRatio, FORMULA_REGISTER } from './analyticalContract';
import { detectExplicitCurrency } from './dashboard/semanticProfile';

export interface DeterministicQueryResult {
  evidence: EvidenceBlock;
  interpretedIntent: string;
  matchedMetric: string;
  matchedDimension?: string;
  breakdown: { name: string; value: number; sharePct?: number }[];
}

/**
 * Executes a deterministic query against the dataset.
 * Guarantees that:
 * 1. Ratio metrics are computed as SUM(numerator) / SUM(denominator), never summing ratios directly.
 * 2. Temporal questions utilize true calendar-based time intelligence and nullable zero-baseline changes.
 * 3. Invalid/missing values are parsed via parseInternationalNumber and excluded from denominators rather than coerced to 0.
 * 4. Part-to-whole shares are omitted when measures are non-additive, negative, or zero-totaled.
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
        computedValue: null,
        formattedValue: '—',
        topSegment: 'N/A',
        confidenceLevel: 'INSUFFICIENT DATA',
        supportingData: [],
        methodology: 'Empty dataset provided.',
        analyticalStatus: 'INSUFFICIENT_DATA',
      },
      interpretedIntent: 'Query on empty dataset',
      matchedMetric: 'None',
      breakdown: [],
    };
  }

  // 1. Identify Metric Intent
  let targetMetric: SemanticMetric = metrics[0] || {
    id: 'sm-gross-revenue',
    name: 'Total Revenue',
    description: 'Revenue',
    formula: 'SUM',
    sourceTable: 'Fact_Transactions',
    sourceColumn: 'Sales',
    lineageId: 'lin-sales',
    tier: 'TIER_1_CORE',
    dimensions: [],
    owner: 'System',
    validationStatus: 'VALIDATED',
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
    const signedPct = trend.signedPercentageChange ?? trend.percentageChange;
    const isZeroBaseline = trend.comparisonStatus === 'UNDEFINED_ZERO_BASELINE';

    const breakdown = [
      { name: trend.currentPeriodLabel, value: trend.currentValue },
      { name: trend.comparisonPeriodLabel, value: trend.priorValue },
    ];

    const formattedGrowth =
      signedPct !== null && Number.isFinite(signedPct)
        ? `${signedPct > 0 ? '+' : ''}${signedPct}%`
        : isZeroBaseline
        ? 'Unavailable (zero baseline)'
        : 'Unavailable';

    const evidence: EvidenceBlock = {
      metricName: `${targetMetric.name} Growth (${trend.comparisonPeriodLabel} -> ${trend.currentPeriodLabel})`,
      computedValue: signedPct,
      formattedValue: formattedGrowth,
      comparisonValue: trend.priorValue,
      deltaPct: signedPct,
      topSegment: trend.currentPeriodLabel,
      periodLabel: `${trend.comparisonPeriodLabel} -> ${trend.currentPeriodLabel}`,
      unit: '%',
      formulaId: FORMULA_REGISTER.PCT_CHANGE.id,
      formulaVersion: FORMULA_REGISTER.PCT_CHANGE.version,
      analyticalStatus: trend.comparisonStatus,
      confidenceLevel: trend.hasSufficientData ? trend.confidence : 'INSUFFICIENT DATA',
      supportingData: breakdown,
      methodology: `Deterministic calendar time intelligence: ${trend.formulaLineage}. Measured over ${totalRecords.toLocaleString()} rows (${trend.populationAccounting?.validRows ?? totalRecords} valid).`,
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

  // 3. Compute Deterministic Aggregation with strict ratio handling & currency guard
  const groupMap = new Map<string, { num: number; den: number; validCount: number; rowCount: number }>();
  const isRatio = targetMetric.format === 'percentage' && targetMetric.sourceColumn.includes(',');

  let numCol = targetMetric.sourceColumn;
  let denCol = '';

  if (isRatio) {
    const parts = targetMetric.sourceColumn.split(',').map((s) => s.trim());
    numCol = parts[0];
    denCol = parts[1] || '';
  }

  if (numCol !== '*') {
    const numCurrencyAudit = detectColumnCurrencies(rows, numCol);
    if (numCurrencyAudit.hasMixedCurrencies) {
      return {
        evidence: {
          metricName: targetMetric.name,
          computedValue: null,
          formattedValue: 'Mixed Currencies (FX Required)',
          confidenceLevel: 'INSUFFICIENT DATA',
          supportingData: [],
          methodology: `Detected mixed currencies (${numCurrencyAudit.currencies.join(', ')}) in [${numCol}]. Aggregation blocked.`,
          analyticalStatus: 'MIXED_CURRENCY',
        },
        interpretedIntent: `Blocked mixed-currency aggregation for [${targetMetric.name}]`,
        matchedMetric: targetMetric.name,
        matchedDimension: targetDim,
        breakdown: [],
      };
    }
  }

  let missingOrInvalidRows = 0;
  for (const r of rows) {
    const rawDim = r[targetDim];
    const dimVal = isCellMissing(rawDim)
      ? 'Unassigned'
      : String(typeof rawDim === 'number' && Object.is(rawDim, -0) ? 0 : rawDim).trim();

    if (targetMetric.aggregation === 'count') {
      const cur = groupMap.get(dimVal) || { num: 0, den: 0, validCount: 0, rowCount: 0 };
      cur.num += 1;
      cur.validCount += 1;
      cur.rowCount += 1;
      groupMap.set(dimVal, cur);
      continue;
    }

    if (isRatio && denCol) {
      const nParsed = parseInternationalNumber(r[numCol]);
      const dParsed = parseInternationalNumber(r[denCol]);
      if (!nParsed.isValid || !dParsed.isValid) {
        missingOrInvalidRows++;
        continue;
      }
      const cur = groupMap.get(dimVal) || { num: 0, den: 0, validCount: 0, rowCount: 0 };
      cur.num += nParsed.value;
      cur.den += dParsed.value;
      cur.validCount += 1;
      cur.rowCount += 1;
      groupMap.set(dimVal, cur);
    } else {
      const parsed = parseInternationalNumber(r[numCol]);
      if (!parsed.isValid) {
        missingOrInvalidRows++;
        continue;
      }
      const cur = groupMap.get(dimVal) || { num: 0, den: 0, validCount: 0, rowCount: 0 };
      cur.num += parsed.value;
      cur.validCount += 1;
      cur.rowCount += 1;
      groupMap.set(dimVal, cur);
    }
  }

  let totalNum = 0;
  let totalDen = 0;
  let totalValid = 0;

  groupMap.forEach((v) => {
    totalNum += v.num;
    totalDen += v.den;
    totalValid += v.validCount;
  });

  if (totalValid === 0) {
    return {
      evidence: {
        metricName: targetMetric.name,
        computedValue: null,
        formattedValue: '—',
        topSegment: 'N/A',
        confidenceLevel: 'INSUFFICIENT DATA',
        supportingData: [],
        methodology: `All ${totalRecords} rows contained missing or non-numeric values for [${numCol}].`,
        analyticalStatus: 'INSUFFICIENT_DATA',
      },
      interpretedIntent: `Deterministic aggregation of [${targetMetric.name}] segmented across [${targetDim}]`,
      matchedMetric: targetMetric.name,
      matchedDimension: targetDim,
      breakdown: [],
    };
  }

  let overallComputedVal: number | null = null;
  if (isRatio) {
    overallComputedVal = computeSafeRatio(totalNum, totalDen).value;
  } else if (targetMetric.aggregation === 'avg' || targetMetric.aggregation === 'derived') {
    overallComputedVal = totalValid > 0 ? totalNum / totalValid : null;
  } else {
    overallComputedVal = totalNum;
  }

  const groupEntries: { name: string; value: number }[] = [];
  groupMap.forEach((val, name) => {
    let groupVal: number | null = null;
    if (isRatio) {
      groupVal = computeSafeRatio(val.num, val.den).value;
    } else if (targetMetric.aggregation === 'avg' || targetMetric.aggregation === 'derived') {
      groupVal = val.validCount > 0 ? val.num / val.validCount : null;
    } else {
      groupVal = val.num;
    }
    if (groupVal !== null && Number.isFinite(groupVal)) {
      groupEntries.push({ name, value: groupVal });
    }
  });

  groupEntries.sort((a, b) => b.value - a.value);

  // Only emit part-to-whole shares for non-negative additive measures (SUM / COUNT)
  const isAdditive = !isRatio && (targetMetric.aggregation === 'sum' || targetMetric.aggregation === 'count');
  const hasNegative = groupEntries.some((g) => g.value < 0);
  const canComputeShare = isAdditive && !hasNegative && overallComputedVal !== null && overallComputedVal > 0;

  const breakdown: { name: string; value: number; sharePct?: number }[] = groupEntries.map((g) => ({
    name: g.name,
    value: Number(g.value.toFixed(2)),
    ...(canComputeShare ? { sharePct: Number(((g.value / overallComputedVal!) * 100).toFixed(1)) } : {}),
  }));

  const topSegment = breakdown[0]?.name || 'N/A';
  const topShare = breakdown[0]?.sharePct;

  const isCurrency = targetMetric.format === 'currency';
  const isPercent = targetMetric.format === 'percentage';
  const currencySym =
    numCol !== '*'
      ? detectColumnCurrencies(rows, numCol).currencies[0] ||
        detectExplicitCurrency(numCol, rows.slice(0, 20).map((r) => r[numCol])).currencySymbol ||
        ''
      : '';
  const percentScale = targetMetric.percentScale || 'ratio';

  const formattedVal =
    overallComputedVal !== null
      ? formatNumber(
          overallComputedVal,
          Boolean(isCurrency && currencySym),
          isPercent,
          isPercent ? '%' : '',
          percentScale,
          currencySym
        )
      : '—';

  const evidence: EvidenceBlock = {
    metricName: targetMetric.name,
    computedValue: overallComputedVal !== null ? Number(overallComputedVal.toFixed(4)) : null,
    formattedValue: formattedVal,
    topSegment,
    topSegmentSharePct: topShare,
    unit: isPercent ? '%' : currencySym || undefined,
    formulaId: targetMetric.formulaId || (isRatio ? FORMULA_REGISTER.RATIO.id : FORMULA_REGISTER.SUM.id),
    formulaVersion: targetMetric.formulaVersion || '2.0.0',
    analyticalStatus: overallComputedVal !== null ? 'AVAILABLE' : 'UNDEFINED_ZERO_BASELINE',
    confidenceLevel: totalValid > 50 ? 'HIGH' : totalValid > 10 ? 'MEDIUM' : 'LOW',
    supportingData: breakdown.slice(0, 5),
    methodology: isRatio
      ? `Deterministic aggregation: SUM(${numCol}) / SUM(${denCol}) grouped across [${targetDim}] over ${totalValid.toLocaleString()} valid pairs (${missingOrInvalidRows} excluded).`
      : `Deterministic analytical reduction over ${totalValid.toLocaleString()} valid rows (${missingOrInvalidRows} excluded) grouped by [${targetDim}].`,
  };

  return {
    evidence,
    interpretedIntent: `Deterministic aggregation of [${targetMetric.name}] segmented across [${targetDim}]`,
    matchedMetric: targetMetric.name,
    matchedDimension: targetDim,
    breakdown: breakdown.slice(0, 8),
  };
}
