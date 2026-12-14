import {
  RawRow,
  ColumnProfile,
  AnomalyRecord,
  AlertRule,
  SemanticMetric,
} from '../types';
import { formatSmartNumber } from './dashboardVisualEngine';
import { computeCalendarTimeIntelligence, extractDatasetDateBounds } from './calendarEngine';
import { parseInternationalNumber } from './numberParser';
import { isCellMissing } from './analyticalContract';

export const DEFAULT_ANOMALY_Z_THRESHOLD = 3.5;

export interface AnomalyDetectionOptions {
  zThreshold?: number;
  maxRecords?: number;
}

export interface AnomalyScanResult {
  anomalies: AnomalyRecord[];
  testedColumns: string[];
  skippedColumns: { column: string; reason: string }[];
  totalDetectedCount: number;
  truncated: boolean;
  threshold: number;
  maxDisplayRecords: number;
}

export function detectDatasetAnomaliesWithCoverage(
  rows: RawRow[],
  profiles: ColumnProfile[],
  options?: AnomalyDetectionOptions
): AnomalyScanResult {
  const zThreshold = options?.zThreshold ?? DEFAULT_ANOMALY_Z_THRESHOLD;
  const maxDisplayRecords = options?.maxRecords ?? 100;

  if (!rows || rows.length === 0) {
    return {
      anomalies: [],
      testedColumns: [],
      skippedColumns: [],
      totalDetectedCount: 0,
      truncated: false,
      threshold: zThreshold,
      maxDisplayRecords,
    };
  }

  const numericProfiles = profiles.filter((p) => p.inferredType === 'number');
  const catProfiles = profiles.filter((p) => p.inferredType === 'string' && p.cardinality !== 'HIGH');
  const primaryDimCol = catProfiles[0]?.name || 'Category';

  const testedColumns: string[] = [];
  const skippedColumns: { column: string; reason: string }[] = [];
  const detectedWithRank: { record: AnomalyRecord; absZ: number }[] = [];

  for (const prof of numericProfiles) {
    const colName = prof.name;
    const validObservations: { idx: number; val: number; row: RawRow }[] = [];

    for (let idx = 0; idx < rows.length; idx++) {
      const r = rows[idx];
      const rawVal = r[colName];
      if (isCellMissing(rawVal)) continue;
      const parsed = parseInternationalNumber(rawVal);
      if (!parsed.isValid || !Number.isFinite(parsed.value)) continue;
      validObservations.push({
        idx,
        val: Object.is(parsed.value, -0) ? 0 : parsed.value,
        row: r,
      });
    }

    const n = validObservations.length;
    if (n < 3) {
      skippedColumns.push({
        column: colName,
        reason: `Insufficient valid numeric observations (${n} < 3).`,
      });
      continue;
    }

    const mean = validObservations.reduce((acc, o) => acc + o.val, 0) / n;
    const m2 = validObservations.reduce((acc, o) => acc + Math.pow(o.val - mean, 2), 0);
    const stdDev = Math.sqrt(m2 / (n - 1));

    if (stdDev <= 0 || !Number.isFinite(stdDev)) {
      skippedColumns.push({
        column: colName,
        reason: 'Zero sample variance (stdDev = 0).',
      });
      continue;
    }

    testedColumns.push(colName);

    for (const obs of validObservations) {
      const z = (obs.val - mean) / stdDev;
      const absZ = Math.abs(z);
      if (absZ >= zThreshold) {
        const rawDim = obs.row[primaryDimCol] ?? obs.row['Region'];
        const dimVal = !isCellMissing(rawDim) ? String(rawDim) : `Row ${obs.idx + 1}`;
        const devPct = mean !== 0 ? ((obs.val - mean) / Math.abs(mean)) * 100 : 100;
        const severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' =
          absZ >= 4.5 ? 'CRITICAL' : absZ >= 3.5 ? 'HIGH' : 'MEDIUM';
        const severityScore = Number(Math.min(0.99, 0.5 + (absZ / 10) * 0.49).toFixed(2));
        const safeColSlug = colName.replace(/[^a-zA-Z0-9_-]/g, '_');

        detectedWithRank.push({
          absZ,
          record: {
            id: `anom-${safeColSlug}-${obs.idx}`,
            metric: colName,
            dimension: primaryDimCol,
            dimensionValue: dimVal,
            dateOrRow: String(obs.row['Date'] || obs.row['Order_Date'] || `Row #${obs.idx + 1}`),
            expectedValue: Number(mean.toFixed(2)),
            actualValue: Number(obs.val.toFixed(2)),
            deviationPct: Number(devPct.toFixed(1)),
            severity,
            detectionMethod: 'Z_SCORE_SPIKE',
            confidence: severityScore,
            severityScore,
            zScore: Number(z.toFixed(3)),
            status: 'New',
            affectedRowCount: 1,
            supportingEvidence: `Observed value of ${formatSmartNumber(obs.val)} exhibits a sample Z-Score of ${z.toFixed(2)} vs valid-sample mean of ${formatSmartNumber(mean)} (sample SD n-1: ${formatSmartNumber(stdDev)}). Heuristic severity score: ${Math.round(severityScore * 100)}% (not a calibrated probability; requires domain review).`,
          },
        });
      }
    }
  }

  detectedWithRank.sort((a, b) => b.absZ - a.absZ);
  const totalDetectedCount = detectedWithRank.length;
  const truncated = totalDetectedCount > maxDisplayRecords;
  const anomalies = detectedWithRank.slice(0, maxDisplayRecords).map((item) => item.record);

  return {
    anomalies,
    testedColumns,
    skippedColumns,
    totalDetectedCount,
    truncated,
    threshold: zThreshold,
    maxDisplayRecords,
  };
}

