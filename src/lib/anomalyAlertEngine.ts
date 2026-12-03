import {
  RawRow,
  ColumnProfile,
  AnomalyRecord,
  AlertRule,
  SemanticMetric,
} from '../types';
import { formatSmartNumber } from './dashboardVisualEngine';
import { computeCalendarTimeIntelligence, extractDatasetDateBounds } from './calendarEngine';

export function detectDatasetAnomalies(
  rows: RawRow[],
  profiles: ColumnProfile[]
): AnomalyRecord[] {
  if (!rows || rows.length === 0) return [];

  const anomalies: AnomalyRecord[] = [];
  const numericProfiles = profiles.filter(
    (p) => p.inferredType === 'number' && p.stats.mean !== undefined && p.stats.stdDev !== undefined
  );
  const catProfiles = profiles.filter((p) => p.inferredType === 'string' && p.cardinality !== 'HIGH');
  const primaryDimCol = catProfiles[0]?.name || 'Category';

  numericProfiles.slice(0, 3).forEach((prof) => {
    const mean = prof.stats.mean || 0;
    const stdDev = prof.stats.stdDev || 1;
    const colName = prof.name;

    // Evaluate row outliers with z-score >= 3.0
    rows.forEach((r, idx) => {
      const val = Number(r[colName]);
      if (!isNaN(val) && stdDev > 0) {
        const z = (val - mean) / stdDev;
        if (Math.abs(z) >= 3.2 && anomalies.length < 15) {
          const dimVal = String(r[primaryDimCol] || r['Region'] || `Row ${idx + 1}`);
          const devPct = mean !== 0 ? ((val - mean) / Math.abs(mean)) * 100 : 100;
          const severity = Math.abs(z) >= 4.5 ? 'CRITICAL' : Math.abs(z) >= 3.5 ? 'HIGH' : 'MEDIUM';

          anomalies.push({
            id: `anom-${colName}-${idx}-${Date.now().toString(36)}`,
            metric: colName,
            dimension: primaryDimCol,
            dimensionValue: dimVal,
            dateOrRow: String(r['Date'] || r['Order_Date'] || `Row #${idx + 1}`),
            expectedValue: Number(mean.toFixed(2)),
            actualValue: Number(val.toFixed(2)),
            deviationPct: Number(devPct.toFixed(1)),
            severity,
            detectionMethod: 'Z_SCORE_SPIKE',
            confidence: Number(Math.min(0.99, 0.8 + Math.abs(z) * 0.04).toFixed(2)),
            status: 'New',
            affectedRowCount: 1,
            supportingEvidence: `Observed value of ${formatSmartNumber(val)} exhibits a Z-Score of ${z.toFixed(2)} vs population mean of ${formatSmartNumber(mean)} (standard deviation: ${formatSmartNumber(stdDev)}).`,
          });
        }
      }
    });
  });

  return anomalies;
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
      name: 'Statistical Anomaly Detected (Z > 3.5)',
      metric: 'All Measures',
      condition: 'ANOMALY_DETECTED',
      threshold: 3.5,
      severity: 'CRITICAL',
      isActive: true,
      status: 'NOT_EVALUATED',
      triggerDetails: 'Evaluated against the current profile anomaly scan; not continuously monitored.',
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
      const activeAnoms = anomalies.filter((a) => a.status === 'New' || a.status === 'Confirmed');
      evaluated = true;
      if (activeAnoms.length > 0) {
        triggered = true;
        details = `${activeAnoms.length} active Z-score profile anomaly finding(s) flagged in the current dataset.`;
      } else {
        details = 'No profile anomaly findings matched this rule in the current dataset.';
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
        if (trend.hasSufficientData) {
          evaluated = true;
          const isDrop = trend.direction === 'down';
          triggered = rule.condition === 'PERCENT_DROP'
            ? isDrop && trend.percentageChange >= rule.threshold
            : !isDrop && trend.percentageChange >= rule.threshold;
          details = `${trend.currentPeriodLabel} vs ${trend.comparisonPeriodLabel}: ${trend.direction} ${trend.percentageChange}%. Threshold: ${rule.threshold}%.`;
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
