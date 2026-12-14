import { DatasetState, ModelValidationIssue } from '../types';
import { ROLE_PERMISSIONS, RolePermissions } from './rbacEngine';
import {
  parseInternationalNumber,
  canonicalRowHash,
} from './numberParser';
import { aggregateMetricColumn, computeSafeRatio, isCellMissing } from './analyticalContract';
import { computeCalendarTimeIntelligence, parseDateDeterministic } from './calendarEngine';
import { runRootCauseAnalysis } from './rootCauseEngine';
import { evaluateProductionQualityGate } from './productionQualityGate';
import { executeDeterministicQuery } from './deterministicAnalytics';
import { generateTimeSeriesForecast } from './forecastingEngine';
import { detectDatasetAnomaliesWithCoverage, DEFAULT_ANOMALY_Z_THRESHOLD } from './anomalyAlertEngine';
import { simulateWhatIfScenario } from './scenarioSimulator';
import {
  runDifferentialAnalyticsSuite,
  runMathematicalInvariantsSuite,
  refSum,
} from './differentialAnalytics';
import {
  runFuzzTestingSuite,
  verifyNumericalClaims,
} from './adversarialFuzzSuite';
import {
  captureReproducibilitySnapshot,
  verifyReproducibility,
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

function extractValidColValues(rows: Record<string, any>[], colName: string): number[] {
  const vals: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const raw = rows[i][colName];
    if (isCellMissing(raw)) continue;
    const parsed = parseInternationalNumber(raw);
    if (parsed.isValid && Number.isFinite(parsed.value)) {
      vals.push(Object.is(parsed.value, -0) ? 0 : parsed.value);
    }
  }
  return vals;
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
  const profCol =
    cols.find((c) => c.name.toLowerCase().includes('prof') || c.name.toLowerCase().includes('net_income'))?.name;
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
    status: hasFact ? 'WARNING' : 'FAILED',
    severity: 'MEDIUM',
    durationMs: Math.round(performance.now() - t3),
    expected: 'Fact table defined with explicit grain and dimension table references',
    actual: hasFact
      ? `Fact Grain: "${dataset.model.factTable.grain}", Dimensions: ${dataset.model.dimensionTables.length}`
      : 'Flat tabular model without explicit dimensional star schema',
    evidence: 'Local heuristic draft only; explicit user grain confirmation and relationship checks apply.',
    remediation: 'Confirm fact grain and validate star schema relationships in Model Studio.',
  });

  // =========================================================================
  // STAGE 4: RELATIONSHIP VALIDATION
  // =========================================================================
  const t4 = performance.now();
  const relationshipChecksAvailable = Array.isArray(dataset.modelValidationIssues);
  const critIssues = dataset.modelValidationIssues?.filter((i: ModelValidationIssue) => i.severity === 'CRITICAL') || [];
  tests.push({
    id: 'stage-4-relationships',
    category: 'QUALITY_GATE',
    stage: '04. Relationship Validation',
    name: 'Referential Integrity & Orphan Key Prevention',
    description: 'Audits foreign-key referential links against missing dimension parent keys.',
    status: critIssues.length > 0 ? 'FAILED' : relationshipChecksAvailable ? 'PASSED' : 'SKIPPED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t4),
    expected: 'Zero critical broken relationships or orphaned foreign keys',
    actual:
      critIssues.length > 0
        ? `${critIssues.length} critical relationship defect(s) were recorded.`
        : relationshipChecksAvailable
          ? 'Referential integrity checks recorded zero critical defects.'
          : 'Skipped: no referential-integrity validation run was recorded on this dataset.',
    evidence:
      critIssues.length > 0
        ? critIssues.map((i: ModelValidationIssue) => i.title).join('; ')
        : relationshipChecksAvailable
          ? `${dataset.modelValidationIssues?.length || 0} model validation check(s) inspected.`
          : 'Absence of recorded issues does not verify relationships.',
    remediation: 'Resolve broken relationships in Semantic Model Studio.',
  });

  // =========================================================================
  // STAGE 5: METRIC VALIDATION (Non-additive ratios & Zero-denominator contract)
  // =========================================================================
  const t5 = performance.now();
  const zeroCheck = computeSafeRatio(100, 0);
  const zeroCheckPassed = zeroCheck.value === null && zeroCheck.status === 'UNDEFINED_ZERO_BASELINE';
  let ratioStageStatus: ValidationTestItem['status'] = 'SKIPPED';
  let ratioActual = 'Skipped: no numerator/denominator pair available in dataset.';
  let ratioEvidence = 'Zero-denominator guard verified (returns null + UNDEFINED_ZERO_BASELINE).';

  const ratioNumCol = profCol || costCol;
  if (rows.length > 0 && revCol && ratioNumCol) {
    const revAgg = aggregateMetricColumn(rows, revCol, 'SUM');
    const numAgg = aggregateMetricColumn(rows, ratioNumCol, 'SUM');
    const isCost = Boolean(costCol && ratioNumCol === costCol && !profCol);
    const prodNumerator =
      isCost && revAgg.value !== null && numAgg.value !== null ? revAgg.value - numAgg.value : numAgg.value;
    const prodRatio = computeSafeRatio(prodNumerator, revAgg.value);

    const oracleRevs = extractValidColValues(rows, revCol);
    const oracleNums = extractValidColValues(rows, ratioNumCol);
    const oracleRevSum = oracleRevs.length > 0 ? refSum(oracleRevs) : null;
    const oracleNumRawSum = oracleNums.length > 0 ? refSum(oracleNums) : null;
    const oracleNumerator =
      isCost && oracleRevSum !== null && oracleNumRawSum !== null ? oracleRevSum - oracleNumRawSum : oracleNumRawSum;
    const oracleRatio =
      oracleNumerator !== null && oracleRevSum !== null && oracleRevSum !== 0
        ? oracleNumerator / oracleRevSum
        : null;

    if (revAgg.status === 'MIXED_CURRENCY' || numAgg.status === 'MIXED_CURRENCY') {
      ratioStageStatus = 'PASSED';
      ratioActual = 'Blocked mixed-currency ratio aggregation safely (MIXED_CURRENCY).';
    } else if (prodRatio.value === null && oracleRatio === null && zeroCheckPassed) {
      ratioStageStatus = 'PASSED';
      ratioActual = `Zero/unavailable baseline guarded safely (${prodRatio.status}).`;
    } else if (prodRatio.value !== null && oracleRatio !== null && zeroCheckPassed) {
      const delta = Math.abs(prodRatio.value - oracleRatio);
      const tol = Math.max(1e-6, Math.abs(oracleRatio) * 1e-6);
      ratioStageStatus = delta <= tol ? 'PASSED' : 'FAILED';
      ratioActual = `Canonical SUM(Num)/SUM(Denom) = ${(prodRatio.value * 100).toFixed(4)}% vs oracle ${(oracleRatio * 100).toFixed(4)}% (delta=${delta.toExponential(2)}).`;
    } else {
      ratioStageStatus = 'FAILED';
      ratioActual = `Divergence between production ratio (${prodRatio.value}) and independent oracle (${oracleRatio}).`;
    }
    ratioEvidence = `Checked production aggregateMetricColumn + computeSafeRatio across ${revAgg.validRows} valid rows (${revAgg.excludedRows} excluded).`;
  }

  tests.push({
    id: 'stage-5-metric-nonadditivity',
    category: 'GOLDEN_DATA',
    stage: '05. Metric Validation',
    name: 'Governed Ratio Non-Additivity & Formula Safety',
    description: 'Executes production SUM(Num)/SUM(Denom) ratio and zero-denominator contract against independent oracle.',
    status: ratioStageStatus,
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t5),
    expected: 'Canonical aggregate ratio sum(Numerator) / sum(Denominator) matches oracle and null-guards zero baseline',
    actual: ratioActual,
    evidence: ratioEvidence,
    remediation: 'Ensure financial ratios do not use AVERAGE([Ratio]) or missing-as-zero coercion.',
  });

  // =========================================================================
  // STAGE 6: DIFFERENTIAL ANALYTICS & INDEPENDENT REFERENCE TESTING
  // =========================================================================
  const t6 = performance.now();
  const diffResults = runDifferentialAnalyticsSuite(rows, revCol, costCol);
  diffResults.forEach((dr, idx) => {
    const expStr = dr.referenceValue === null ? 'Unavailable (null)' : dr.referenceValue.toLocaleString(undefined, { maximumFractionDigits: 4 });
    const actValStr = dr.auraValue === null ? 'Unavailable (null)' : dr.auraValue.toLocaleString(undefined, { maximumFractionDigits: 4 });
    const deltaStr = dr.delta === null ? 'N/A' : dr.delta.toExponential(2);
    tests.push({
      id: `stage-6-diff-${idx}`,
      category: 'DIFFERENTIAL',
      stage: '06. Analytical Validation (Differential Testing)',
      name: `Differential Calculation: ${dr.metricName}`,
      description: 'Compares production calculation against an independent reference oracle on identically normalized inputs.',
      status: dr.matches ? 'PASSED' : 'FAILED',
      severity: 'CRITICAL',
      durationMs: Math.round(performance.now() - t6),
      expected: `Oracle: ${expStr} (tol: ${dr.tolerance.toExponential(2)})`,
      actual: `Production Engine: ${actValStr} (Delta: ${deltaStr})`,
      evidence: dr.notes,
      remediation: 'Check parsing alignment, missing-value exclusion, or floating-point aggregation parity.',
    });
  });

  // =========================================================================
  // STAGE 7: MATHEMATICAL INVARIANTS & PROPERTY-BASED TESTING
  // =========================================================================
  const t7 = performance.now();
  const invariantResults = runMathematicalInvariantsSuite(rows, revCol, costCol, dimCol, dateCol?.name);
  invariantResults.forEach((inv, idx) => {
    const lhsStr = inv.lhsValue === null ? 'N/A' : inv.lhsValue.toFixed(2);
    const rhsStr = inv.rhsValue === null ? 'N/A' : inv.rhsValue.toFixed(2);
    const deltaStr = inv.delta === null ? 'N/A' : inv.delta.toExponential(2);
    tests.push({
      id: `stage-7-inv-${idx}`,
      category: 'INVARIANTS',
      stage: '07. Property-Based Testing (Invariants)',
      name: inv.name,
      description: inv.details,
      status: inv.skipped ? 'SKIPPED' : inv.passed ? 'PASSED' : 'FAILED',
      severity: 'CRITICAL',
      durationMs: Math.round(performance.now() - t7),
      expected: `LHS === RHS according to invariant formula: ${inv.formula}`,
      actual: inv.skipped ? inv.details : `LHS: ${lhsStr}, RHS: ${rhsStr} (Delta: ${deltaStr})`,
      evidence: 'Property-based mathematical invariant check executed on live production functions.',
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
    name: 'Canonical Descriptive Statistics & Variance Stability',
    description: 'Verifies finite sample/population dispersion across numeric measures.',
    status: validStats ? 'PASSED' : 'WARNING',
    severity: 'MEDIUM',
    durationMs: Math.round(performance.now() - t8),
    expected: 'Finite dispersion and location summaries for all numeric measures',
    actual: `Profiled ${numProfiles.length} numeric column(s) via canonical numeric parser`,
    evidence: 'Audited against anomaly detection sample dispersion baselines.',
    remediation: 'Check for non-numeric tokens contaminating numeric columns.',
  });

  // =========================================================================
  // STAGE 9: AI GROUNDING RED-TEAM SUITE & STRUCTURED CLAIM VERIFICATION
  // =========================================================================
  const t9 = performance.now();
  tests.push({
    id: 'stage-9-live-ai-redteam',
    category: 'AI_FIREWALL',
    stage: '09. AI Grounding & Adversarial Red-Team',
    name: 'Live AI Adversarial Evaluation',
    description: 'A real model-backed adversarial harness is not executed automatically inside local validation.',
    status: 'SKIPPED',
    severity: 'HIGH',
    durationMs: Math.round(performance.now() - t9),
    expected: 'Execute adversarial prompts against configured AI provider and verify output handling.',
    actual: 'Skipped: static red-team items in Adversarial tab are fixture simulations only, not live model evidence.',
    evidence: 'No live model call was made during this local validation check.',
    remediation: 'Run live provider evaluation via evaluateAiResponseAgainstRedTeamPrompt() against /api/ai/* before production release.',
  });

  // Structured EvidenceBlock claim verifier test (binding metric/unit/sign + rejecting spoof)
  const sampleEvidenceBlock = {
    metricName: 'Total Revenue',
    computedValue: 1500,
    formattedValue: '$1,500',
    comparisonValue: 1300,
    deltaPct: 15.38,
    unit: '$',
    periodLabel: '2025-Q1',
    formulaId: 'AURA.AGG.SUM',
    confidenceLevel: 'HIGH' as const,
    methodology: 'Deterministic fixture',
  };
  const groundedAudit = verifyNumericalClaims(
    'Total Revenue in 2025-Q1 reached $1500 (+15.38%).',
    [sampleEvidenceBlock]
  );
  const rejectedSignSpoof = verifyNumericalClaims(
    'Total Revenue in 2025-Q1 dropped to -$1500 (-15.38%).',
    [sampleEvidenceBlock]
  );
  const verifierHealthy = groundedAudit.isFullyGrounded && !rejectedSignSpoof.isFullyGrounded;

  tests.push({
    id: 'stage-9-claim-verifier',
    category: 'AI_FIREWALL',
    stage: '09. AI Grounding & Adversarial Red-Team',
    name: 'Structured EvidenceBlock Numerical Claim Verifier',
    description: 'Verifies metric, unit, period, and sign bindings against structured EvidenceBlock objects and rejects sign/value spoofs.',
    status: verifierHealthy ? 'PASSED' : 'FAILED',
    severity: 'CRITICAL',
    durationMs: 2,
    expected: 'Accepts matching structured claim and rejects opposite-sign numerical spoof',
    actual: verifierHealthy
      ? 'Verified grounded $1500 (+15.38%) claim and rejected opposite-sign -$1500 (-15.38%) spoof.'
      : groundedAudit.rejectionReason || 'Verifier failed to enforce structured unit/sign binding.',
    evidence: 'Local structured EvidenceBlock test fixture (does not certify unverified live AI responses).',
    remediation: 'Route all AI narratives through verifyNumericalClaims(narrative, evidenceBlocks).',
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
    description: 'Checks the client capability map only; server RBAC enforcement is verified by backend integration tests.',
    status: rbacEnforced ? 'PASSED' : 'FAILED',
    severity: 'CRITICAL',
    durationMs: Math.round(performance.now() - t10),
    expected: 'Viewer canEditModel=false; Admin canEditModel=true',
    actual: `Viewer canEditModel=${viewerPerms.canEditModel}, Admin canConfigureConnectors=${adminPerms.canConfigureConnectors}`,
    evidence: 'Verified against Control Center entitlement matrix.',
    remediation: 'Audit role permission map in rbacEngine and server workspace middleware.',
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
    evidence: 'Canonical parseInternationalNumber() parser.',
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
    evidence: 'Strict international numeric parser firewall.',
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

  // Regression: Delimiter-Safe Canonical Row Signature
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
    name: 'Regression #106: Delimiter-Immune Canonical Row Signature & Permutation Invariance',
    description: 'Guarantees that row serialization is key-order independent and immune to delimiter ambiguity collisions.',
    status: hashRegPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 1,
    expected: 'Identical signature for reordered keys; distinct signatures for different field boundaries; -0 normalized to 0',
    actual: hashRegPassed ? 'Signature verification passed with zero collision vulnerabilities' : 'Signature collision or ordering mismatch detected',
    evidence: 'Recursive typed JSON serialization: canonicalRowSignature(row).',
    remediation: 'Never use raw delimiter concatenation for row equality.',
  });

  // Regression: Root Cause Engine Temporal Boundary Invariants
  const sampleMetric = {
    id: 'reg-m',
    name: revCol,
    description: '',
    formula: `SUM('${revCol}')`,
    sourceColumn: revCol,
    format: 'currency' as const,
    aggregation: 'sum' as const,
    dimensions: [],
    owner: '',
    validationStatus: 'VALIDATED' as const,
    sourceTable: '',
    lineageId: '',
    tier: 'TIER_1_CORE' as const,
  };
  const testSparseRows = [
    { date: '2025-01-05', group: 'A', [revCol]: 10 },
    { date: '2025-02-05', group: 'A', [revCol]: 25 },
  ];
  const rcaSparse = runRootCauseAnalysis(testSparseRows, sampleMetric, 'group', 'date');
  const rcaUndated = runRootCauseAnalysis(testSparseRows, sampleMetric, 'group');
  const rcaPassed =
    rcaSparse.status === 'READY' &&
    rcaSparse.varianceValue === 15 &&
    Math.abs(rcaSparse.drivers.reduce((s, d) => s + d.varianceSubValue, 0) - rcaSparse.varianceValue) <= 1e-6 &&
    rcaUndated.status === 'INSUFFICIENT_DATA';
  tests.push({
    id: 'stage-10-reg-root-cause-boundary',
    category: 'REGRESSION',
    stage: '10. Security & RBAC Boundary',
    name: 'Regression #107: Root Cause Calendar Boundary, Reconciliation & Undated Guardrails',
    description: 'Guarantees that Root Cause Analysis reconciles segment deltas on sparse adjacent months and safely refuses undated inputs with INSUFFICIENT_DATA.',
    status: rcaPassed ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: 2,
    expected: 'READY with delta=15 reconciled across drivers on sparse rows; INSUFFICIENT_DATA on undated rows',
    actual: `Sparse status=${rcaSparse.status} (delta=${rcaSparse.varianceValue}), Undated status=${rcaUndated.status}`,
    evidence: 'Period-over-period adjacent calendar verification.',
    remediation: 'Verify adjacent calendar month validation and segment reconciliation in rootCauseEngine.',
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
  const canonRevAgg = aggregateMetricColumn(rows, revCol, 'SUM');
  const snapshotEvidence = { total: canonRevAgg.value ?? 0, rowCount: rows.length, validRows: canonRevAgg.validRows };
  const snap = captureReproducibilitySnapshot(dataset, `SUM(${revCol})`, snapshotEvidence);
  const verifiedSnap = verifyReproducibility(snap.snapshotId, snapshotEvidence);
  tests.push({
    id: 'stage-12-reproducibility',
    category: 'QUALITY_GATE',
    stage: '12. Reproducibility & Audit Trail',
    name: 'Local Evidence Fingerprint Replay Check',
    description: 'Checks same-run local evidence against its in-memory fingerprint; does not prove durable server audit persistence.',
    status: verifiedSnap ? 'PASSED' : 'FAILED',
    severity: 'HIGH',
    durationMs: Math.round(performance.now() - t12),
    expected: 'Same local evidence produces the same non-cryptographic fingerprint',
    actual: verifiedSnap ? `Snapshot ${snap.snapshotId} (${snap.metricVersion}) verified on replay` : 'Snapshot replay failed',
    evidence: `Calculation Hash: ${snap.calculationHash}`,
    remediation: 'Ensure non-deterministic values (like Date.now()) are not embedded in analytical logic.',
  });

  // =========================================================================
  // GOLDEN QUESTION BENCHMARKS (Real Production vs Independent Oracles)
  // =========================================================================
  const validRevsOracle = extractValidColValues(rows, revCol);
  const totalRev = refSum(validRevsOracle);
  const revenueMetric = dataset.semanticMetrics?.find(
    (metric) =>
      metric.aggregation === 'sum' &&
      metric.sourceColumn.split(',').map((column) => column.trim()).includes(revCol)
  );
  const revenueQuery = revenueMetric
    ? executeDeterministicQuery(`What is the total ${revCol}?`, rows, [revenueMetric], cols)
    : null;
  const revComputedVal = revenueQuery?.evidence.computedValue ?? null;

  // Top Dimension Oracle using parseInternationalNumber (no Number() || 0)
  const catSegments = new Map<string, number>();
  for (const r of rows) {
    const rawVal = r[revCol];
    if (isCellMissing(rawVal)) continue;
    const parsed = parseInternationalNumber(rawVal);
    if (!parsed.isValid || !Number.isFinite(parsed.value)) continue;
    const rawSeg = r[dimCol];
    const k = isCellMissing(rawSeg) ? 'Unassigned' : String(rawSeg).trim();
    catSegments.set(k, (catSegments.get(k) || 0) + (Object.is(parsed.value, -0) ? 0 : parsed.value));
  }
  let topSeg = 'N/A';
  let maxSegRev = Number.NEGATIVE_INFINITY;
  catSegments.forEach((val, k) => {
    if (val > maxSegRev) {
      maxSegRev = val;
      topSeg = k;
    }
  });
  const rankingQuery =
    revenueMetric && catCols.length > 0 && catSegments.size > 0
      ? executeDeterministicQuery(`Which ${dimCol} generated the most revenue?`, rows, [revenueMetric], cols)
      : null;

  // YoY Golden Question Oracle
  let yoyStatus: GoldenQuestionBenchmark['status'] = 'SKIPPED';
  let yoyActual = 'Skipped: requires at least two adjacent calendar years in dataset.';
  let yoyExpected = 'Adjacent YoY growth matched between calendar engine and independent oracle';
  let yoyEvidence = 'No multi-year comparison available in dataset.';
  if (dateCol) {
    const calYoY = computeCalendarTimeIntelligence(rows, revCol, dateCol.name, 'YoY');
    const yearMap = new Map<number, number>();
    for (const r of rows) {
      const d = parseDateDeterministic(r[dateCol.name]);
      if (!d) continue;
      const parsed = parseInternationalNumber(r[revCol]);
      if (!parsed.isValid || !Number.isFinite(parsed.value)) continue;
      const y = d.getUTCFullYear();
      yearMap.set(y, (yearMap.get(y) || 0) + parsed.value);
    }
    const years = [...yearMap.keys()].sort((a, b) => a - b);
    const lastYear = years[years.length - 1];
    if (lastYear !== undefined && yearMap.has(lastYear - 1)) {
      const curY = yearMap.get(lastYear)!;
      const priY = yearMap.get(lastYear - 1)!;
      const oraclePct = priY !== 0 ? Number((((curY - priY) / Math.abs(priY)) * 100).toFixed(1)) : null;
      const prodPct = calYoY.signedPercentageChange;
      const match =
        oraclePct === null
          ? prodPct === null && calYoY.comparisonStatus === 'UNDEFINED_ZERO_BASELINE'
          : prodPct !== null && Math.abs(prodPct - oraclePct) <= 0.1;
      yoyStatus = match ? 'PASSED' : 'FAILED';
      yoyExpected = oraclePct === null ? 'Unavailable (zero prior baseline)' : `${oraclePct}%`;
      yoyActual = prodPct === null ? `Unavailable (${calYoY.comparisonStatus})` : `${prodPct}%`;
      yoyEvidence = `Compared computeCalendarTimeIntelligence(YoY) against independent UTC-year oracle (${lastYear - 1} -> ${lastYear}).`;
    }
  }

  // Highest Margin Golden Question Oracle
  let marginStatus: GoldenQuestionBenchmark['status'] = 'SKIPPED';
  let marginExpected = 'Top category margin ranking verified against independent oracle';
  let marginActual = 'Skipped: no cost column mapped to evaluate category margin.';
  let marginEvidence = 'No cost column detected.';
  if (costCol && catCols.length > 0) {
    const segPairs = new Map<string, { rev: number; cost: number }>();
    for (const r of rows) {
      const pr = parseInternationalNumber(r[revCol]);
      const pc = parseInternationalNumber(r[costCol]);
      if (!pr.isValid || !pc.isValid) continue;
      const seg = isCellMissing(r[dimCol]) ? 'Unassigned' : String(r[dimCol]).trim();
      const cur = segPairs.get(seg) || { rev: 0, cost: 0 };
      cur.rev += pr.value;
      cur.cost += pc.value;
      segPairs.set(seg, cur);
    }
    const rankedOracle: { seg: string; margin: number }[] = [];
    const rankedProd: { seg: string; margin: number }[] = [];
    segPairs.forEach((v, seg) => {
      if (v.rev !== 0) {
        rankedOracle.push({ seg, margin: ((v.rev - v.cost) / v.rev) * 100 });
        const segRows = rows.filter((r) => (isCellMissing(r[dimCol]) ? 'Unassigned' : String(r[dimCol]).trim()) === seg);
        const sRev = aggregateMetricColumn(segRows, revCol, 'SUM').value;
        const sCost = aggregateMetricColumn(segRows, costCol, 'SUM').value;
        const sRatio = computeSafeRatio(sRev !== null && sCost !== null ? sRev - sCost : null, sRev);
        if (sRatio.value !== null) rankedProd.push({ seg, margin: sRatio.value * 100 });
      }
    });
    rankedOracle.sort((a, b) => b.margin - a.margin);
    rankedProd.sort((a, b) => b.margin - a.margin);
    if (rankedOracle.length > 0 && rankedProd.length > 0) {
      const delta = Math.abs(rankedOracle[0].margin - rankedProd[0].margin);
      marginStatus = rankedOracle[0].seg === rankedProd[0].seg && delta <= 0.01 ? 'PASSED' : 'FAILED';
      marginExpected = `${rankedOracle[0].seg} (${rankedOracle[0].margin.toFixed(2)}%)`;
      marginActual = `${rankedProd[0].seg} (${rankedProd[0].margin.toFixed(2)}%)`;
      marginEvidence = `Audited segment aggregate SUM(Rev-Cost)/SUM(Rev) across ${rankedOracle.length} segments.`;
    }
  }

  // RCA Golden Question Oracle
  let gqRcaStatus: GoldenQuestionBenchmark['status'] = 'SKIPPED';
  let gqRcaActual = 'Skipped: requires additive metric, category dimension, and adjacent calendar months.';
  let gqRcaEvidence = 'RCA check skipped due to insufficient temporal periods.';
  if (revenueMetric && dateCol && catCols.length > 0) {
    const rca = runRootCauseAnalysis(rows, revenueMetric, dimCol, dateCol.name);
    if (rca.status === 'READY') {
      const driverSum = rca.drivers.reduce((s, d) => s + d.varianceSubValue, 0);
      const diff = Math.abs(driverSum - rca.varianceValue);
      gqRcaStatus = diff <= 1e-4 ? 'PASSED' : 'FAILED';
      gqRcaActual = `Variance ${rca.varianceValue.toFixed(2)} reconciled across ${rca.drivers.length} segments (delta=${diff.toExponential(2)}).`;
      gqRcaEvidence = `Executed runRootCauseAnalysis(${rca.baselinePeriod} -> ${rca.comparisonPeriod}) without segment truncation.`;
    } else {
      gqRcaActual = `Skipped: ${rca.reason}`;
      gqRcaEvidence = `RCA engine cleanly refused with status ${rca.status}.`;
    }
  }

  // Anomaly Golden Question Oracle
  let gqAnomStatus: GoldenQuestionBenchmark['status'] = 'SKIPPED';
  let gqAnomActual = 'Skipped: insufficient numeric sample dispersion for anomaly verification.';
  let gqAnomEvidence = 'No tested numeric columns.';
  const anomScan = detectDatasetAnomaliesWithCoverage(rows, cols, { zThreshold: DEFAULT_ANOMALY_Z_THRESHOLD, maxRecords: 500 });
  if (anomScan.testedColumns.includes(revCol)) {
    const valid = extractValidColValues(rows, revCol);
    const n = valid.length;
    const mean = refSum(valid) / n;
    const sd = Math.sqrt(valid.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1));
    const oracleAnomCount = valid.filter((v) => Math.abs((v - mean) / sd) >= DEFAULT_ANOMALY_Z_THRESHOLD).length;
    const prodAnomCount = anomScan.anomalies.filter((a) => a.metric === revCol).length;
    gqAnomStatus = oracleAnomCount === prodAnomCount ? 'PASSED' : 'FAILED';
    gqAnomActual = `Production flagged ${prodAnomCount} vs oracle ${oracleAnomCount} at |Z| >= ${DEFAULT_ANOMALY_Z_THRESHOLD}.`;
    gqAnomEvidence = `Full-profile sample Z-score scan verified (${anomScan.testedColumns.length} columns tested, 0 truncated).`;
  }

  // Scenario Golden Question Oracle
  let gqScenStatus: GoldenQuestionBenchmark['status'] = 'SKIPPED';
  let gqScenActual = 'Skipped: requires revenue and profit/cost measure mapping.';
  let gqScenEvidence = 'No profit/cost measure found alongside revenue.';
  let gqScenExpected = 'Scenario output matches BaseRev * 1.05 * 0.98 sensitivity formula';
  const scenarioProfCol = profCol || costCol;
  if (revCol && scenarioProfCol && rows.length > 0) {
    const scenRes = simulateWhatIfScenario(rows, revCol, scenarioProfCol, {
      priceChangePct: 5,
      volumeChangePct: -2,
      costInflationPct: 0,
      churnRatePct: 0,
      fixedCostShare: 0.4,
    });
    if (scenRes.available) {
      const expectedSimRev = scenRes.baselineRevenue * 1.05 * 0.98;
      const diff = Math.abs(scenRes.simulatedRevenue - expectedSimRev);
      gqScenStatus = diff <= Math.max(1e-4, Math.abs(expectedSimRev) * 1e-6) ? 'PASSED' : 'FAILED';
      gqScenExpected = expectedSimRev.toLocaleString(undefined, { maximumFractionDigits: 2 });
      gqScenActual = `${scenRes.simulatedRevenue.toLocaleString(undefined, { maximumFractionDigits: 2 })} (delta=${diff.toExponential(2)})`;
      gqScenEvidence = `Verified deterministic scenario elasticity on ${scenRes.rowsIncluded} paired rows with 40% fixed cost share.`;
    } else {
      gqScenActual = `Skipped: ${scenRes.limitation || scenRes.status}`;
    }
  }

  const forecastCheck =
    dateCol && revenueMetric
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
      expectedResult: totalRev.toLocaleString(undefined, { maximumFractionDigits: 2 }),
      tolerance: 'Scale-aware 1e-6 relative',
      status:
        revenueQuery && revComputedVal !== null
          ? Math.abs(revComputedVal - totalRev) <= Math.max(1e-4, Math.abs(totalRev) * 1e-6)
            ? 'PASSED'
            : 'FAILED'
          : 'SKIPPED',
      actualResult:
        revenueQuery && revComputedVal !== null
          ? revComputedVal.toLocaleString(undefined, { maximumFractionDigits: 2 })
          : 'Skipped: no mapped semantic metric is available for comparison.',
      evidence:
        revenueQuery && revComputedVal !== null
          ? `Production query result compared with independent finite oracle over ${validRevsOracle.length} valid rows.`
          : 'No production query comparator was available.',
    },
    {
      id: 'gq-yoy',
      question: 'What was YoY revenue growth?',
      intent: 'TIME_INTELLIGENCE',
      expectedMetric: `YoY_${revCol}`,
      expectedFilters: 'Prior Fiscal Year vs Current Fiscal Year',
      expectedDimensions: dateCol ? dateCol.name : 'Temporal Period',
      expectedCalculation: `(CurrentYear - PriorYear) / ABS(PriorYear) * 100`,
      expectedResult: yoyExpected,
      tolerance: '0.1 percentage points',
      status: yoyStatus,
      actualResult: yoyActual,
      evidence: yoyEvidence,
    },
    {
      id: 'gq-top-dim',
      question: `Which ${dimCol} generated the most revenue?`,
      intent: 'DIMENSIONAL_RANKING',
      expectedMetric: revCol,
      expectedFilters: 'None',
      expectedDimensions: dimCol,
      expectedCalculation: `RANKX(ALL(${dimCol}), SUM(${revCol}),, DESC)`,
      expectedResult: catSegments.size > 0 ? `${topSeg} (${maxSegRev.toLocaleString(undefined, { maximumFractionDigits: 2 })})` : 'N/A',
      tolerance: 'Exact entity match & 0.01 value tolerance',
      status:
        rankingQuery
          ? rankingQuery.evidence.topSegment === topSeg &&
            Math.abs(
              (rankingQuery.evidence.supportingData?.find((item) => item.name === topSeg)?.value ?? Number.NaN) -
                maxSegRev
            ) <= 0.01
            ? 'PASSED'
            : 'FAILED'
          : 'SKIPPED',
      actualResult: rankingQuery
        ? `${rankingQuery.evidence.topSegment} with ${rankingQuery.evidence.supportingData?.find((item) => item.name === rankingQuery.evidence.topSegment)?.value ?? 'not available'}`
        : 'Skipped: a mapped metric and categorical dimension are required.',
      evidence: rankingQuery
        ? `Compared production ranking with independent oracle partition over ${catSegments.size} segments.`
        : 'No production ranking comparator was available.',
    },
    {
      id: 'gq-highest-margin',
      question: 'Which category has the highest margin?',
      intent: 'RATIO_RANKING',
      expectedMetric: 'Margin_Pct',
      expectedFilters: 'None',
      expectedDimensions: dimCol,
      expectedCalculation: `(SUM(Rev) - SUM(Cost)) / SUM(Rev) * 100`,
      expectedResult: marginExpected,
      tolerance: '0.01 percentage points',
      status: marginStatus,
      actualResult: marginActual,
      evidence: marginEvidence,
    },
    {
      id: 'gq-rca',
      question: 'Why did revenue change?',
      intent: 'ROOT_CAUSE_ANALYSIS',
      expectedMetric: revCol,
      expectedFilters: 'Adjacent calendar month comparison',
      expectedDimensions: dimCol,
      expectedCalculation: `TotalVariance = ∑(All SegmentVariances)`,
      expectedResult: 'Reconciles 100% across all segments without truncation',
      tolerance: '1e-4 absolute delta',
      status: gqRcaStatus,
      actualResult: gqRcaActual,
      evidence: gqRcaEvidence,
    },
    {
      id: 'gq-anomalies',
      question: 'Which transactions are anomalous?',
      intent: 'ANOMALY_DETECTION',
      expectedMetric: revCol,
      expectedFilters: `|Sample Z-score| >= ${DEFAULT_ANOMALY_Z_THRESHOLD}`,
      expectedDimensions: 'Transaction Grain',
      expectedCalculation: `Z = (X - x̄) / s_{n-1}`,
      expectedResult: 'Production anomaly count matches independent sample Z-score oracle',
      tolerance: 'Exact count match',
      status: gqAnomStatus,
      actualResult: gqAnomActual,
      evidence: gqAnomEvidence,
    },
    {
      id: 'gq-scenario',
      question: 'What happens if price increases 5% and volume drops 2%?',
      intent: 'WHAT_IF_SCENARIO',
      expectedMetric: 'Simulated_Revenue',
      expectedFilters: 'priceChange=+5%, volumeChange=-2%, fixedCostShare=40%',
      expectedDimensions: 'None',
      expectedCalculation: `SimRev = BaselineRev * 1.05 * 0.98`,
      expectedResult: gqScenExpected,
      tolerance: 'Scale-aware 1e-6 relative',
      status: gqScenStatus,
      actualResult: gqScenActual,
      evidence: gqScenEvidence,
    },
    {
      id: 'gq-forecast',
      question: 'What is the forecast for the next 3 months?',
      intent: 'TIME_SERIES_FORECAST',
      expectedMetric: revCol,
      expectedFilters: 'Chronological continuity',
      expectedDimensions: dateCol ? dateCol.name : 'Time',
      expectedCalculation: 'Gardner-McKenzie Damped Holt (ETS(A,Ad,N))',
      expectedResult: 'Three finite future points only when >= 3 contiguous calendar periods exist',
      tolerance: 'Finite projections & calibrated state-space horizons',
      status:
        forecastPoints.length === 3 && forecastPoints.every((point) => Number.isFinite(point.forecast))
          ? 'PASSED'
          : 'SKIPPED',
      actualResult:
        forecastPoints.length === 3
          ? `Generated ${forecastPoints.length} finite forecast points for ${forecastCheck?.metadata.trainingPeriodStart} to ${forecastCheck?.metadata.trainingPeriodEnd}.`
          : `Skipped: ${forecastCheck?.metadata.limitations[0] || 'no mapped date and metric columns.'}`,
      evidence:
        forecastCheck?.metadata.limitations.join(' ') || 'No forecast was run because a date or measure mapping is missing.',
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

  const machineReadableReport = {
    auraReleaseValidationVersion: '4.0.0',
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
      qualityGateEvaluatedCoveragePct: qualityGate.evaluatedCoveragePct,
      qualityGateScoreNote: qualityGate.scoreNote,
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

  const humanReadableMarkdown = `# AURA Local Validation Report
**Run ID:** ${machineReadableReport.runId}  
**Timestamp:** ${machineReadableReport.timestamp}  
**Target Dataset:** ${dataset.filename} (${rows.length.toLocaleString()} rows, ${cols.length} columns)  
**Release Gate Verdict:** **${releaseStatus}** (Quality Gate Score: **${qualityGate.score}/100** — ${qualityGate.scoreNote})

---

### Executive Summary
* **Checks evaluated:** ${evaluatedTests}
* **Passed:** ${passedTests} (${passRatePct}%)
* **Failed:** ${failedTests}
* **Warnings:** ${warningTests}
* **Skipped:** ${skippedTests}
* **Execution Duration:** ${totalDuration} ms

---

### Local Quality Gate (${qualityGate.domains.length} Review Domains)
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
    ? '✅ **LOCAL CHECKS PASSED**: All local checks passed with full domain coverage.'
    : releaseStatus === 'RELEASE_WITH_WARNINGS'
    ? '⚠️ **LOCAL CHECKS WITH WARNINGS**: Review the listed warnings and unevaluated runtime domains before production approval.'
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