export function detectDatasetAnomalies(
  rows: RawRow[],
  profiles: ColumnProfile[],
  options?: AnomalyDetectionOptions
): AnomalyRecord[] {
  return detectDatasetAnomaliesWithCoverage(rows, profiles, options).anomalies;
}

export function getDefaultAlertRules(metrics: SemanticMetric[]): AlertRule[] {
  const primaryMetric = metrics[0]?.name || 'Revenue';
  const marginMetric = metrics.find((m) => m.name.toLowerCase().includes('margin'))?.name || 'Gross Margin %';

  return [
    {
      id: 'rule-rev-drop',
      name: `${primaryMetric} Drops > 10%`,
      metric: primaryMetric,
      condition: 'PERCENT_DROP',
      threshold: 10,
      severity: 'CRITICAL',
      isActive: true,
      status: 'NOT_EVALUATED',
      triggerDetails: 'Evaluated against the active browser dataset when opened.',
    },
    {
      id: 'rule-margin-floor',
      name: `${marginMetric} Floor Breached (< 20%)`,
      metric: marginMetric,
      condition: 'LESS_THAN',
      threshold: 20,
      severity: 'WARNING',
      isActive: true,
      status: 'NOT_EVALUATED',
      triggerDetails: 'Evaluated against the active browser dataset when opened.',
    },
    {
      id: 'rule-outlier-detected',
      name: `Statistical Anomaly Detected (Z >= ${DEFAULT_ANOMALY_Z_THRESHOLD})`,
      metric: 'All Measures',
      condition: 'ANOMALY_DETECTED',
      threshold: DEFAULT_ANOMALY_Z_THRESHOLD,
      severity: 'CRITICAL',
      isActive: true,
      status: 'NOT_EVALUATED',
      triggerDetails: 'Evaluated against the full numeric profile anomaly scan using the configured Z-score threshold.',
    },
    {
      id: 'rule-null-rate',
      name: 'Missing Key Data > 5%',
      metric: 'Data Quality',
      condition: 'GREATER_THAN',
      threshold: 5,
      severity: 'WARNING',
      isActive: true,
      status: 'NOT_EVALUATED',
      triggerDetails: 'Evaluated against the active browser dataset when opened.',
    },
  ];
}

function resolveRecordZScore(anomaly: AnomalyRecord): number {
  if (typeof anomaly.zScore === 'number' && Number.isFinite(anomaly.zScore)) {
    return Math.abs(anomaly.zScore);
  }
  const match = anomaly.supportingEvidence?.match(/Z-Score of (-?\d+(?:\.\d+)?)/i);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed)) return Math.abs(parsed);
  }
  return 0;
}

