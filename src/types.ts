import type { AnalyticalStatus, PopulationAccounting } from './lib/analyticalContract';

export type SemanticCategory =
  | 'ID'
  | 'DATE'
  | 'TIME'
  | 'DIMENSION'
  | 'MEASURE'
  | 'CURRENCY'
  | 'PERCENTAGE'
  | 'BOOLEAN'
  | 'CATEGORY'
  | 'LOCATION'
  | 'CUSTOMER'
  | 'PRODUCT'
  | 'STATUS'
  | 'TRANSACTION'
  | 'TEXT';

export interface ColumnStats {
  min?: number | string;
  max?: number | string;
  mean?: number;
  median?: number;
  stdDev?: number;
  sum?: number;
}

export interface ColumnProfile {
  name: string;
  originalType: string;
  inferredType: 'number' | 'string' | 'date' | 'boolean';
  nullCount: number;
  nullPercentage: number;
  uniqueCount: number;
  cardinality: 'LOW' | 'MEDIUM' | 'HIGH';
  sampleValues: (string | number | boolean)[];
  stats: ColumnStats;
  semanticCategory: SemanticCategory;
  isPrimaryKeyCandidate: boolean;
  qualityIssues: string[];
}

export type IssueSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export interface DataQualityIssue {
  id: string;
  column: string;
  type:
    | 'DUPLICATE_ROW'
    | 'DUPLICATE_ID'
    | 'WHITESPACE'
    | 'CASING'
    | 'INVALID_DATE'
    | 'NEGATIVE_MEASURE'
    | 'OUTLIER'
    | 'MIXED_TYPE'
    | 'NULL_VALUE';
  severity: IssueSeverity;
  affectedRowsCount: number;
  description: string;
  recommendation: string;
  sampleProblemValues?: any[];
}

export interface TransformationLogItem {
  id: string;
  timestamp: string;
  column: string;
  transformation: string;
  rowsAffected: number;
  reason: string;
  risk: 'Low' | 'Medium' | 'High';
  applied: boolean;
}

export interface DimensionTable {
  name: string;
  key: string;
  attributes: string[];
  recordsCount: number;
}

export interface StarSchemaRelationship {
  id: string;
  fromTable: string;
  fromColumn: string;
  toTable: string;
  toColumn: string;
  cardinality: '1:N' | 'N:1' | '1:1' | 'N:N';
  filterDirection: 'Single' | 'Both';
  isValid?: boolean;
  unmatchedKeyCount?: number;
  duplicateKeyCount?: number;
  isDangerousManyToMany?: boolean;
  validationMessage?: string;
}

export interface TableGrainInfo {
  tableName: string;
  grainDescription: string;
  rowCount: number;
  uniqueKeyCandidate: string;
  candidateKeys: string[];
  duplicateKeyCount: number;
  timeGrain?: string;
}

export interface ModelValidationIssue {
  id: string;
  type:
    | 'ORPHAN_KEYS'
    | 'DUPLICATE_DIM_KEYS'
    | 'AMBIGUOUS_RELATIONSHIP'
    | 'CIRCULAR_RELATIONSHIP'
    | 'MANY_TO_MANY_RISK'
    | 'MISSING_DATE_TABLE'
    | 'INVALID_MEASURE_AGGREGATION'
    | 'INCOMPATIBLE_DATA_TYPES'
    | 'BROKEN_RELATIONSHIP'
    | 'GRAIN_CONFLICT';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  description: string;
  remediation: string;
  affectedElements: string[];
}

export interface StarSchemaModel {
  factTable: {
    name: string;
    grain: string;
    measures: string[];
    keys: string[];
  };
  dimensionTables: DimensionTable[];
  relationships: StarSchemaRelationship[];
  dateHierarchy: string[];
}

export interface MetricKPI {
  id: string;
  name: string;
  category: string;
  value: number;
  formattedValue: string;
  previousValue?: number;
  periodChangePct?: number | null;
  trendDirection?: 'up' | 'down' | 'neutral';
  sparkline?: number[];
  formula: string;
  description: string;
  unit?: string;
  formulaId?: string;
  formulaVersion?: string;
  analyticalStatus?: AnalyticalStatus;
  populationAccounting?: PopulationAccounting;
  limitations?: string[];
}

export interface AnomalyItem {
  id: string;
  column: string;
  rowIdx: number;
  value: number;
  expectedRange: string;
  zScore: number;
  reason: string;
  severity: 'HIGH' | 'MEDIUM';
}

