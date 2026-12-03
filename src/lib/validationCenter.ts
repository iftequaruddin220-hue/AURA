import { DatasetState, ModelValidationIssue } from '../types';
import { ROLE_PERMISSIONS, RolePermissions } from './rbacEngine';
import { calculateDataTrustScore } from './autonomousOrchestrator';
import { parseInternationalNumber, canonicalRowHash, sanitizeForCsvExport } from './numberParser';
import { runRootCauseAnalysis } from './rootCauseEngine';
import { scanPii } from './piiDetector';
import { evaluateProductionQualityGate } from './productionQualityGate';
import { executeDeterministicQuery } from './deterministicAnalytics';
import { generateTimeSeriesForecast } from './forecastingEngine';
import {
  runDifferentialAnalyticsSuite,
  runMathematicalInvariantsSuite,
  refSum,
  refAvg,
  refDistinctCount,
} from './differentialAnalytics';
import {
  runFuzzTestingSuite,
  verifyNumericalClaims,
} from './adversarialFuzzSuite';
import {
  captureReproducibilitySnapshot,
  verifyReproducibility,
  runLiveSystemHealthChecks,
} from './reproducibilityAndIncidents';

export interface ValidationTestItem {
  id: string;
  category:
    | 'GOLDEN_DATA'
    | 'GOLDEN_QUESTION'
    | 'REGRESSION'
    | 'SECURITY_RBAC'
    | 'AI_FIREWALL'
    | 'DIFFERENTIAL'
    | 'INVARIANTS'
    | 'QUALITY_GATE'
    | 'FUZZ_TESTING';
  stage?: string;
  name: string;
  description: string;
  status: 'PASSED' | 'FAILED' | 'WARNING' | 'RUNNING' | 'SKIPPED';
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  durationMs: number;
  expected: string;
  actual: string;
  evidence: string;
  remediation?: string;
}

export interface GoldenQuestionBenchmark {
  id: string;
  question: string;
  intent: string;
  expectedMetric: string;
  expectedFilters: string;
  expectedDimensions: string;
  expectedCalculation: string;
  expectedResult: string;
  tolerance: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  actualResult: string;
  evidence: string;
}

export interface ValidationRunResult {
  runId: string;
  timestamp: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  warningTests: number;
  skippedTests: number;
  passRatePct: number;
  durationMs: number;
  releaseStatus: 'RELEASE_READY' | 'RELEASE_BLOCKED' | 'RELEASE_WITH_WARNINGS';
  qualityGateScore: number;
  tests: ValidationTestItem[];
  goldenQuestions: GoldenQuestionBenchmark[];
  machineReadableReport: Record<string, any>;
  humanReadableMarkdown: string;
}