export function evaluateAlertRules(
  rules: AlertRule[],
  anomalies: AnomalyRecord[],
  metrics: SemanticMetric[],
  context: { rows: RawRow[]; overallNullPct?: number } = { rows: [] }
): AlertRule[] {
  return rules.map((rule) => {
    if (!rule.isActive) {
      return { ...rule, status: 'NOT_EVALUATED', triggerDetails: 'Rule is disabled.' };
    }
    let triggered = false;
    let evaluated = false;
    let details = 'This rule type has no connected evaluator.';

    if (rule.condition === 'ANOMALY_DETECTED') {
      const zFloor = Number.isFinite(rule.threshold) ? Math.max(0, rule.threshold) : DEFAULT_ANOMALY_Z_THRESHOLD;
      const matchingAnoms = anomalies.filter(
        (a) => (a.status === 'New' || a.status === 'Confirmed') && resolveRecordZScore(a) >= zFloor
      );
      evaluated = true;
      if (matchingAnoms.length > 0) {
        triggered = true;
        details = `${matchingAnoms.length} active Z-score anomaly finding(s) met |Z| >= ${zFloor} in the current dataset.`;
      } else {
        details = `No active anomaly findings met |Z| >= ${zFloor} in the current dataset.`;
      }
    } else if (rule.condition === 'PERCENT_DROP' || rule.condition === 'PERCENT_SPIKE') {
      const match = metrics.find((m) => m.name.toLowerCase() === rule.metric.toLowerCase());
      const dateBounds = extractDatasetDateBounds(context.rows);
      if (match && dateBounds.dateCol) {
        const trend = computeCalendarTimeIntelligence(
          context.rows,
          match.sourceColumn.split(',')[0].trim(),
          dateBounds.dateCol,
          'AUTO'
        );
        if (trend.hasSufficientData && trend.percentageChange !== null) {
          evaluated = true;
          const isDrop = trend.direction === 'down';
          triggered = rule.condition === 'PERCENT_DROP'
            ? isDrop && trend.percentageChange >= rule.threshold
            : !isDrop && trend.percentageChange >= rule.threshold;
          details = `${trend.currentPeriodLabel} vs ${trend.comparisonPeriodLabel}: ${trend.direction} ${trend.percentageChange}%. Threshold: ${rule.threshold}%.`;
        } else if (trend.comparisonStatus === 'UNDEFINED_ZERO_BASELINE') {
          details = `Not evaluated: ${trend.currentPeriodLabel} vs ${trend.comparisonPeriodLabel} has zero prior baseline, so percentage change is undefined.`;
        } else {
          details = `Not evaluated: ${trend.formulaLineage}`;
        }
      } else {
        details = 'Not evaluated: matching metric or date column is unavailable.';
      }
    } else if (rule.condition === 'LESS_THAN' || rule.condition === 'GREATER_THAN') {
      if (rule.metric.toLowerCase().includes('data quality')) {
        if (Number.isFinite(context.overallNullPct)) {
          const value = context.overallNullPct || 0;
          evaluated = true;
          triggered = rule.condition === 'GREATER_THAN' ? value > rule.threshold : value < rule.threshold;
          details = `Current null rate is ${value.toFixed(1)}%; threshold is ${rule.threshold}%.`;
        } else {
          details = 'Not evaluated: data-quality null rate is unavailable.';
        }
      } else {
        const match = metrics.find((m) => m.name.toLowerCase() === rule.metric.toLowerCase());
        if (match && Number.isFinite(match.calculatedValue)) {
          const value = match.calculatedValue as number;
          evaluated = true;
          triggered = rule.condition === 'LESS_THAN' ? value < rule.threshold : value > rule.threshold;
          details = `Current value is ${match.formattedValue || value}; threshold is ${rule.threshold}.`;
        } else {
          details = 'Not evaluated: matching metric is unavailable.';
        }
      }
    }

    return {
      ...rule,
      status: !evaluated ? 'NOT_EVALUATED' : triggered ? 'TRIGGERED' : 'HEALTHY',
      lastEvaluatedAt: evaluated ? new Date().toISOString() : undefined,
      lastTriggeredAt: triggered ? new Date().toISOString() : rule.lastTriggeredAt,
      triggerDetails: details,
    };
  });
}