export interface ExecutiveBriefing {
  aiStatus?: 'available' | 'unavailable';
  executiveSummary: string;
  performance: string;
  drivers: string[];
  risks: string[];
  opportunities: string[];
  recommendedNextSteps: string[];
  assumptionRegister: string[];
}

export interface DomainDetectionResult {
  inferredDomain: string;
  confidence: number;
  justification: string;
  suggestedKpis: string[];
}

export type RawRow = Record<string, any>;

export type PrimaryNavTab =
  | 'overview'
  | 'data'
  | 'dashboard'
  | 'copilot'
  | 'analysis-lab'
  | 'trust-center'
  | 'modeling'
  | 'sources'
  | 'administration';

export type ActiveTab =
  | PrimaryNavTab
  | 'autonomous'
  | 'quality'
  | 'model'
  | 'semantic'
  | 'metrics'
  | 'root-cause'
  | 'anomalies'
  | 'forecasting'
  | 'scenarios'
  | 'connectors'
  | 'reports'
  | 'validation'
  | 'control-center'
  | 'my-analysis'
  | 'insights'
  | 'dax-sql'
  | 'governance'
  | 'ask';

export interface SemanticMetric {
  id: string;
  name: string;
  description: string;
  formula: string;
  numerator?: string;
  denominator?: string;
  format: 'currency' | 'percentage' | 'number' | 'integer';
  aggregation: 'sum' | 'avg' | 'derived' | 'count' | 'distinct_count';
  dimensions: string[];
  owner: string;
  validationStatus: 'VALIDATED' | 'WARNING' | 'FAILED';
  sourceTable: string;
  sourceColumn: string;
  lineageId: string;
  calculatedValue?: number;
  formattedValue?: string;
  tier: 'TIER_1_CORE' | 'TIER_2_OPERATIONAL' | 'TIER_3_DIAGNOSTIC';
  dependencies?: string[];
  lastCalculatedAt?: string;
  additivity?: 'fully_additive' | 'semi_additive' | 'non_additive_ratio';
  version?: number;
  status?: 'DRAFT' | 'REVIEW' | 'GOVERNED';
  filters?: string[];
  formulaId?: string;
  formulaVersion?: string;
  analyticalStatus?: AnalyticalStatus;
  populationAccounting?: PopulationAccounting;
  percentScale?: 'ratio' | 'points';
  limitations?: string[];
}

// Phase 5: Autonomous Root-Cause Analysis
export interface RootCauseDecomposition {
  status: 'READY' | 'INSUFFICIENT_DATA' | 'INVALID_MAPPING' | 'UNSUPPORTED_METRIC';
  reason: string;
  dimension: string;
  baselinePeriod: string;
  comparisonPeriod: string;
  baselineValue: number;
  comparisonValue: number;
  varianceValue: number;
  variancePct: number | null;
  drivers: {
    segment: string;
    baselineSubValue: number;
    comparisonSubValue: number;
    varianceSubValue: number;
    contributionPct: number; // signed percentage contribution to the net change
    impact: 'POSITIVE' | 'NEGATIVE' | 'NEUTRAL';
  }[];
  primaryDriverSegment: string;
  primaryDriverContributionPct: number;
  narrativeExplanation: string;
  formulaId?: string;
  formulaVersion?: string;
  populationAccounting?: PopulationAccounting;
}

// Phase 6: Anomaly Center & Alerts
export type AnomalyStatus = 'New' | 'Investigating' | 'Confirmed' | 'Dismissed' | 'Resolved';

export interface AnomalyRecord {
  id: string;
  metric: string;
  dimension: string;
  dimensionValue: string;
  dateOrRow: string;
  expectedValue: number;
  actualValue: number;
  deviationPct: number;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  detectionMethod: 'IQR_OUTLIER' | 'Z_SCORE_SPIKE' | 'SEASONAL_RESIDUAL' | 'RATE_SHIFT';
  confidence: number;
  severityScore?: number;
  zScore?: number;
  status: AnomalyStatus;
  affectedRowCount: number;
  supportingEvidence: string;
}

export interface AlertRule {
  id: string;
  name: string;
  metric: string;
  condition: 'GREATER_THAN' | 'LESS_THAN' | 'PERCENT_DROP' | 'PERCENT_SPIKE' | 'ANOMALY_DETECTED';
  threshold: number;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  isActive: boolean;
  status: 'NOT_EVALUATED' | 'HEALTHY' | 'TRIGGERED';
  lastEvaluatedAt?: string;
  lastTriggeredAt?: string;
  triggerDetails?: string;
}