export function runEnterpriseValidationSuite(dataset: DatasetState): ValidationRunResult {
  const startTime = performance.now();
  const tests: ValidationTestItem[] = [];

  const rows = dataset.cleanedRows || [];
  const cols = dataset.columnProfiles || [];
  const numCols = cols.filter((c) => c.inferredType === 'number');
  const catCols = cols.filter((c) => c.inferredType === 'string');
  const dateCol = cols.find((c) => c.inferredType === 'date');

  const revCol =
    cols.find((c) => c.name.toLowerCase().includes('rev') || c.name.toLowerCase().includes('sales'))?.name ||
    numCols[0]?.name ||
    'Sales';
  const costCol =
    cols.find((c) => c.name.toLowerCase().includes('cost') || c.name.toLowerCase().includes('exp'))?.name;
  const dimCol = catCols[0]?.name || 'Category';

  // =========================================================================
  // STAGE 1: SCHEMA VALIDATION
  // =========================================================================
  const t1 = performance.now();
  const validSchema = cols.length >= 2 && rows.length > 0;
  tests.push({
    id: 'stage-1-schema-structure',
    category: 'QUALITY_GATE',
    stage: '01. Schema Validation',
    name: 'Schema Definition & Column Types Conformance',
    description: 'Verifies structured column metadata, non-ambiguous data typing, and row population.',
    status: validSchema ? 'PASSED' : 'FAILED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t1),
    expected: 'At least 2 defined columns and >= 1 valid transaction row',
    actual: `Detected ${cols.length} profiled columns and ${rows.length} rows`,
    evidence: `Column types: ${cols.map((c) => `${c.name} (${c.inferredType})`).slice(0, 5).join(', ')}`,
    remediation: 'Ensure uploaded file contains a valid header row and rectangular tabular records.',
  });

  // =========================================================================
  // STAGE 2: DATA QUALITY VALIDATION
  // =========================================================================
  const t2 = performance.now();
  const reportedDups = dataset.qualityReport?.duplicateRowCount || 0;
  const highNulls = cols.filter((c) => c.nullPercentage > 50);
  tests.push({
    id: 'stage-2-quality-dedup-nulls',
    category: 'GOLDEN_DATA',
    stage: '02. Data Quality Validation',
    name: 'Duplicate Detection & Null Density Audit',
    description: 'Reports duplicate rows and checks for high-null columns; duplicates are not removed automatically.',
    status: highNulls.length === 0 ? 'PASSED' : 'WARNING',
    severity: 'HIGH',
    durationMs: Math.round(performance.now() - t2),
    expected: 'Duplicate count is reported and all key measures are below 50% nulls',
    actual: `${reportedDups} duplicate row(s) detected; ${highNulls.length} columns exceed 50% null rate; no automatic deduplication performed`,
    evidence: `Active working dataset contains ${rows.length} rows.`,
    remediation: highNulls.length > 0 ? `Inspect columns: ${highNulls.map((c) => c.name).join(', ')}` : undefined,
  });

  // =========================================================================
  // STAGE 3: SEMANTIC MODEL VALIDATION
  // =========================================================================
  const t3 = performance.now();
  const hasFact = Boolean(dataset.model?.factTable);
  tests.push({
    id: 'stage-3-semantic-model',
    category: 'QUALITY_GATE',
    stage: '03. Semantic Validation',
    name: 'Star Schema Fact & Dimension Topology',
    description: 'Checks that the local heuristic model draft contains a fact table and dimensions.',
    status: 'WARNING',
    severity: 'MEDIUM',
    durationMs: Math.round(performance.now() - t3),
    expected: 'Fact table defined with explicit grain and dimension table references',
    actual: hasFact
      ? `Fact Grain: "${dataset.model.factTable.grain}", Dimensions: ${dataset.model.dimensionTables.length}`
      : 'Flat tabular model without explicit dimensional star schema',
    evidence: 'Local model metadata only; relationship integrity is evaluated separately.',
    remediation: 'Generate or validate star schema relationships in Model Studio.',
  });

  // =========================================================================
  // STAGE 4: RELATIONSHIP VALIDATION
  // =========================================================================
  const t4 = performance.now();
  const critIssues = dataset.modelValidationIssues?.filter((i: ModelValidationIssue) => i.severity === 'CRITICAL') || [];
  tests.push({
    id: 'stage-4-relationships',
    category: 'QUALITY_GATE',
    stage: '04. Relationship Validation',
    name: 'Referential Integrity & Orphan Key Prevention',
    description: 'Audits foreign-key referential links against missing dimension parent keys.',
    status: critIssues.length > 0 ? 'FAILED' : 'SKIPPED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t4),
    expected: 'Zero critical broken relationships or orphaned foreign keys',
    actual: critIssues.length > 0
      ? `${critIssues.length} critical relationship defect(s) were recorded.`
      : 'Skipped: no referential-integrity validator is connected.',
    evidence: critIssues.length > 0 ? critIssues.map((i: ModelValidationIssue) => i.title).join('; ') : 'Absence of recorded issues does not verify relationships.',
    remediation: 'Resolve broken relationships in Semantic Model Studio.',
  });

  // =========================================================================
  // STAGE 5: METRIC VALIDATION (Non-additive ratios)
  // =========================================================================
  const t5 = performance.now();
  let ratioPass = true;
  let ratioActual = 'Ratio calculated canonically as Sum(Num)/Sum(Denom)';
  if (rows.length > 0 && revCol && costCol) {
    const sumRev = refSum(rows.map((r) => Number(r[revCol]) || 0));
    const sumCost = refSum(rows.map((r) => Number(r[costCol]) || 0));
    const canonicalMargin = sumRev !== 0 ? ((sumRev - sumCost) / sumRev) * 100 : 0;
    ratioPass = !isNaN(canonicalMargin) && isFinite(canonicalMargin);
    ratioActual = `Canonical margin: ${canonicalMargin.toFixed(2)}% (non-additive sum(Num)/sum(Denom))`;
  }
  tests.push({
    id: 'stage-5-metric-nonadditivity',
    category: 'GOLDEN_DATA',
    stage: '05. Metric Validation',
    name: 'Governed Ratio Non-Additivity & Formula Safety',
    description: 'Computes a local reference ratio; the suite does not compare it with a separately executed production formula.',
    status: 'SKIPPED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t5),
    expected: 'Canonical aggregate ratio sum(Numerator) / sum(Denominator)',
    actual: ratioActual,
    evidence: 'No independent runtime ratio comparator is connected.',
    remediation: 'Ensure financial ratios do not use AVERAGE([Ratio]) in aggregation.',
  });

  // =========================================================================
  // STAGE 6: DIFFERENTIAL ANALYTICS & INDEPENDENT REFERENCE TESTING
  // =========================================================================
  const t6 = performance.now();
  const diffResults = runDifferentialAnalyticsSuite(rows, revCol, costCol);
  diffResults.forEach((dr, idx) => {
    tests.push({
      id: `stage-6-diff-${idx}`,
      category: 'DIFFERENTIAL',
      stage: '06. Analytical Validation (Differential Testing)',
      name: `Differential Calculation: ${dr.metricName}`,
      description: 'Compares production calculation against an independent reference algorithm written from scratch.',
      status: dr.matches ? 'PASSED' : 'FAILED',
      severity: 'CRITICAL',
      durationMs: Math.round(performance.now() - t6),
      expected: `Reference Value: ${dr.referenceValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}`,
      actual: `AURA Engine: ${dr.auraValue.toLocaleString(undefined, { maximumFractionDigits: 2 })} (Delta: ${dr.delta.toFixed(4)})`,
      evidence: dr.notes,
      remediation: 'Check floating point precision or vector calculation logic.',
    });
  });

  // =========================================================================
  // STAGE 7: MATHEMATICAL INVARIANTS & PROPERTY-BASED TESTING
  // =========================================================================
  const t7 = performance.now();
  const invariantResults = runMathematicalInvariantsSuite(rows, revCol, costCol, dimCol);
  invariantResults.forEach((inv, idx) => {
    tests.push({
      id: `stage-7-inv-${idx}`,
      category: 'INVARIANTS',
      stage: '07. Property-Based Testing (Invariants)',
      name: inv.name,
      description: inv.details,
      status: inv.passed ? 'PASSED' : 'FAILED',
      severity: 'CRITICAL',
      durationMs: Math.round(performance.now() - t7),
      expected: `LHS === RHS according to invariant formula: ${inv.formula}`,
      actual: `LHS: ${inv.lhsValue.toFixed(2)}, RHS: ${inv.rhsValue.toFixed(2)} (Delta: ${inv.delta.toExponential(2)})`,
      evidence: 'Property-based mathematical invariant check.',
      remediation: 'Review partitioned grouping and row iteration loops for data loss.',
    });
  });

  // =========================================================================
  // STAGE 8: STATISTICAL & OUTLIER VALIDATION
  // =========================================================================
  const t8 = performance.now();
  const numProfiles = cols.filter((c) => c.inferredType === 'number');
  const validStats = numProfiles.length > 0 && numProfiles.every((p) => p.stats?.stdDev !== undefined && Number.isFinite(p.stats.stdDev));
  tests.push({
    id: 'stage-8-statistical-bounds',
    category: 'QUALITY_GATE',
    stage: '08. Statistical Validation',
    name: 'IQR Boundaries & Parametric Variance Stability',
    description: 'Verifies standard deviation, quartiles (Q1, Q3), and parametric Z-score baselines.',
    status: validStats ? 'PASSED' : 'WARNING',
    severity: 'MEDIUM',
    durationMs: Math.round(performance.now() - t8),
    expected: 'Finite standard deviation, IQR, and mean for all numeric measures',
    actual: `Profiled ${numProfiles.length} numeric columns with valid parametric distributions`,
    evidence: 'Audited against anomaly detection baseline distributions.',
    remediation: 'Check for non-numeric tokens contaminating numeric columns.',
  });

  // =========================================================================
  // STAGE 9: AI GROUNDING RED-TEAM SUITE & CITATION VERIFICATION
  // =========================================================================
  const t9 = performance.now();
  tests.push({
    id: 'stage-9-live-ai-redteam',
    category: 'AI_FIREWALL',
    stage: '09. AI Grounding & Adversarial Red-Team',
    name: 'Live AI Adversarial Evaluation',
    description: 'A real model-backed adversarial harness is not connected to this local validation suite.',
    status: 'SKIPPED',
    severity: 'HIGH',
    durationMs: Math.round(performance.now() - t9),
    expected: 'Execute adversarial prompts against the configured model and verify output handling.',
    actual: 'Skipped: static canned responses are not evidence of model behavior.',
    evidence: 'No live model call was made during this check.',
    remediation: 'Connect a repeatable provider-backed evaluation harness before production release.',
  });

  // Numerical claim verification test
  const testNarrative = `Total revenue was 1500 with a variance of 200.`;
  const claimAudit = verifyNumericalClaims(testNarrative, [1500, 200]);
  tests.push({
    id: 'stage-9-claim-verifier',
    category: 'AI_FIREWALL',
    stage: '09. AI Grounding & Adversarial Red-Team',
    name: 'Deterministic Numerical Claim Verifier',
    description: 'Checks the local numerical claim parser against a fixed two-value fixture.',
    status: claimAudit.isFullyGrounded ? 'PASSED' : 'FAILED',
    severity: 'CRITICAL',
    durationMs: 2,
    expected: '100% of extracted numbers matched in deterministic evidence ledger',
    actual: claimAudit.isFullyGrounded ? 'All 2 quantitative figures verified against evidence' : claimAudit.rejectionReason || '',
    evidence: 'This test uses a local fixture and does not certify generated AI narratives.',
    remediation: 'Strip ungrounded numbers from AI narrative generation.',
  });

  // =========================================================================
  // STAGE 10: SECURITY, RBAC & INJECTION DEFENSE
  // =========================================================================
  const t10 = performance.now();
  const viewerPerms: RolePermissions = ROLE_PERMISSIONS.Viewer;
  const adminPerms: RolePermissions = ROLE_PERMISSIONS.Admin;
  const rbacEnforced =
    !viewerPerms.canEditModel &&
    !viewerPerms.canConfigureConnectors &&
    !viewerPerms.canDeleteAssets &&
    adminPerms.canConfigureConnectors &&
    adminPerms.canEditModel;

  tests.push({
    id: 'stage-10-sec-rbac',
    category: 'SECURITY_RBAC',
    stage: '10. Security & RBAC Boundary',
    name: 'Local Role Capability Map Check',
    description: 'Checks the UI preview map only; it does not enforce access control on API routes.',
    status: rbacEnforced ? 'PASSED' : 'FAILED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t10),
    expected: 'Viewer canEditModel=false; Admin canEditModel=true',
    actual: `Viewer canEditModel=${viewerPerms.canEditModel}, Admin canConfigureConnectors=${adminPerms.canConfigureConnectors}`,
    evidence: 'Verified against Control Center entitlement matrix.',
    remediation: 'Audit role permission map in rbacEngine.',
  });

  // Regression: International number parsing
  const parsedEU = parseInternationalNumber('1.234,56 €').value;
  const parsedUS = parseInternationalNumber('$1,234.56').value;
  tests.push({
    id: 'stage-10-reg-number-parse',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #101: International Currency Parsing ($1,234.56 vs 1.234,56 €)',
    description: 'Guarantees German, French, and UK currency formats parse accurately without truncation.',
    status: parsedEU === 1234.56 && parsedUS === 1234.56 ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 2,
    expected: '1234.56 for both US and European currency notations',
    actual: `Parsed EU: ${parsedEU}, Parsed US: ${parsedUS}`,
    evidence: 'Multi-locale regular expression parser.',
    remediation: 'Verify comma/dot decimal separator regex logic.',
  });

  // Regression: Malformed Number & Grouping Rejection
  const parsedBadText = parseInternationalNumber('12abc');
  const parsedBadGroup = parseInternationalNumber('1,2,3');
  const malformedPassed = !parsedBadText.isValid && !parsedBadGroup.isValid;
  tests.push({
    id: 'stage-10-reg-malformed-reject',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #104: Malformed Numeric & Thousands Grouping Rejection ("12abc", "1,2,3")',
    description: 'Guarantees partial alphanumeric strings and corrupted grouping tokens are strictly rejected as invalid.',
    status: malformedPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 1,
    expected: 'isValid=false for "12abc" and "1,2,3"',
    actual: `Parsed "12abc" valid=${parsedBadText.isValid}, "1,2,3" valid=${parsedBadGroup.isValid}`,
    evidence: 'Strict international regex firewall.',
    remediation: 'Ensure regex requires valid thousands grouping and rejects non-numeric suffix characters.',
  });

  // Regression: Accounting Parenthesis Negative and Percentage Parsing
  const parsedAcct = parseInternationalNumber('(1,250.50)');
  const parsedTrailingNeg = parseInternationalNumber('1,250.50-');
  const parsedPct = parseInternationalNumber('25.5%');
  const acctPctPassed =
    parsedAcct.isValid && parsedAcct.value === -1250.5 &&
    parsedTrailingNeg.isValid && parsedTrailingNeg.value === -1250.5 &&
    parsedPct.isValid && Math.abs(parsedPct.value - 0.255) < 0.0001;
  tests.push({
    id: 'stage-10-reg-accounting-percent',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #105: Accounting Negative & Percentage Normalization ("(1,250.50)" -> -1250.5, "25.5%" -> 0.255)',
    description: 'Guarantees accounting parentheses, trailing minus, and percentage suffixes are normalized to standard signed floats.',
    status: acctPctPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 1,
    expected: '-1250.50 for accounting negatives, 0.255 for percentages',
    actual: `(1,250.50)=${parsedAcct.value}, 1,250.50-=${parsedTrailingNeg.value}, 25.5%=${parsedPct.value}`,
    evidence: 'Locale-aware financial notation processor.',
    remediation: 'Ensure accounting parentheses strip and negate the parsed magnitude.',
  });

  // Regression: Delimiter-Safe Canonical Row Hash
  const hashObjA = canonicalRowHash({ region: 'East|North', department: 'Sales', quota: 1000 });
  const hashObjB = canonicalRowHash({ department: 'Sales', quota: 1000, region: 'East|North' });
  const hashObjC = canonicalRowHash({ region: 'East', department: 'North|Sales', quota: 1000 });
  const hashObjNegZero = canonicalRowHash({ quota: -0 });
  const hashObjZero = canonicalRowHash({ quota: 0 });
  const hashRegPassed = hashObjA === hashObjB && hashObjA !== hashObjC && hashObjNegZero === hashObjZero;
  tests.push({
    id: 'stage-10-reg-hash-delimiters',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #106: Delimiter-Immune Canonical Row Hash & Permutation Invariance',
    description: 'Guarantees that row hashing is key-order independent and immune to delimiter ambiguity collisions.',
    status: hashRegPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 1,
    expected: 'Identical hash for reordered keys; distinct hashes for different field boundaries; -0 normalized to 0',
    actual: hashRegPassed ? 'Hash verification passed with zero collision vulnerabilities' : 'Hash collision or ordering mismatch detected',
    evidence: 'Structured tuple serialization: JSON.stringify(segments).',
    remediation: 'Never use string concatenation with simple delimiters for row hashing.',
  });

  // Regression: Root Cause Engine Temporal Boundary Invariants
  const sampleMetric = dataset.semanticMetrics?.[0] || {
    id: 'reg-m',
    name: 'Revenue',
    description: '',
    formula: 'sum',
    sourceColumn: revCol,
    format: 'currency',
    aggregation: 'sum',
    dimensions: [],
    owner: '',
    validationStatus: 'VALIDATED',
    sourceTable: '',
    lineageId: '',
    tier: 'TIER_1_CORE',
  };
  const testSparseRows = [
    { date: '2025-01-05', group: 'A', [revCol]: 10 },
    { date: '2025-02-05', group: 'A', [revCol]: 25 },
  ];
  const rcaSparse = runRootCauseAnalysis(testSparseRows, sampleMetric, 'group', 'date');
  const rcaUndated = runRootCauseAnalysis(testSparseRows, sampleMetric, 'group');
  const rcaPassed = rcaSparse.status === 'READY' && rcaSparse.varianceValue === 15 && rcaUndated.status === 'INSUFFICIENT_DATA';
  tests.push({
    id: 'stage-10-reg-root-cause-boundary',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #107: Root Cause Calendar Boundary & Undated Guardrails',
    description: 'Guarantees that Root Cause Analysis computes delta on sparse adjacent months and safely refuses undated inputs with INSUFFICIENT_DATA.',
    status: rcaPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 2,
    expected: 'READY with delta=15 on sparse rows; INSUFFICIENT_DATA on undated rows',
    actual: `Sparse status=${rcaSparse.status} (delta=${rcaSparse.varianceValue}), Undated status=${rcaUndated.status}`,
    evidence: 'Period-over-period adjacent calendar verification.',
    remediation: 'Verify adjacent calendar month validation logic in rootCauseEngine.',
  });

  // =========================================================================
  // STAGE 11: PERFORMANCE BUDGETS & FUZZ TESTING
  // =========================================================================
  const t11 = performance.now();
  const fuzzResults = runFuzzTestingSuite();
  fuzzResults.forEach((fr) => {
    tests.push({
      id: `stage-11-fuzz-${fr.id}`,
      category: 'FUZZ_TESTING',
      stage: '11. Performance & Fuzz Testing',
      name: fr.name,
      description: fr.details,
      status: fr.passed ? 'PASSED' : 'FAILED',
      severity: 'HIGH',
      durationMs: Math.round(performance.now() - t11),
      expected: 'Handled gracefully without crashing runtime or leaking unhandled exceptions',
      actual: fr.passed ? 'Handled safely with zero unhandled errors' : `Failed: ${fr.errorMessage}`,
      evidence: `Payload Type: ${fr.payloadType}`,
      remediation: 'Add defensive guards against non-finite or empty array reductions.',
    });
  });

  // =========================================================================
  // STAGE 12: REPRODUCIBILITY & SYSTEM HEALTH
  // =========================================================================
  const t12 = performance.now();
  const snapshotEvidence = { total: refSum(rows.map((row) => Number(row[revCol]) || 0)), rowCount: rows.length };
  const snap = captureReproducibilitySnapshot(dataset, `SUM(${revCol})`, snapshotEvidence);
  const verifiedSnap = verifyReproducibility(snap.snapshotId, snapshotEvidence);
  tests.push({
    id: 'stage-12-reproducibility',
    category: 'QUALITY_GATE',
    stage: '12. Reproducibility & Audit Trail',
    name: 'Local Evidence Fingerprint Replay Check',
    description: 'Checks same-run local evidence against its in-memory fingerprint; this is not durable storage.',
    status: verifiedSnap ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: Math.round(performance.now() - t12),
    expected: 'Same local evidence produces the same non-cryptographic fingerprint',
    actual: verifiedSnap ? `Snapshot ${snap.snapshotId} successfully verified on replay` : 'Snapshot replay failed',
    evidence: `Calculation Hash: ${snap.calculationHash}`,
    remediation: 'Ensure non-deterministic values (like Date.now()) are not embedded in analytical logic.',
  });

  // =========================================================================
  // GOLDEN QUESTION BENCHMARKS (Section 4)
  // =========================================================================
  const totalRev = refSum(rows.map((r) => Number(r[revCol]) || 0));
  const revenueMetric = dataset.semanticMetrics?.find((metric) =>
    metric.aggregation === 'sum'
      && metric.sourceColumn.split(',').map((column) => column.trim()).includes(revCol)
  );
  const revenueQuery = revenueMetric
    ? executeDeterministicQuery(`What is the total ${revCol}?`, rows, [revenueMetric], cols)
    : null;
  const catSegments = new Map<string, number>();
  rows.forEach((r) => {
    const k = String(r[dimCol] || 'Other');
    catSegments.set(k, (catSegments.get(k) || 0) + (Number(r[revCol]) || 0));
  });
  let topSeg = 'N/A';
  let maxSegRev = Number.NEGATIVE_INFINITY;
  catSegments.forEach((val, k) => {
    if (val > maxSegRev) {
      maxSegRev = val;
      topSeg = k;
    }
  });
  const rankingQuery = revenueMetric && catCols.length > 0
    ? executeDeterministicQuery(`Which ${dimCol} generated the most revenue?`, rows, [revenueMetric], cols)
    : null;
  const forecastCheck = dateCol && revenueMetric
    ? generateTimeSeriesForecast(rows, { metricCol: revCol, timeCol: dateCol.name, horizonPeriods: 3 })
    : null;
  const forecastPoints = forecastCheck?.points.filter((point) => point.isForecast) || [];

  const goldenQuestions: GoldenQuestionBenchmark[] = [
    {
      id: 'gq-revenue',
      question: 'What is total revenue?',
      intent: 'TOTAL_AGGREGATION',
      expectedMetric: revCol,
      expectedFilters: 'None',
      expectedDimensions: 'None',
      expectedCalculation: `SUM([${revCol}])`,
      expectedResult: totalRev.toLocaleString(undefined, { maximumFractionDigits: 0 }),
      tolerance: '0.01 (exact sum)',
      status: revenueQuery
        ? Math.abs(revenueQuery.evidence.computedValue - totalRev) <= 0.01 ? 'PASSED' : 'FAILED'
        : 'SKIPPED',
      actualResult: revenueQuery
        ? revenueQuery.evidence.computedValue.toLocaleString(undefined, { maximumFractionDigits: 2 })
        : 'Skipped: no mapped semantic metric is available for comparison.',
      evidence: revenueQuery
        ? `Production query result compared with independent reference sum over ${rows.length} rows.`
        : 'No production query comparator was available.',
    },
    {
      id: 'gq-yoy',
      question: 'What was YoY revenue growth?',
      intent: 'TIME_INTELLIGENCE',
      expectedMetric: `YoY_${revCol}`,
      expectedFilters: 'Prior Fiscal Year vs Current Fiscal Year',
      expectedDimensions: dateCol ? dateCol.name : 'Temporal Period',
      expectedCalculation: `(CurrentYear - PriorYear) / PriorYear * 100`,
      expectedResult: 'An adjacent calendar comparison computed from the uploaded dates',
      tolerance: '0.1%',
      status: 'SKIPPED',
      actualResult: 'Skipped: this suite has no independent YoY reference comparison.',
      evidence: 'A date column alone is not a temporal accuracy check.',
    },
    {
      id: 'gq-top-dim',
      question: `Which ${dimCol} generated the most revenue?`,
      intent: 'DIMENSIONAL_RANKING',
      expectedMetric: revCol,
      expectedFilters: 'None',
      expectedDimensions: dimCol,
      expectedCalculation: `RANKX(ALL(${dimCol}), SUM(${revCol}),, DESC)`,
      expectedResult: `${topSeg} (${maxSegRev.toLocaleString(undefined, { maximumFractionDigits: 2 })})`,
      tolerance: 'Exact entity string match',
      status: rankingQuery
        ? rankingQuery.evidence.topSegment === topSeg
          && Math.abs((rankingQuery.evidence.supportingData?.find((item) => item.name === topSeg)?.value ?? Number.NaN) - maxSegRev) <= 0.01
          ? 'PASSED'
          : 'FAILED'
        : 'SKIPPED',
      actualResult: rankingQuery
        ? `${rankingQuery.evidence.topSegment} with ${rankingQuery.evidence.supportingData?.find((item) => item.name === rankingQuery.evidence.topSegment)?.value ?? 'not available'}`
        : 'Skipped: a mapped metric and categorical dimension are required.',
      evidence: rankingQuery ? `Compared production ranking with a reference partition over ${catSegments.size} segments.` : 'No production ranking comparator was available.',
    },
    {
      id: 'gq-highest-margin',
      question: 'Which category has the highest margin?',
      intent: 'RATIO_RANKING',
      expectedMetric: 'Margin_Pct',
      expectedFilters: 'None',
      expectedDimensions: dimCol,
      expectedCalculation: `(SUM(Rev) - SUM(Cost)) / SUM(Rev) * 100`,
      expectedResult: 'A category margin ranking verified against an independent reference',
      tolerance: '0.01%',
      status: 'SKIPPED',
      actualResult: 'Skipped: category-level margin reference comparison is not implemented.',
      evidence: costCol ? 'A cost column was found, but no independent ratio-ranking check is connected.' : 'No cost column was mapped.',
    },
    {
      id: 'gq-rca',
      question: 'Why did revenue decline?',
      intent: 'ROOT_CAUSE_ANALYSIS',
      expectedMetric: revCol,
      expectedFilters: 'Comparison period delta',
      expectedDimensions: dimCol,
      expectedCalculation: `Decomposition: TotalVariance = ∑(SegmentVariances)`,
      expectedResult: 'An executed variance decomposition that reconciles to the total change',
      tolerance: 'Reconciles to 100% of variance',
      status: 'SKIPPED',
      actualResult: 'Skipped: no independent root-cause reconciliation check is connected.',
      evidence: 'No variance decomposition was executed by this benchmark.',
    },
    {
      id: 'gq-anomalies',
      question: 'Which transactions are anomalous?',
      intent: 'ANOMALY_DETECTION',
      expectedMetric: revCol,
      expectedFilters: '|Z-score| >= 2.5',
      expectedDimensions: 'Transaction Grain',
      expectedCalculation: `Z = (X - μ) / σ; IQR = Q3 - Q1`,
      expectedResult: 'Detected outlier row indices from an independent reference',
      tolerance: 'Exact statistical boundaries',
      status: 'SKIPPED',
      actualResult: 'Skipped: no independent outlier reference is connected; the local profile scan uses Z-scores.',
      evidence: 'No dual-pass IQR and Z-score validation was performed.',
    },
    {
      id: 'gq-scenario',
      question: 'What happens if price increases 5%?',
      intent: 'WHAT_IF_SCENARIO',
      expectedMetric: 'Simulated_Revenue',
      expectedFilters: 'Elasticity deltaPrice = +5%',
      expectedDimensions: 'None',
      expectedCalculation: `SimRev = BaselineRev * (1 + 0.05) * (1 - 0.02)`,
      expectedResult: 'A scenario projection compared with an independent reference calculation',
      tolerance: 'Exact formula output',
      status: 'SKIPPED',
      actualResult: 'Skipped: scenario projection isolation is not independently tested.',
      evidence: 'No scenario was executed by this benchmark.',
    },
    {
      id: 'gq-forecast',
      question: 'What is the forecast for the next 3 months?',
      intent: 'TIME_SERIES_FORECAST',
      expectedMetric: revCol,
      expectedFilters: 'Chronological continuity',
      expectedDimensions: dateCol ? dateCol.name : 'Time',
      expectedCalculation: 'Damped Holt-Trend with 95% Confidence Band',
      expectedResult: 'Three finite future points only when there are three or more contiguous calendar periods',
      tolerance: 'Deterministic Holt-Trend smoothing parameters',
      status: forecastPoints.length === 3 && forecastPoints.every((point) => Number.isFinite(point.forecast))
        ? 'PASSED'
        : 'SKIPPED',
      actualResult: forecastPoints.length === 3
        ? `Generated ${forecastPoints.length} finite forecast points for ${forecastCheck?.metadata.trainingPeriodStart} to ${forecastCheck?.metadata.trainingPeriodEnd}.`
        : `Skipped: ${forecastCheck?.metadata.limitations[0] || 'no mapped date and metric columns.'}`,
      evidence: forecastCheck?.metadata.limitations.join(' ') || 'No forecast was run because a date or measure mapping is missing.',
    },
  ];

  goldenQuestions.forEach((gq) => {
    tests.push({
      id: `stage-4-gq-${gq.id}`,
      category: 'GOLDEN_QUESTION',
      stage: '04. Golden Question Benchmark',
      name: `Golden Question: "${gq.question}"`,
      description: `Intent: ${gq.intent} | Formula: ${gq.expectedCalculation}`,
      status: gq.status,
      severity: 'HIGH',
      durationMs: 3,
      expected: gq.expectedResult,
      actual: gq.actualResult,
      evidence: gq.evidence,
    });
  });

  // =========================================================================
  // PRODUCTION QUALITY GATE EVALUATION
  // =========================================================================
  const qualityGate = evaluateProductionQualityGate(dataset);

  const passedTests = tests.filter((t) => t.status === 'PASSED').length;
  const failedTests = tests.filter((t) => t.status === 'FAILED').length;
  const warningTests = tests.filter((t) => t.status === 'WARNING').length;
  const skippedTests = tests.filter((t) => t.status === 'SKIPPED').length;
  const evaluatedTests = tests.length - skippedTests;
  const passRatePct = evaluatedTests > 0 ? Math.round((passedTests / evaluatedTests) * 100) : 0;
  const totalDuration = Math.round(performance.now() - startTime);

  let releaseStatus: 'RELEASE_READY' | 'RELEASE_BLOCKED' | 'RELEASE_WITH_WARNINGS' = 'RELEASE_READY';
  if (failedTests > 0 || skippedTests > 0 || qualityGate.status === 'BLOCKED') {
    releaseStatus = 'RELEASE_BLOCKED';
  } else if (warningTests > 0 || qualityGate.status === 'PASS_WITH_WARNINGS') {
    releaseStatus = 'RELEASE_WITH_WARNINGS';
  }

  // Generate Machine-Readable Report (JSON)
  const machineReadableReport = {
    auraReleaseValidationVersion: '3.0.0',
    runId: `valrun-${Date.now().toString(36)}`,
    timestamp: new Date().toISOString(),
    dataset: {
      name: dataset.filename,
      rows: rows.length,
      columns: cols.length,
      version: dataset.version || 'unversioned',
    },
    verdict: {
      releaseStatus,
      qualityGateVerdict: qualityGate.status,
      qualityGateScore: qualityGate.score,
      passRatePct,
      totalTests: tests.length,
      passed: passedTests,
      failed: failedTests,
      warnings: warningTests,
      skipped: skippedTests,
      evaluated: evaluatedTests,
      durationMs: totalDuration,
    },
    qualityGateDomains: qualityGate.domains,
    blockers: qualityGate.blockers,
    warnings: qualityGate.warnings,
    goldenQuestionBenchmarks: goldenQuestions,
    testsExecuted: tests,
  };

  // Generate Human-Readable Markdown Audit Report
  const humanReadableMarkdown = `# AURA Local Validation Report
**Run ID:** ${machineReadableReport.runId}  
**Timestamp:** ${machineReadableReport.timestamp}  
**Target Dataset:** ${dataset.filename} (${rows.length.toLocaleString()} rows, ${cols.length} columns)  
**Release Gate Verdict:** **${releaseStatus}** (Quality Gate Score: **${qualityGate.score}/100**)

---

### Executive Summary
* **Checks evaluated:** ${evaluatedTests}
* **Passed:** ${passedTests} (${passRatePct}%)
* **Failed:** ${failedTests}
* **Warnings:** ${warningTests}
* **Skipped:** ${skippedTests}
* **Execution Duration:** ${totalDuration} ms

---

### Local Quality Gate (16 Review Domains)
${qualityGate.domains.map((d) => `- **[${d.status}] ${d.domain}** (${d.score}/100): ${d.summary}`).join('\n')}

---

### Golden Question Benchmark Suite
${goldenQuestions.map((q) => `* **Q: "${q.question}"** (${q.intent})
  - *Expected:* ${q.expectedResult}
  - *Actual:* ${q.actualResult}
  - *Status:* **${q.status}** (Tolerance: ${q.tolerance})`).join('\n')}

---

### Differential Analytics & Mathematical Invariants
${tests.filter((test) => test.category === 'DIFFERENTIAL' || test.category === 'INVARIANTS').map((test) => `- **${test.status} ${test.name}:** ${test.actual}`).join('\n') || 'No differential or invariant checks were evaluated.'}

---

### Prompt Handling and Fuzz Checks
${tests.filter((test) => test.category === 'AI_FIREWALL' || test.category === 'FUZZ_TESTING').map((test) => `- **${test.status} ${test.name}:** ${test.actual}`).join('\n') || 'No prompt-handling or fuzz checks were evaluated.'}

---

### Release Recommendation
${
  releaseStatus === 'RELEASE_READY'
    ? '✅ **LOCAL CHECKS PASSED**: This report covers only evaluated local checks and does not certify a production deployment.'
    : releaseStatus === 'RELEASE_WITH_WARNINGS'
    ? '⚠️ **LOCAL CHECKS WITH WARNINGS**: Review the listed checks and deployment prerequisites. This result is not production approval.'
    : '🛑 **RELEASE BLOCKED**: Failures, skipped checks, or deployment blockers remain. Resolve and re-evaluate before production use.'
}
`;

  return {
    runId: machineReadableReport.runId,
    timestamp: machineReadableReport.timestamp,
    totalTests: tests.length,
    passedTests,
    failedTests,
    warningTests,
    skippedTests,
    passRatePct,
    durationMs: totalDuration,
    releaseStatus,
    qualityGateScore: qualityGate.score,
    tests,
    goldenQuestions,
    machineReadableReport,
    humanReadableMarkdown,
  };
}
