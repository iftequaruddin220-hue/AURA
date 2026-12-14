import {
  DatasetState,
  ModelValidationIssue,
  ProductionQualityGateEvaluation,
  QualityGateDomainResult,
  QualityGateVerdict,
} from '../types';
import { runRootCauseAnalysis } from './rootCauseEngine';
import { parseInternationalNumber } from './numberParser';
import { aggregateMetricColumn, computeSafeRatio, isCellMissing } from './analyticalContract';

export interface PlatformReadinessContext {
  isAuthenticated?: boolean;
  coreReady?: boolean;
  aiCapability?: 'AVAILABLE' | 'NOT_CONFIGURED';
  securityChecksPassed?: boolean;
  auditWriteReadVerified?: boolean;
}

/**
 * AURA Quality & Validation Gate
 * Separates measured Dataset Quality, Analytical Validation, Service Readiness, and Security Assurance.
 * Unverified runtime checks are marked NOT_EVALUATED (never falsely scored as PASS
 * from server reachability alone).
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
      `Notice: ${dataset.qualityReport.duplicateRowCount} duplicate row(s) were detected and retained unless explicitly removed.`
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
    status: rows.length === 0 ? 'BLOCKED' : highNullCols.length > 0 ? 'WARNING' : 'PASS',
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

  // 6. Statistics Pillar (Canonical parseInternationalNumber finite variance check)
  const statIssues: string[] = [];
  const zeroVarCols = numCols.filter((c) => {
    if (rows.length < 2) return false;
    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    let validCount = 0;
    for (const row of rows) {
      const raw = row[c.name];
      if (isCellMissing(raw)) continue;
      const parsed = parseInternationalNumber(raw);
      if (!parsed.isValid || !Number.isFinite(parsed.value)) continue;
      const value = Object.is(parsed.value, -0) ? 0 : parsed.value;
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
    summary: `Numeric distribution and variance checks computed across ${numCols.length} measure(s) using canonical parser.`,
    issues: statIssues,
  });

  // =========================================================================
  // B. ANALYTICAL VALIDATION
  // =========================================================================

  // 7. RCA Reconciliation Pillar (Full non-truncated reconciliation)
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
      const tol = Math.max(1e-4, Math.abs(rca.varianceValue) * 1e-6);
      if (diff > tol) {
        rcaIssues.push(
          `Driver sum variance (${driverSum.toFixed(4)}) deviates from net variance (${rca.varianceValue.toFixed(4)}).`
        );
        rcaStatus = 'WARNING';
        rcaScore = 75;
      } else {
        rcaSummary = `Reconciled net delta (${rca.varianceValue.toFixed(2)}) across all ${rca.drivers.length} segment(s) (${rca.baselinePeriod} vs ${rca.comparisonPeriod}).`;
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

  // 8. Calculations (Ratio Execution & Zero-Denominator Guard Verification)
  const calcIssues: string[] = [];
  const revCol = cols.find((c) => c.name.toLowerCase().includes('rev') || c.name.toLowerCase().includes('sales'));
  const profCol = cols.find(
    (c) =>
      c.name.toLowerCase().includes('prof') ||
      c.name.toLowerCase().includes('cost') ||
      c.name.toLowerCase().includes('income')
  );
  const zeroGuardCheck = computeSafeRatio(100, 0);
  const zeroGuardOk = zeroGuardCheck.value === null && zeroGuardCheck.status === 'UNDEFINED_ZERO_BASELINE';

  let calcStatus: QualityGateDomainResult['status'] = 'NOT_EVALUATED';
  let calcScore = 0;
  let calcSummary = 'Not evaluated: no numerator/denominator ratio pair mapped in schema.';

  if (revCol && profCol) {
    const revAgg = aggregateMetricColumn(rows, revCol.name, 'SUM');
    const numAgg = aggregateMetricColumn(rows, profCol.name, 'SUM');
    const isCostCol = profCol.name.toLowerCase().includes('cost');
    const numerator =
      isCostCol && revAgg.value !== null && numAgg.value !== null
        ? revAgg.value - numAgg.value
        : numAgg.value;
    const ratioRes = computeSafeRatio(numerator, revAgg.value);

    if (revAgg.status === 'MIXED_CURRENCY' || numAgg.status === 'MIXED_CURRENCY') {
      calcStatus = 'BLOCKED';
      calcScore = 0;
      calcSummary = `Mixed currency values detected in "${revCol.name}" or "${profCol.name}"; ratio blocked without FX conversion.`;
      calcIssues.push(calcSummary);
    } else if (!zeroGuardOk) {
      calcStatus = 'BLOCKED';
      calcScore = 0;
      calcSummary = 'Zero-denominator ratio guard failed self-check.';
      calcIssues.push(calcSummary);
    } else if (ratioRes.status === 'UNDEFINED_ZERO_BASELINE') {
      calcStatus = 'WARNING';
      calcScore = 60;
      calcSummary = `Zero-sum denominator in "${revCol.name}"; canonical ratio returned null (UNDEFINED_ZERO_BASELINE).`;
      calcIssues.push(calcSummary);
    } else if (ratioRes.value !== null) {
      calcStatus = 'PASS';
      calcScore = 100;
      calcSummary = `Verified canonical ratio (${(ratioRes.value * 100).toFixed(2)}%) and zero-denominator guard on "${profCol.name}" / "${revCol.name}".`;
    } else {
      calcStatus = 'NOT_EVALUATED';
      calcScore = 0;
      calcSummary = `Not evaluated: ${ratioRes.limitation || 'insufficient valid numeric values.'}`;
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
      ? 'Not evaluated: run Forecasting Studio to assess period continuity and rolling-origin holdout error.'
      : 'Not evaluated: no date column present for time-series forecasting.',
    issues: [],
  });

  // 11. Scenarios
  domains.push({
    domain: 'Scenarios',
    category: 'ANALYTICAL_VALIDATION',
    status: 'NOT_EVALUATED',
    score: 0,
    summary: 'Not evaluated: deterministic sensitivity runs on demand in Scenario Studio without mutating source rows.',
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
        : 'Not evaluated: live provider red-team evaluation has not been executed.',
    issues: [],
  });

  // =========================================================================
  // C. PLATFORM READINESS & SECURITY ASSURANCE (Strictly separated!)
  // =========================================================================

  // 13. Service Readiness (Backend DB / Auth SDK reachability ONLY; not security proof)
  domains.push({
    domain: 'Service Readiness',
    category: 'PLATFORM_READINESS',
    status: platformContext?.coreReady ? 'PASS' : 'NOT_EVALUATED',
    score: platformContext?.coreReady ? 100 : 0,
    summary: platformContext?.coreReady
      ? 'Core runtime services reachable (/api/ready); this reflects service availability only, not authorization or DLP verification.'
      : 'Not evaluated locally: inspect /api/ready for backend service availability.',
    issues: [],
  });

  // 14. Security & Privacy (Requires explicit authorization/DLP test proof, NOT coreReady alone)
  const piiCount = dataset.piiFindings?.length || 0;
  const secIssues: string[] = [];
  if (piiCount > 0) {
    secIssues.push(`${piiCount} potential PII column(s) detected; review before exporting or sharing outside your workspace.`);
  }
  let secStatus: QualityGateDomainResult['status'] = 'NOT_EVALUATED';
  let secScore = 0;
  let secSummary =
    'Not evaluated locally: live Firebase Auth, per-workspace RBAC, and server DLP verification tests have not been executed here.';

  if (platformContext?.securityChecksPassed === true) {
    secStatus = piiCount > 0 ? 'WARNING' : 'PASS';
    secScore = piiCount > 0 ? 80 : 100;
    secSummary =
      piiCount > 0
        ? `Live RBAC & DLP tests verified; ${piiCount} potential PII field(s) flagged in this dataset.`
        : 'Live RBAC, workspace isolation, and DLP redaction tests verified.';
  } else if (piiCount > 0) {
    secStatus = 'WARNING';
    secScore = 70;
    secSummary = `${piiCount} potential PII field(s) flagged; live authorization and DLP test verification has not been executed locally.`;
  }

  domains.push({
    domain: 'Security & Privacy',
    category: 'PLATFORM_READINESS',
    status: secStatus,
    score: secScore,
    summary: secSummary,
    issues: secIssues,
  });

  // 15. Persistence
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
        ? 'Authenticated workspace mode: PostgreSQL is configured for datasets, dashboards, and baselines.'
        : 'Browser-local session: sign in to persist workspaces and datasets in PostgreSQL.'
      : 'Not evaluated locally: inspect /api/ready for PostgreSQL readiness.',
    issues:
      platformContext?.coreReady && !platformContext.isAuthenticated
        ? ['Current browser session is signed out and using browser-local storage only.']
        : [],
  });

  // 16. Audit Logging (Requires live audit write/read verification, not coreReady alone)
  domains.push({
    domain: 'Audit Trail',
    category: 'PLATFORM_READINESS',
    status: platformContext?.auditWriteReadVerified === true ? 'PASS' : 'NOT_EVALUATED',
    score: platformContext?.auditWriteReadVerified === true ? 100 : 0,
    summary:
      platformContext?.auditWriteReadVerified === true
        ? 'Live audit log write/read persistence verified in PostgreSQL audit_logs.'
        : 'Not evaluated locally: live audit log write/read verification has not been executed.',
    issues: [],
  });

  // 17. Performance Benchmarking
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
  const evaluatedCoveragePct = Math.round((evaluatedDomains.length / domains.length) * 100);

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
    evaluatedCount: evaluatedDomains.length,
    unevaluatedCount,
    evaluatedCoveragePct,
    scoreNote: `Score averages evaluated domains only (${evaluatedDomains.length}/${domains.length} evaluated, ${evaluatedCoveragePct}% coverage; ${unevaluatedCount} not evaluated).`,
    domains,
    blockers,
    warnings,
  };
}
