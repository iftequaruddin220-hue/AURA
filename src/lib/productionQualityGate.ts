import {
  DatasetState,
  ModelValidationIssue,
  ProductionQualityGateEvaluation,
  QualityGateDomainResult,
  QualityGateVerdict,
} from '../types';
import { runRootCauseAnalysis } from './rootCauseEngine';

export interface PlatformReadinessContext {
  isAuthenticated?: boolean;
  coreReady?: boolean;
  aiCapability?: 'AVAILABLE' | 'NOT_CONFIGURED';
}

/**
 * AURA Quality & Validation Gate
 * Separates measured Dataset Quality, Analytical Validation, and Platform Readiness.
 * Unverified runtime checks are marked NOT_EVALUATED (never falsely scored as PASS
 * and never hardcoded with stale architectural claims).
 */
export function evaluateProductionQualityGate(
  dataset: DatasetState,
  platformContext?: PlatformReadinessContext
): ProductionQualityGateEvaluation {
  const domains: QualityGateDomainResult[] = [];
  const blockers: string[] = [];
  const warnings: string[] = [];

  const rows = dataset.cleanedRows || [];
  const cols = dataset.columnProfiles || [];
  const numCols = cols.filter((c) => c.inferredType === 'number');
  const catCols = cols.filter((c) => c.inferredType === 'string');
  const dateCol = cols.find((c) => c.inferredType === 'date');

  // =========================================================================
  // A. DATASET QUALITY (Directly measured on loaded dataset)
  // =========================================================================

  // 1. Data Pillar
  const dataIssues: string[] = [];
  if (rows.length === 0) {
    dataIssues.push('Critical: Cleaned dataset contains 0 usable records.');
  }
  if (dataset.qualityReport?.duplicateRowCount > 0) {
    dataIssues.push(
      `Notice: ${dataset.qualityReport.duplicateRowCount} duplicate rows were detected and retained unless explicitly removed.`
    );
  }
  const highNullCols = cols.filter((c) => c.nullPercentage > 40);
  if (highNullCols.length > 0) {
    dataIssues.push(
      `Warning: ${highNullCols.length} column(s) exceed 40% null rate (${highNullCols.map((c) => c.name).join(', ')}).`
    );
  }
  const dataScore = Math.max(0, 100 - (rows.length === 0 ? 100 : 0) - highNullCols.length * 10);
  domains.push({
    domain: 'Data',
    category: 'DATASET_QUALITY',
    status: rows.length === 0 ? 'BLOCKED' : highNullCols.length > 2 ? 'WARNING' : 'PASS',
    score: dataScore,
    summary: `${rows.length.toLocaleString()} rows, ${cols.length} columns; ${dataset.qualityReport?.duplicateRowCount || 0} duplicate rows detected.`,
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
    category: 'DATASET_QUALITY',
    status: cols.length < 2 ? 'BLOCKED' : unclassifiedCols.length > 0 ? 'WARNING' : 'PASS',
    score: cols.length < 2 ? 20 : unclassifiedCols.length > 0 ? 80 : 100,
    summary: `${cols.length} column profiles inferred deterministically from loaded values.`,
    issues: schemaIssues,
  });

  // 3. Semantic Model Pillar
  const semanticIssues: string[] = [];
  const hasModel = Boolean(dataset.model?.factTable);
  if (!hasModel) {
    semanticIssues.push('Star schema fact table definition has not been established.');
  }
  domains.push({
    domain: 'Semantic Model',
    category: 'DATASET_QUALITY',
    status: hasModel ? 'PASS' : 'WARNING',
    score: hasModel ? 100 : 70,
    summary: hasModel
      ? `Draft grain: ${dataset.model?.factTable?.grain || 'Row level'}, ${dataset.model?.dimensionTables?.length || 0} dimension table(s).`
      : 'Unmodeled flat tabular structure.',
    issues: semanticIssues,
  });

  // 4. Relationships Pillar
  const relIssues: string[] = [];
  const relationshipChecksAvailable = Array.isArray(dataset.modelValidationIssues);
  const brokenRels =
    dataset.modelValidationIssues?.filter((i: ModelValidationIssue) => i.severity === 'CRITICAL') || [];
  if (brokenRels.length > 0) {
    brokenRels.forEach((br: ModelValidationIssue) => relIssues.push(`Critical relationship defect: ${br.title}`));
  }
  domains.push({
    domain: 'Relationships',
    category: 'DATASET_QUALITY',
    status: brokenRels.length > 0 ? 'BLOCKED' : relationshipChecksAvailable ? 'PASS' : 'NOT_EVALUATED',
    score: brokenRels.length > 0 ? 40 : relationshipChecksAvailable ? 100 : 0,
    summary:
      brokenRels.length > 0
        ? `${brokenRels.length} broken relationship(s) detected.`
        : relationshipChecksAvailable
          ? 'Relationship validation found no critical defects.'
          : 'Not evaluated: run semantic model validation to verify referential keys.',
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
    category: 'DATASET_QUALITY',
    status: metrics.length === 0 && numCols.length === 0 ? 'BLOCKED' : 'PASS',
    score: metrics.length > 0 ? 100 : numCols.length > 0 ? 85 : 0,
    summary: `${metrics.length} semantic metric(s), ${numCols.length} numeric measure column(s).`,
    issues: metricIssues,
  });

  // 6. Statistics Pillar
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
    statIssues.push(`Zero statistical variance detected in: ${zeroVarCols.map((c) => c.name).join(', ')}`);
  }
  domains.push({
    domain: 'Statistics',
    category: 'DATASET_QUALITY',
    status: zeroVarCols.length > 0 ? 'WARNING' : 'PASS',
    score: zeroVarCols.length > 0 ? 80 : 100,
    summary: `Numeric distribution and variance checks computed across ${numCols.length} measure(s).`,
    issues: statIssues,
  });

  // =========================================================================
  // B. ANALYTICAL VALIDATION
  // =========================================================================

  // 7. RCA Reconciliation Pillar
  const rcaIssues: string[] = [];
  let rcaStatus: QualityGateDomainResult['status'] = 'PASS';
  let rcaScore = 100;
  let rcaSummary = 'Deterministic root-cause decomposition verified with segment reconciliation.';

  if (catCols.length === 0 || !dateCol) {
    rcaStatus = 'NOT_EVALUATED';
    rcaScore = 0;
    rcaSummary =
      catCols.length === 0
        ? 'Not evaluated: requires at least one categorical dimension for segment decomposition.'
        : 'Not evaluated: requires a valid date column for period-over-period decomposition.';
  } else {
    const targetMetric = dataset.semanticMetrics?.[0];
    const rca = runRootCauseAnalysis(rows, targetMetric, catCols[0].name, dateCol.name);
    if (rca.status === 'READY') {
      const driverSum = rca.drivers.reduce((s, d) => s + d.varianceSubValue, 0);
      const diff = Math.abs(driverSum - rca.varianceValue);
      if (diff > 0.1) {
        rcaIssues.push(
          `Driver sum variance (${driverSum.toFixed(2)}) deviates from net variance (${rca.varianceValue.toFixed(2)}).`
        );
        rcaStatus = 'WARNING';
        rcaScore = 75;
      } else {
        rcaSummary = `Reconciled net delta (${rca.varianceValue.toFixed(2)}) across ${rca.drivers.length} segment(s) (${rca.baselinePeriod} vs ${rca.comparisonPeriod}).`;
      }
    } else {
      rcaStatus = 'NOT_EVALUATED';
      rcaScore = 0;
      rcaSummary = `Not evaluated: ${rca.reason}`;
    }
  }
  domains.push({
    domain: 'RCA Reconciliation',
    category: 'ANALYTICAL_VALIDATION',
    status: rcaStatus,
    score: rcaScore,
    summary: rcaSummary,
    issues: rcaIssues,
  });

  // 8. Calculations (Zero-Denominator Guard Check)
  const calcIssues: string[] = [];
  const revCol = cols.find((c) => c.name.toLowerCase().includes('rev') || c.name.toLowerCase().includes('sales'));
  const profCol = cols.find((c) => c.name.toLowerCase().includes('prof'));
  let calcStatus: QualityGateDomainResult['status'] = 'NOT_EVALUATED';
  let calcScore = 0;
  let calcSummary = 'Not evaluated: no revenue/profit ratio pair detected in schema.';
  if (revCol && profCol) {
    const revSum = rows.reduce((s, r) => s + (Number(r[revCol.name]) || 0), 0);
    if (revSum === 0) {
      calcIssues.push(`Denominator sum (${revCol.name}) evaluates to zero; ratio metrics require zero-division guards.`);
      calcStatus = 'WARNING';
      calcScore = 60;
      calcSummary = `Zero-sum denominator detected in "${revCol.name}".`;
    } else {
      calcStatus = 'PASS';
      calcScore = 100;
      calcSummary = `Verified non-zero denominator (${revCol.name}) for aggregate ratio calculations.`;
    }
  }
  domains.push({
    domain: 'Calculations',
    category: 'ANALYTICAL_VALIDATION',
    status: calcStatus,
    score: calcScore,
    summary: calcSummary,
    issues: calcIssues,
  });

  // 9. Anomalies
  domains.push({
    domain: 'Anomalies',
    category: 'ANALYTICAL_VALIDATION',
    status: 'NOT_EVALUATED',
    score: 0,
    summary: `${dataset.anomalies?.length || 0} profile outlier(s) surfaced; continuous anomaly monitoring is not evaluated inside this gate.`,
    issues: [],
  });

  // 10. Forecast
  domains.push({
    domain: 'Forecast',
    category: 'ANALYTICAL_VALIDATION',
    status: 'NOT_EVALUATED',
    score: 0,
    summary: dateCol
      ? 'Not evaluated: run Forecasting Studio to assess period continuity and holdout error.'
      : 'Not evaluated: no date column present for time-series forecasting.',
    issues: [],
  });

  // 11. Scenarios
  domains.push({
    domain: 'Scenarios',
    category: 'ANALYTICAL_VALIDATION',
    status: 'NOT_EVALUATED',
    score: 0,
    summary: 'Not evaluated: what-if elasticity runs on demand in Scenario Simulator without mutating source rows.',
    issues: [],
  });

  // 12. AI Grounding
  const aiStatus: QualityGateDomainResult['status'] =
    platformContext?.aiCapability === 'NOT_CONFIGURED' ? 'NOT_IMPLEMENTED' : 'NOT_EVALUATED';
  domains.push({
    domain: 'AI Grounding',
    category: 'ANALYTICAL_VALIDATION',
    status: aiStatus,
    score: 0,
    summary:
      platformContext?.aiCapability === 'NOT_CONFIGURED'
        ? 'AI narrative synthesis is not configured on this server; deterministic analytics operate independently.'
        : 'Not evaluated: AI narratives are redacted via server DLP and grounded in deterministic summaries, but must be reviewed by an analyst.',
    issues: [],
  });

  // =========================================================================
  // C. PLATFORM READINESS (Honest reflection of live server architecture)
  // =========================================================================

  // 13. Security & Privacy
  const piiCount = dataset.piiFindings?.length || 0;
  const secIssues: string[] = [];
  if (piiCount > 0) {
    secIssues.push(`${piiCount} potential PII column(s) detected; review before exporting or sharing outside your workspace.`);
  }
  let secStatus: QualityGateDomainResult['status'] = 'NOT_EVALUATED';
  let secScore = 0;
  let secSummary =
    'Not evaluated locally: Firebase Auth, per-workspace RBAC, and server DLP redaction are verified on the backend (/api/ready).';
  if (platformContext?.coreReady) {
    secStatus = piiCount > 0 ? 'WARNING' : 'PASS';
    secScore = piiCount > 0 ? 80 : 100;
    secSummary =
      piiCount > 0
        ? `Server Firebase Auth & tenant RBAC active; ${piiCount} potential PII field(s) flagged in this dataset.`
        : 'Server Firebase Auth, per-workspace RBAC, and AI DLP redaction are active.';
  } else if (piiCount > 0) {
    secStatus = 'WARNING';
    secScore = 70;
    secSummary = `${piiCount} potential PII field(s) detected; verify backend /api/ready status for server auth.`;
  }
  domains.push({
    domain: 'Security & Privacy',
    category: 'PLATFORM_READINESS',
    status: secStatus,
    score: secScore,
    summary: secSummary,
    issues: secIssues,
  });

  // 14. Persistence
  domains.push({
    domain: 'Persistence',
    category: 'PLATFORM_READINESS',
    status: platformContext?.coreReady
      ? platformContext.isAuthenticated
        ? 'PASS'
        : 'WARNING'
      : 'NOT_EVALUATED',
    score: platformContext?.coreReady ? (platformContext.isAuthenticated ? 100 : 75) : 0,
    summary: platformContext?.coreReady
      ? platformContext.isAuthenticated
        ? 'Authenticated workspace mode: PostgreSQL is the authoritative store for datasets, dashboards, and baselines.'
        : 'Browser-local session: sign in to persist workspaces and datasets in PostgreSQL.'
      : 'Not evaluated locally: inspect /api/ready for PostgreSQL readiness.',
    issues:
      platformContext?.coreReady && !platformContext.isAuthenticated
        ? ['Current browser session is signed out and using browser-local storage only.']
        : [],
  });

  // 15. Audit Logging
  domains.push({
    domain: 'Audit Trail',
    category: 'PLATFORM_READINESS',
    status: platformContext?.coreReady && platformContext.isAuthenticated ? 'PASS' : 'NOT_EVALUATED',
    score: platformContext?.coreReady && platformContext.isAuthenticated ? 100 : 0,
    summary:
      platformContext?.coreReady && platformContext.isAuthenticated
        ? 'Server-side PostgreSQL audit_logs table records workspace mutations and access denials.'
        : 'Not evaluated locally: server audit logs are recorded for authenticated /api/v1/* actions.',
    issues: [],
  });

  // 16. Performance Benchmarking
  domains.push({
    domain: 'Performance',
    category: 'PLATFORM_READINESS',
    status: 'NOT_EVALUATED',
    score: 0,
    summary: 'Not evaluated: browser-side analytics performance depends on dataset size and device memory; no load benchmark is connected.',
    issues: [],
  });

  // Aggregate Verdict — exclude NOT_EVALUATED & NOT_IMPLEMENTED from numeric average
  domains.forEach((d) => {
    if (d.status === 'BLOCKED') {
      blockers.push(`[${d.domain}] ${d.issues.join('; ')}`);
    } else if (d.status === 'WARNING') {
      warnings.push(`[${d.domain}] ${d.issues.join('; ') || d.summary}`);
    }
  });

  const evaluatedDomains = domains.filter(
    (d) => d.status === 'PASS' || d.status === 'WARNING' || d.status === 'BLOCKED'
  );
  const unevaluatedCount = domains.length - evaluatedDomains.length;

  let verdict: QualityGateVerdict = 'PASS';
  if (blockers.length > 0) {
    verdict = 'BLOCKED';
  } else if (warnings.length > 0 || unevaluatedCount > 0) {
    verdict = 'PASS_WITH_WARNINGS';
  }

  const avgScore =
    evaluatedDomains.length > 0
      ? Math.round(evaluatedDomains.reduce((acc, d) => acc + d.score, 0) / evaluatedDomains.length)
      : 0;

  return {
    status: verdict,
    releaseReady: verdict === 'PASS' && unevaluatedCount === 0,
    score: avgScore,
    evaluatedAt: new Date().toISOString(),
    domains,
    blockers,
    warnings,
  };
}
