import {
  DatasetState,
  ModelValidationIssue,
  ProductionQualityGateEvaluation,
  QualityGateDomainResult,
  QualityGateVerdict,
} from '../types';
import { calculateDataTrustScore } from './autonomousOrchestrator';
import { runRootCauseAnalysis } from './rootCauseEngine';

/**
 * AURA Production Quality Gate
 * Evaluates all 16 enterprise pillars before certifying analytical trust.
 */
export function evaluateProductionQualityGate(dataset: DatasetState): ProductionQualityGateEvaluation {
  const domains: QualityGateDomainResult[] = [];
  const blockers: string[] = [];
  const warnings: string[] = [];

  const rows = dataset.cleanedRows || [];
  const cols = dataset.columnProfiles || [];
  const numCols = cols.filter((c) => c.inferredType === 'number');
  const catCols = cols.filter((c) => c.inferredType === 'string');
  const dateCol = cols.find((c) => c.inferredType === 'date');
  const trust = calculateDataTrustScore(dataset);

  // 1. Data Pillar
  const dataIssues: string[] = [];
  if (rows.length === 0) {
    dataIssues.push('Critical: Cleaned dataset contains 0 usable records.');
  }
  if (dataset.qualityReport?.duplicateRowCount > 0) {
    dataIssues.push(`Notice: ${dataset.qualityReport.duplicateRowCount} duplicate rows were detected; rows are retained unless explicitly removed.`);
  }
  const highNullCols = cols.filter((c) => c.nullPercentage > 40);
  if (highNullCols.length > 0) {
    dataIssues.push(`Warning: ${highNullCols.length} columns exceed 40% null rate (${highNullCols.map(c => c.name).join(', ')}).`);
  }
  const dataScore = Math.max(0, 100 - (rows.length === 0 ? 100 : 0) - highNullCols.length * 10);
  domains.push({
    domain: 'Data',
    status: rows.length === 0 ? 'BLOCKED' : highNullCols.length > 2 ? 'WARNING' : 'PASS',
    score: dataScore,
    summary: `${rows.length.toLocaleString()} rows, ${cols.length} columns; ${dataset.qualityReport?.duplicateRowCount || 0} duplicate rows detected and retained.`,
    issues: dataIssues,
  });

  // 2. Schema Pillar
  const schemaIssues: string[] = [];
  if (cols.length < 2) {
    schemaIssues.push('Schema requires at least 2 structured columns for dimensional modeling.');
  }
  const unclassifiedCols = cols.filter((c) => !c.inferredType);
  if (unclassifiedCols.length > 0) {
    schemaIssues.push(`Type inference ambiguity on ${unclassifiedCols.length} column(s).`);
  }
  domains.push({
    domain: 'Schema',
    status: cols.length < 2 ? 'BLOCKED' : unclassifiedCols.length > 0 ? 'WARNING' : 'PASS',
    score: cols.length < 2 ? 20 : unclassifiedCols.length > 0 ? 80 : 100,
    summary: `Column headers and heuristic type profiles are available for review.`,
    issues: schemaIssues,
  });

  // 3. Semantic Model Pillar
  const semanticIssues: string[] = [];
  const hasModel = Boolean(dataset.model?.factTable);
  if (!hasModel) {
    semanticIssues.push('Star schema fact table definition is not established.');
  }
  domains.push({
    domain: 'Semantic Model',
    status: hasModel ? 'PASS' : 'WARNING',
    score: hasModel ? 100 : 70,
    summary: hasModel ? `Draft grain: ${dataset.model?.factTable?.grain || 'Row level'}, suggested dimensions: ${dataset.model?.dimensionTables?.length || 0}` : 'Unmodeled flat tabular structure',
    issues: semanticIssues,
  });

  // 4. Relationships Pillar
  const relIssues: string[] = [];
  const relationshipChecksAvailable = Array.isArray(dataset.modelValidationIssues);
  const brokenRels = dataset.modelValidationIssues?.filter((i: ModelValidationIssue) => i.severity === 'CRITICAL') || [];
  if (brokenRels.length > 0) {
    brokenRels.forEach((br: ModelValidationIssue) => relIssues.push(`Critical relationship defect: ${br.title}`));
  } else if (!relationshipChecksAvailable) {
    relIssues.push('Relationship integrity has not been validated by a connected check.');
  }
  domains.push({
    domain: 'Relationships',
    status: brokenRels.length > 0 ? 'BLOCKED' : relationshipChecksAvailable ? 'PASS' : 'WARNING',
    score: brokenRels.length > 0 ? 40 : relationshipChecksAvailable ? 100 : 50,
    summary: brokenRels.length > 0
      ? `${brokenRels.length} broken relationship(s) detected.`
      : relationshipChecksAvailable
      ? 'The configured relationship check found no critical defects.'
      : 'The inferred model is a draft; referential integrity is not checked.',
    issues: relIssues,
  });

  // 5. Metrics Pillar
  const metricIssues: string[] = [];
  const metrics = dataset.semanticMetrics || [];
  if (metrics.length === 0 && numCols.length === 0) {
    metricIssues.push('Zero numeric measures or semantic KPIs available for aggregation.');
  }
  domains.push({
    domain: 'Metrics',
    status: metrics.length === 0 && numCols.length === 0 ? 'BLOCKED' : 'PASS',
    score: metrics.length > 0 ? 100 : numCols.length > 0 ? 85 : 0,
    summary: `${metrics.length} governed semantic metrics, ${numCols.length} raw numeric measures.`,
    issues: metricIssues,
  });

  // 6. Calculations Pillar (Ratio Non-Additivity & Zero-Div Protection)
  const calcIssues: string[] = ['This gate does not execute independent zero-denominator or ratio aggregation tests.'];
  // Report an obvious data condition without claiming formula verification.
  const revCol = cols.find((c) => c.name.toLowerCase().includes('rev') || c.name.toLowerCase().includes('sales'));
  const profCol = cols.find((c) => c.name.toLowerCase().includes('prof'));
  let calcScore = 100;
  if (revCol && profCol) {
    const revSum = rows.reduce((s, r) => s + (Number(r[revCol.name]) || 0), 0);
    if (revSum === 0) {
      calcIssues.push('Denominator sum for primary financial ratio evaluates to zero.');
      calcScore = 60;
    }
  }
  domains.push({
    domain: 'Calculations',
    status: 'WARNING',
    score: Math.min(calcScore, 60),
    summary: 'Some local calculation safeguards exist; this release gate does not verify them against independent runtime cases.',
    issues: calcIssues,
  });

  // 7. Statistics Pillar
  const statIssues: string[] = [];
  const zeroVarCols = numCols.filter((c) => {
    if (rows.length < 2) return false;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let validCount = 0;
    for (const row of rows) {
      const value = Number(row[c.name]);
      if (!Number.isFinite(value)) continue;
      min = Math.min(min, value);
      max = Math.max(max, value);
      validCount++;
    }
    return validCount > 1 && min === max;
  });
  if (zeroVarCols.length > 0) {
    statIssues.push(`Zero statistical variance detected in: ${zeroVarCols.map(c => c.name).join(', ')}`);
  }
  domains.push({
    domain: 'Statistics',
    status: zeroVarCols.length > 0 ? 'WARNING' : 'PASS',
    score: zeroVarCols.length > 0 ? 80 : 100,
    summary: 'Profile statistics and variance checks are computed for the loaded rows.',
    issues: statIssues,
  });

  // 8. RCA Pillar (Reconciliation check: Total variance = Sum of segment variances)
  const rcaIssues: string[] = [];
  let rcaStatus: 'PASS' | 'WARNING' | 'BLOCKED' = 'PASS';
  let rcaScore = 100;
  let rcaSummary = 'Deterministic root-cause decomposition verified with complete segment reconciliation.';

  if (catCols.length === 0) {
    rcaIssues.push('Dimensional variance decomposition requires at least one categorical attribute.');
    rcaStatus = 'WARNING';
    rcaScore = 50;
    rcaSummary = 'No categorical dimension available for segment decomposition.';
  } else if (!dateCol) {
    rcaIssues.push('Calendar comparison requires a valid date column.');
    rcaStatus = 'WARNING';
    rcaScore = 60;
    rcaSummary = 'Categorical dimensions present; date column required for period-over-period comparison.';
  } else {
    const targetMetric = dataset.semanticMetrics?.[0];
    const rca = runRootCauseAnalysis(rows, targetMetric, catCols[0].name, dateCol.name);
    if (rca.status === 'READY') {
      const driverSum = rca.drivers.reduce((s, d) => s + d.varianceSubValue, 0);
      const diff = Math.abs(driverSum - rca.varianceValue);
      if (diff > 0.1) {
        rcaIssues.push(`Driver sum variance (${driverSum.toFixed(2)}) deviates from net variance (${rca.varianceValue.toFixed(2)}).`);
        rcaStatus = 'WARNING';
        rcaScore = 75;
      } else {
        rcaSummary = `Certified reconciliation: Net delta (${rca.varianceValue.toFixed(2)}) completely explained across ${rca.drivers.length} segment(s) between ${rca.baselinePeriod} and ${rca.comparisonPeriod}.`;
      }
    } else {
      rcaIssues.push(`RCA Status: ${rca.status} - ${rca.reason}`);
      rcaStatus = 'WARNING';
      rcaScore = 70;
      rcaSummary = `Calendar period evaluation note: ${rca.reason}`;
    }
  }

  domains.push({
    domain: 'RCA',
    status: rcaStatus,
    score: rcaScore,
    summary: rcaSummary,
    issues: rcaIssues,
  });

  // 9. Anomalies Pillar
  const anomalyIssues: string[] = ['Continuous dual-method anomaly validation is not implemented in this release gate.'];
  domains.push({
    domain: 'Anomalies',
    status: 'WARNING',
    score: 50,
    summary: `${dataset.anomalies?.length || 0} profile finding(s); no continuous row-level anomaly monitor is connected.`,
    issues: anomalyIssues,
  });

  // 10. Forecast Pillar
  const forecastIssues: string[] = [
    dateCol
      ? 'Distinct-period coverage and missing-period continuity are checked only when a forecast is requested.'
      : 'A date-like column is required before forecasting can be evaluated.',
  ];
  domains.push({
    domain: 'Forecast',
    status: 'WARNING',
    score: 50,
    summary: dateCol
      ? 'Date-like data exists; forecast suitability has not been evaluated for the requested granularity.'
      : 'Forecasting is unavailable without a date-like column.',
    issues: forecastIssues,
  });

  // 11. Scenarios Pillar
  const scenarioIssues = ['Scenario results are previews; no isolation or reconciliation test is connected to the release gate.'];
  domains.push({
    domain: 'Scenarios',
    status: 'WARNING',
    score: 50,
    summary: 'What-if calculations are available locally; source immutability has not been independently verified.',
    issues: scenarioIssues,
  });

  // 12. AI Grounding Pillar (Anti-Hallucination & Numerical claim ledger)
  const aiIssues: string[] = [];
  domains.push({
    domain: 'AI Grounding',
    status: 'WARNING',
    score: 50,
    summary: 'Deterministic calculations are separate from AI text; generated explanations are not guaranteed to be factually correct.',
    issues: ['Review AI narratives against the cited calculations and source data.'],
  });

  // 13. Security Pillar. Local UI role previews are not server-side authorization.
  const secIssues: string[] = [
    'Server-side authentication, role enforcement, and tenant isolation are not configured.',
    'PII findings are reported but are not automatically masked from all browser state or exports.',
  ];
  const piiCount = dataset.piiFindings?.length || 0;
  if (piiCount > 0) {
    secIssues.push(`${piiCount} possible PII field(s) detected; review before exporting or sharing.`);
  }
  domains.push({
    domain: 'Security',
    status: 'BLOCKED',
    score: 0,
    summary: 'This build has no server-side identity, authorization, or tenant isolation.',
    issues: secIssues,
  });

  // 14. Performance Pillar
  const perfIssues: string[] = ['Performance has not been benchmarked under production workloads.'];
  domains.push({
    domain: 'Performance',
    status: 'WARNING',
    score: 50,
    summary: 'Analytics run synchronously in the browser; no production latency or concurrency SLO is established.',
    issues: perfIssues,
  });

  // 15. Persistence Pillar
  const persistIssues: string[] = ['Datasets use browser-local storage and are not backed up or shared across users.'];
  domains.push({
    domain: 'Persistence',
    status: 'WARNING',
    score: 40,
    summary: 'Browser-local persistence is enabled; server-side snapshots, rollback, and durable refresh are not configured.',
    issues: persistIssues,
  });

  // 16. Audit Pillar
  const auditIssues: string[] = ['Audit records are local UI state and are not immutable or retained by a server.'];
  domains.push({
    domain: 'Audit',
    status: 'WARNING',
    score: 30,
    summary: 'No server-side append-only audit log or actor authentication is configured.',
    issues: auditIssues,
  });

  // Aggregate Verdict
  domains.forEach((d) => {
    if (d.status === 'BLOCKED') {
      blockers.push(`[${d.domain}] ${d.issues.join('; ')}`);
    } else if (d.status === 'WARNING') {
      warnings.push(`[${d.domain}] ${d.issues.join('; ')}`);
    }
  });

  let verdict: QualityGateVerdict = 'PASS';
  if (blockers.length > 0) {
    verdict = 'BLOCKED';
  } else if (warnings.length > 0) {
    verdict = 'PASS_WITH_WARNINGS';
  }

  const avgScore = Math.round(domains.reduce((acc, d) => acc + d.score, 0) / domains.length);

  return {
    status: verdict,
    releaseReady: verdict === 'PASS',
    score: avgScore,
    evaluatedAt: new Date().toISOString(),
    domains,
    blockers,
    warnings,
  };
}