// Phase 7: Forecasting Studio
export interface ForecastDataPoint {
  date: string;
  timestamp: number;
  actual?: number;
  forecast?: number;
  lowerBound?: number;
  upperBound?: number;
  isForecast: boolean;
}

export interface ForecastModelMetadata {
  metricName: string;
  timeCol: string;
  horizonPeriods: number;
  granularity: 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';
  confidenceLevel: 80 | 90 | 95;
  seasonality: 'Additive' | 'Multiplicative' | 'None';
  modelAlgorithm: 'Holt-Winters Triple Exponential' | 'Damped Holt Trend' | 'Linear Regression with Seasonality';
  trainingPeriodStart: string;
  trainingPeriodEnd: string;
  mape: number | null; // null when MAPE is undefined (for example, all actual values are zero)
  parameters?: { alpha: number; beta: number; phi: number };
  mae?: number | null;
  rmse?: number | null;
  smape?: number | null;
  mapeValidDenominatorCount?: number;
  mapeExcludedZeroCount?: number;
  empiricalIntervalCoveragePct?: number | null;
  holdoutCount?: number;
  isPerfectFit?: boolean;
  formulaId?: string;
  formulaVersion?: string;
  assumptions: string[];
  limitations: string[];
}

// Phase 9 & 10 & 11: Data Connectors, Scheduled Refresh & Data Drift
export type ConnectorType = 'POSTGRESQL' | 'MYSQL' | 'GOOGLE_SHEETS' | 'REST_API' | 'SNOWFLAKE' | 'BIGQUERY';

export type ConnectorStatus =
  | 'NOT_IMPLEMENTED'
  | 'CONFIGURED_UNVERIFIED'
  | 'NETWORK_REACHABLE'
  | 'CONNECTED_VERIFIED'
  | 'FAILED'
  | 'TESTING'
  | 'CONFIGURATION_REQUIRED'
  | 'DISCONNECTED'
  | 'CONNECTED';

export interface DataConnectorConfig {
  id: string;
  name: string;
  type: ConnectorType;
  host?: string;
  port?: number;
  database?: string;
  endpointUrl?: string;
  username?: string;
  status: ConnectorStatus;
  lastRefreshedAt?: string;
  lastTestedAt?: string;
  lastError?: string | null;
  refreshCadence: 'MANUAL' | 'HOURLY' | 'DAILY' | 'WEEKLY';
  selectedTables: string[];
}

export interface HistoricalBaselineSnapshot {
  id: string;
  datasetName: string;
  capturedAt: string;
  rowCount: number;
  duplicateRowCount: number;
  duplicateIdsCount: number;
  columnStats: {
    name: string;
    inferredType: string;
    nullPercentage: number;
    uniqueCount: number;
  }[];
  source: 'POSTGRESQL' | 'BROWSER_LOCAL';
}

export interface DataDriftReport {
  timestamp: string;
  hasDrift: boolean;
  baselineCapturedAt: string | null;
  baselineSource: 'POSTGRESQL' | 'BROWSER_LOCAL' | 'NONE';
  schemaDriftCount: number;
  typeDriftCount: number;
  nullRateDriftCount: number;
  cardinalityDriftCount: number;
  volumeDriftPct: number;
  items: {
    column: string;
    driftType: 'SCHEMA_ADDED' | 'SCHEMA_DROPPED' | 'TYPE_CHANGED' | 'NULL_RATE_SURGE' | 'VOLUME_DROP' | 'CARDINALITY_SPIKE';
    severity: 'CRITICAL' | 'WARNING' | 'INFO';
    baselineVal: string;
    currentVal: string;
    actionRequired: string;
  }[];
}

// Phase 14: Workspaces & RBAC
export type UserRole = 'Owner' | 'Admin' | 'Editor' | 'Analyst' | 'Viewer';

export interface AuraUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarUrl?: string;
}

export interface AuraWorkspace {
  id: string;
  name: string;
  organization: string;
  activeRole: UserRole;
  datasetCount: number;
  dashboardCount: number;
  alertCount: number;
}

export interface DataContractRule {
  id: string;
  name: string;
  description: string;
  targetColumn: string;
  ruleType: 'uniqueness' | 'non_null' | 'non_negative' | 'date_validity' | 'range' | 'referential';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  status: 'PASSED' | 'FAILED' | 'WARNING';
  passedCount: number;
  failedCount: number;
  totalEvaluated: number;
  sampleOffenders?: any[];
  contractVersion: string;
}

export interface PiiFinding {
  id: string;
  column: string;
  piiType: 'EMAIL' | 'PHONE' | 'GOV_ID' | 'FINANCIAL' | 'ADDRESS' | 'NAME' | 'NONE';
  confidence: number;
  detectedCount: number;
  sampleDetected: string[];
  riskLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'SAFE';
  recommendation: string;
}

export interface AnalyticalTestResult {
  id: string;
  name: string;
  category: 'INTEGRITY' | 'MATHEMATICAL' | 'REFERENTIAL' | 'SCHEMA' | 'NULL_HANDLING';
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  details: string;
  durationMs: number;
}

export interface SystemAuditLogItem {
  id: string;
  timestamp: string;
  action: string;
  actor: string;
  role: 'Admin' | 'Data Engineer' | 'Analytics Architect' | 'Data Architect' | 'Analytics Engineer' | 'Executive' | 'System' | string;
  details: string;
  category: 'DATA' | 'GOVERNANCE' | 'QUERY' | 'EXPORT' | 'AI' | 'CONTRACT' | 'SCHEMA' | 'METRIC' | string;
  status: 'SUCCESS' | 'WARNING' | 'ALERT';
}

export type ExecutivePersona = 'CEO' | 'CFO' | 'COO' | 'SALES';

export type FunctionalDashboardType = 'STRATEGIC' | 'OPERATIONAL' | 'ANALYTICAL' | 'TACTICAL';

export type DomainDashboardType = 'AUTO' | 'FINANCIAL' | 'MARKETING' | 'HR' | 'CUSTOMER_SATISFACTION';

export interface EvidenceBlock {
  metricName: string;
  computedValue: number | null;
  formattedValue: string;
  comparisonValue?: number | null;
  deltaPct?: number | null;
  topSegment?: string;
  topSegmentSharePct?: number;
  unit?: string;
  periodLabel?: string;
  formulaId?: string;
  formulaVersion?: string;
  analyticalStatus?: AnalyticalStatus;
  confidenceLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT DATA';
  supportingData?: { name: string; value: number; sharePct?: number }[];
  methodology: string;
}

export interface DatasetState {
  id?: string;
  filename: string;
  fileType: string;
  isSyntheticDemo?: boolean;
  isMerged?: boolean;
  sourceFiles?: string[];
  sheetNames: string[];
  activeSheet: string;
  rawRows: Record<string, any>[];
  cleanedRows: Record<string, any>[];
  columnProfiles: ColumnProfile[];
  qualityReport: {
    rowCount: number;
    columnCount: number;
    duplicateRowCount: number;
    duplicateIdsCount: number;
    overallNullPct: number;
    criticalIssues: number;
    warnings: number;
    healthScore: string;
  };
  qualityIssues: DataQualityIssue[];
  transformationLog: TransformationLogItem[];
  model: StarSchemaModel;
  starSchemaModel?: StarSchemaModel;
  kpis: MetricKPI[];
  domain: DomainDetectionResult;
  anomalies: AnomalyItem[];
  assumptions: string[];
  briefing: ExecutiveBriefing | null;
  // Enterprise Enhancements
  semanticMetrics?: SemanticMetric[];
  dataContracts?: DataContractRule[];
  piiFindings?: PiiFinding[];
  testSuiteResults?: AnalyticalTestResult[];
  systemAuditLogs?: SystemAuditLogItem[];
  modelValidationIssues?: ModelValidationIssue[];
  version?: string;
  // Autonomous Operating System Enhancements
  trustScore?: DataTrustScore;
  analysisPlan?: AnalysisPlan;
  autonomousInsights?: AutonomousInsight[];
  analysisRuns?: AutonomousAnalysisRun[];
  versions?: DatasetVersion[];
  observability?: AiObservabilityMetrics;
}

// ---------------------------------------------------------------------------
// Autonomous Analyst & Enterprise Operating System Interfaces
// ---------------------------------------------------------------------------

export type HealthGateStatus = 'READY' | 'READY_WITH_WARNINGS' | 'BLOCKED';

export interface DataTrustScoreComponent {
  score: number;
  weight: number;
  details: string;
  status: 'EXCELLENT' | 'GOOD' | 'WARNING' | 'CRITICAL' | 'NOT_EVALUATED';
  evaluated?: boolean;
}

export interface DataTrustScore {
  overallScore: number; // 0 - 100
  status: 'HEALTHY' | 'MODERATE' | 'DEGRADED' | 'CRITICAL';
  healthGate: HealthGateStatus;
  breakdown: {
    completeness: DataTrustScoreComponent;
    validity: DataTrustScoreComponent;
    consistency: DataTrustScoreComponent;
    uniqueness: DataTrustScoreComponent;
    referentialIntegrity: DataTrustScoreComponent;
    freshness: DataTrustScoreComponent;
    schemaStability: DataTrustScoreComponent;
    anomalyRate: DataTrustScoreComponent;
  };
  blockingReasons: string[];
  warnings: string[];
  lastEvaluatedAt: string;
}

export interface AnalysisPlanStage {
  id: string;
  name: string;
  status: 'PLANNED' | 'EXECUTING' | 'COMPLETED' | 'SKIPPED' | 'FAILED';
  skipReason?: string;
  details?: string;
  durationMs?: number;
}

export interface AnalysisPlan {
  datasetName: string;
  detectedDomain: string;
  primaryGrain: string;
  importantMeasures: string[];
  importantDimensions: string[];
  timeField: string | null;
  stages: AnalysisPlanStage[];
  generatedAt: string;
}

export interface CanonicalAnalysisEvidence {
  sourceDataset: string;
  tables: string[];
  columns: string[];
  filters: Record<string, any>;
  metricFormula: string;
  comparisonPeriod?: string;
  calculationSteps: string[];
  rowCount: number;
  sampleRecords?: Record<string, any>[];
}

export interface CanonicalAnalysisResult {
  analysisId: string;
  datasetId: string;
  datasetVersion: string;
  operation: string;
  question: string;
  interpretation: string;
  metrics: string[];
  dimensions: string[];
  filters: Record<string, any>;
  sourceTables: string[];
  sourceColumns: string[];
  calculation: string;
  result: any;
  evidence: CanonicalAnalysisEvidence;
  assumptions: string[];
  confidence: {
    scorePct: number;
    level: 'HIGH' | 'MEDIUM' | 'LOW' | 'INSUFFICIENT_DATA';
    factors: string[];
  };
  dataFreshness: string;
  lineage: string[];
  validationStatus: 'VALIDATED' | 'WARNING' | 'FAILED';
  warnings: string[];
}

export type CausalityClassification =
  | 'Observed'
  | 'Correlated'
  | 'Contributing'
  | 'Inferred'
  | 'Causal';

export interface AutonomousInsight {
  id: string;
  type: 'Trend' | 'Change' | 'Anomaly' | 'Driver' | 'Risk' | 'Opportunity' | 'Forecast' | 'Data Quality';
  title: string;
  narrative: string;
  evidence: CanonicalAnalysisEvidence;
  magnitude: number;
  direction: 'UP' | 'DOWN' | 'STABLE' | 'VOLATILE';
  timePeriod: string;
  dimensions: string[];
  calculation: string;
  confidence: number;
  causalityClassification: CausalityClassification;
  causalityEvidence: string;
  materialityScore: number;
  isMaterial: boolean;
  source: string;
  actionLinks: { label: string; tab: ActiveTab; payload?: any }[];
}

export interface AutonomousAnalysisRun {
  runId: string;
  timestamp: string;
  datasetId: string;
  datasetVersion: string;
  durationMs: number;
  plan: AnalysisPlan;
  trustScore: DataTrustScore;
  insights: AutonomousInsight[];
  canonicalResults: CanonicalAnalysisResult[];
  validationSummary: { passed: number; warnings: number; failed: number };
  status: 'COMPLETED' | 'PARTIAL' | 'BLOCKED';
  humanOverride: { status: 'ACCEPTED' | 'REJECTED' | 'OVERRIDDEN'; note?: string };
}

export interface DatasetVersion {
  versionId: string;
  datasetId: string;
  timestamp: string;
  source: string;
  schemaHash: string;
  dataHash: string;
  rowCount: number;
  columnCount: number;
  trustScore: number;
  isLastKnownGood: boolean;
  failureReason?: string;
}

export interface AiObservabilityMetrics {
  totalRequests: number;
  totalTokens: number;
  cacheHits: number;
  fallbackCount: number;
  estimatedCostUsd: number;
  avgLatencyMs: number;
  modelPreference: string;
  groundingPassRate: number;
}

export type QualityGateVerdict = 'PASS' | 'PASS_WITH_WARNINGS' | 'BLOCKED';

export type QualityGateDomainCategory =
  | 'DATASET_QUALITY'
  | 'ANALYTICAL_VALIDATION'
  | 'PLATFORM_READINESS';

export interface QualityGateDomainResult {
  domain: string;
  category?: QualityGateDomainCategory;
  status: 'PASS' | 'WARNING' | 'BLOCKED' | 'NOT_EVALUATED' | 'NOT_IMPLEMENTED';
  score: number;
  summary: string;
  issues: string[];
}

export interface ProductionQualityGateEvaluation {
  status: QualityGateVerdict;
  releaseReady: boolean;
  score: number;
  evaluatedAt: string;
  evaluatedCount?: number;
  unevaluatedCount?: number;
  evaluatedCoveragePct?: number;
  scoreNote?: string;
  domains: QualityGateDomainResult[];
  blockers: string[];
  warnings: string[];
}

export interface DetailedValidationItem {
  validationId: string;
  stage: string;
  status: 'PASSED' | 'WARNING' | 'FAILED' | 'BLOCKED';
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
  test: string;
  expected: string;
  actual: string;
  evidence: string;
  durationMs: number;
  remediation?: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  detectedAt: string;
  affectedComponent: string;
  impact: string;
  evidence: string;
  status: 'Open' | 'Investigating' | 'Mitigated' | 'Resolved';
  timeline: { time: string; note: string }[];
  resolution?: string;
}

export interface ReproducibilitySnapshot {
  snapshotId: string;
  createdAt: string;
  datasetVersion: string;
  semanticModelVersion: string;
  metricVersion: string;
  analysisVersion: string;
  filters: Record<string, any>;
  parameters: Record<string, any>;
  query: string;
  calculationHash: string;
  deterministicEvidence: Record<string, any>;
  aiModel: string;
  promptVersion: string;
  outputSignature: string;
}

export interface DatasetVersionDiff {
  baseVersion: string;
  currentVersion: string;
  rowCountDelta: number;
  columnCountDelta: number;
  schemaChanges: { column: string; type: 'ADDED' | 'REMOVED' | 'TYPE_CHANGED'; details: string }[];
  nullRateDrift: { column: string; baseNullPct: number; currentNullPct: number; deltaPct: number }[];
  metricShifts: { metric: string; baseValue: number; currentValue: number; shiftPct: number }[];
  verdict: 'SAFE' | 'WARNING' | 'BREAKING';
}

// ============================================================================
// ENTERPRISE PRODUCTION PLATFORM ENTITIES (Sections 1-88)
// ============================================================================

export interface EnterpriseOrganization {
  id: string;
  name: string;
  slug: string;
  tier: 'FREE' | 'PROFESSIONAL' | 'BUSINESS' | 'ENTERPRISE';
  createdAt: string;
  allowedDomains: string[];
  ssoConfig?: {
    enabled: boolean;
    provider: 'ENTRA_ID' | 'GOOGLE_WORKSPACE' | 'SAML' | 'OIDC';
    domain: string;
    clientId: string;
  };
  securityPolicy: {
    enforceMfa: boolean;
    sessionTimeoutMinutes: number;
    exportRestricted: boolean;
    ipAllowlist: string[];
    piiFieldMasking: boolean;
  };
}

export interface EnterpriseWorkspaceEntity {
  id: string;
  orgId: string;
  name: string;
  slug: string;
  description: string;
  createdAt: string;
  createdBy: string;
  datasetCount: number;
  dashboardCount: number;
  reportCount: number;
  memberCount: number;
}

export interface EnterpriseUser {
  id: string;
  orgId: string;
  name: string;
  email: string;
  role: UserRole;
  department: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  lastActive: string;
  mfaEnabled: boolean;
  workspaces: { workspaceId: string; role: UserRole }[];
}

export interface EnterpriseMembershipInvitation {
  id: string;
  orgId: string;
  workspaceId: string;
  email: string;
  role: UserRole;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
  token: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
}

export interface RefreshJobRecord {
  id: string;
  orgId: string;
  workspaceId: string;
  datasetId: string;
  connectorId: string;
  connectorName: string;
  cadence: 'HOURLY' | 'DAILY' | 'WEEKLY' | 'CRON' | 'MANUAL';
  cronExpression?: string;
  lastRunAt?: string;
  nextRunAt?: string;
  lastDurationMs?: number;
  status: 'IDLE' | 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  lastError?: string;
  retryCount: number;
  maxRetries: number;
  lastPromotedVersionId?: string;
}

export interface BackgroundJob {
  id: string;
  orgId: string;
  workspaceId: string;
  jobType: 'DATASET_REFRESH' | 'AI_AUTONOMOUS_RUN' | 'QUALITY_GATE_SUITE' | 'REPORT_GENERATION' | 'DATASET_PROFILING' | 'EXPORT_PIPELINE';
  status: 'queued' | 'running' | 'paused' | 'retrying' | 'completed' | 'failed' | 'cancelled';
  progressPct: number;
  payload: Record<string, any>;
  result?: Record<string, any>;
  error?: string;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  retryCount: number;
  maxRetries: number;
  cancellable: boolean;
}

export interface EnterpriseNotification {
  id: string;
  orgId: string;
  workspaceId: string;
  userId?: string; // null means workspace broadcast
  category: 'DATA' | 'AI' | 'SECURITY' | 'REPORTS' | 'ALERTS' | 'SYSTEM' | 'COLLABORATION';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  linkTab?: ActiveTab;
  actionPayload?: Record<string, any>;
}

export interface EnterpriseComment {
  id: string;
  orgId: string;
  workspaceId: string;
  targetType: 'DATASET' | 'METRIC' | 'DASHBOARD' | 'INSIGHT' | 'ANOMALY' | 'INCIDENT';
  targetId: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt: string;
  resolved: boolean;
}

export interface SavedInsightBookmark {
  id: string;
  orgId: string;
  workspaceId: string;
  userId: string;
  title: string;
  type: 'INSIGHT' | 'METRIC' | 'DASHBOARD_STATE' | 'QUESTION' | 'SCENARIO' | 'FORECAST';
  preview: string;
  createdAt: string;
  targetTab: ActiveTab;
  payload: Record<string, any>;
}

export interface EnterpriseReport {
  id: string;
  orgId: string;
  workspaceId: string;
  title: string;
  datasetId: string;
  version: number;
  status: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'PUBLISHED' | 'ARCHIVED';
  schedule?: {
    frequency: 'WEEKLY' | 'MONTHLY' | 'NONE';
    recipients: string[];
    cron: string;
  };
  summary: string;
  kpis: { name: string; value: string; status: string }[];
  markdownContent: string;
  createdBy: string;
  approvedBy?: string;
  publishedAt?: string;
  createdAt: string;
}

export interface EnterpriseWebhook {
  id: string;
  orgId: string;
  workspaceId: string;
  name: string;
  targetUrl: string;
  secret: string;
  events: ('DATASET_REFRESH' | 'ALERT_TRIGGERED' | 'ANOMALY_DETECTED' | 'VALIDATION_FAILED' | 'REPORT_READY' | 'INCIDENT_OPENED')[];
  enabled: boolean;
  deliveryCount: number;
  lastStatus?: 'SUCCESS' | 'FAILED';
  lastDeliveryAt?: string;
}

export interface EnterpriseAuditLog {
  id: string;
  orgId: string;
  workspaceId: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  ipAddress: string;
  category: 'DATA' | 'GOVERNANCE' | 'SECURITY' | 'RBAC' | 'QUERY' | 'EXPORT' | 'AI' | 'CONNECTOR';
  status: 'SUCCESS' | 'WARNING' | 'ALERT' | 'BLOCKED';
  timestamp: string;
}

export interface EnterpriseSystemHealth {
  database: { status: 'HEALTHY' | 'DEGRADED' | 'DOWN'; latencyMs: number; poolUsed: number; poolTotal: number };
  queue: { status: 'HEALTHY' | 'DEGRADED' | 'DOWN'; activeWorkers: number; queuedJobs: number };
  objectStorage: { status: 'HEALTHY' | 'DEGRADED' | 'DOWN'; readWriteLatencyMs: number };
  aiEngine: { status: 'HEALTHY' | 'DEGRADED' | 'DOWN'; provider: string; quotaRemainingPct: number };
  connectors: { status: 'HEALTHY' | 'DEGRADED'; activeConnections: number; failedRecent: number };
  timestamp: string;
}


