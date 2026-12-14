import { z } from 'zod';
import type {
  AnalyticalTestResult,
  AnomalyItem,
  ColumnProfile,
  DataContractRule,
  DataQualityIssue,
  DatasetState,
  DataTrustScore,
  DomainDetectionResult,
  ExecutiveBriefing,
  MetricKPI,
  ModelValidationIssue,
  PiiFinding,
  RawRow,
  SemanticMetric,
  StarSchemaModel,
  SystemAuditLogItem,
  TransformationLogItem,
} from '../types';

/**
 * Versioned PersistedDataset contract shared between client and Express/PostgreSQL backend.
 *
 * Guarantees round-trip fidelity for both INLINE_JSON and CHUNKED_DB persistence,
 * and safely migrates legacy pre-v1 records stored in PostgreSQL before schemaVersion=1.
 */
export const PERSISTED_DATASET_SCHEMA_VERSION = 1 as const;
export const MAX_DATASET_BYTE_SIZE = 100_000_000;
export const MAX_DATASET_ROW_COUNT = 250_000;
export const MAX_WORKSPACE_STORAGE_BYTES = 500_000_000;
export const MAX_IN_MEMORY_DATASET_BYTES = 25_000_000;

export interface PersistedDatasetV1 {
  schemaVersion: typeof PERSISTED_DATASET_SCHEMA_VERSION;
  id?: string;
  filename: string;
  fileType: string;
  isMerged?: boolean;
  sourceFiles?: string[];
  sheetNames: string[];
  activeSheet: string;
  cleanedRows: RawRow[];
  columnProfiles: ColumnProfile[];
  qualityReport: DatasetState['qualityReport'];
  qualityIssues: DataQualityIssue[];
  transformationLog: TransformationLogItem[];
  model: StarSchemaModel;
  kpis: MetricKPI[];
  domain: DomainDetectionResult;
  anomalies: AnomalyItem[];
  assumptions: string[];
  briefing: ExecutiveBriefing | null;
  semanticMetrics: SemanticMetric[];
  dataContracts: DataContractRule[];
  piiFindings: PiiFinding[];
  testSuiteResults: AnalyticalTestResult[];
  systemAuditLogs: SystemAuditLogItem[];
  modelValidationIssues: ModelValidationIssue[];
  version?: string;
  trustScore?: DataTrustScore;
  savedAt: string;
}

const qualityReportSchema = z.object({
  rowCount: z.number().int().min(0),
  columnCount: z.number().int().min(0),
  duplicateRowCount: z.number().int().min(0),
  duplicateIdsCount: z.number().int().min(0),
  overallNullPct: z.number().min(0).max(100),
  criticalIssues: z.number().int().min(0),
  warnings: z.number().int().min(0),
  healthScore: z.string().max(80),
});

const starSchemaModelSchema = z.object({
  factTable: z.object({
    name: z.string(),
    grain: z.string(),
    measures: z.array(z.string()),
    keys: z.array(z.string()),
  }),
  dimensionTables: z.array(
    z.object({
      name: z.string(),
      key: z.string(),
      attributes: z.array(z.string()),
      recordsCount: z.number().int().min(0),
    })
  ),
  relationships: z.array(z.record(z.string(), z.unknown())),
  dateHierarchy: z.array(z.string()),
});

const domainSchema = z.object({
  inferredDomain: z.string(),
  confidence: z.number(),
  justification: z.string(),
  suggestedKpis: z.array(z.string()),
});

/**
 * Zod request schema for POST /api/v1/datasets.
 * Preserves every DatasetState field required by isRestorableDataset() while stripping unknown keys
 * and enforcing aggregate row and byte ceilings.
 */
export const saveDatasetRequestSchema = z.object({
  schemaVersion: z.literal(PERSISTED_DATASET_SCHEMA_VERSION).optional().default(PERSISTED_DATASET_SCHEMA_VERSION),
  id: z.string().trim().min(1).max(120).optional(),
  workspaceId: z.string().trim().min(1).max(120).optional(),
  filename: z.string().trim().min(1).max(180),
  fileType: z.string().trim().max(40).optional(),
  isMerged: z.boolean().optional(),
  sourceFiles: z.array(z.string().max(200)).max(50).optional(),
  sheetNames: z.array(z.string().max(120)).max(50).optional(),
  activeSheet: z.string().max(120).optional(),
  cleanedRows: z.array(z.record(z.string(), z.unknown())).max(MAX_DATASET_ROW_COUNT).optional().default([]),
  columnProfiles: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  storageMode: z.enum(['INLINE_JSON', 'CHUNKED_DB']).optional().default('INLINE_JSON'),
  totalRowCount: z.number().int().min(0).max(MAX_DATASET_ROW_COUNT).optional(),
  chunkCount: z.number().int().min(0).max(500).optional().default(0),
  expectedByteSize: z.number().int().min(0).max(MAX_DATASET_BYTE_SIZE).optional().default(0),
  checksum: z.string().trim().max(128).optional().nullable(),
  // Required analytical state
  qualityReport: qualityReportSchema.optional(),
  qualityIssues: z.array(z.record(z.string(), z.unknown())).max(1000).optional().default([]),
  transformationLog: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  model: starSchemaModelSchema.optional(),
  kpis: z.array(z.record(z.string(), z.unknown())).max(200).optional().default([]),
  domain: domainSchema.optional(),
  anomalies: z.array(z.record(z.string(), z.unknown())).max(1000).optional().default([]),
  assumptions: z.array(z.string().max(600)).max(200).optional().default([]),
  briefing: z.record(z.string(), z.unknown()).nullable().optional(),
  // Enterprise analytical artifacts
  semanticMetrics: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  dataContracts: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  piiFindings: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  testSuiteResults: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  systemAuditLogs: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  modelValidationIssues: z.array(z.record(z.string(), z.unknown())).max(500).optional().default([]),
  version: z.string().max(80).optional(),
  trustScore: z.record(z.string(), z.unknown()).optional(),
  savedAt: z.string().max(80).optional(),
});

export type SaveDatasetRequestInput = z.infer<typeof saveDatasetRequestSchema>;

function inferFileTypeFromFilename(filename: string): string {
  if (/\.csv(?:$|\s)/i.test(filename)) return 'CSV';
  if (/\.tsv(?:$|\s)/i.test(filename)) return 'TSV';
  if (/\.json(?:$|\s)/i.test(filename)) return 'JSON';
  if (/\.xlsx?(?:$|\s)/i.test(filename)) return 'EXCEL';
  return 'UNKNOWN';
}

function buildFallbackQualityReport(
  rowCount: number,
  columnProfiles: ColumnProfile[],
  qualityIssues: DataQualityIssue[]
): DatasetState['qualityReport'] {
  const avgNullPct =
    columnProfiles.length > 0
      ? Number(
          (
            columnProfiles.reduce((sum, col) => sum + (Number(col.nullPercentage) || 0), 0) /
            columnProfiles.length
          ).toFixed(2)
        )
      : 0;
  const criticalIssues = qualityIssues.filter((i) => i.severity === 'CRITICAL').length;
  const warnings = qualityIssues.filter((i) => i.severity === 'WARNING').length;
  return {
    rowCount,
    columnCount: columnProfiles.length,
    duplicateRowCount: 0,
    duplicateIdsCount: 0,
    overallNullPct: avgNullPct,
    criticalIssues,
    warnings,
    healthScore: criticalIssues > 0 ? 'NEEDS_REVIEW' : warnings > 0 ? 'GOOD' : 'EXCELLENT',
  };
}

function buildFallbackStarSchema(filename: string, columnProfiles: ColumnProfile[]): StarSchemaModel {
  const measures = columnProfiles
    .filter((c) => c.inferredType === 'number' || c.semanticCategory === 'MEASURE')
    .map((c) => c.name);
  const keys = columnProfiles
    .filter((c) => c.isPrimaryKeyCandidate || c.semanticCategory === 'ID')
    .map((c) => c.name);
  const baseName = filename.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9]+/g, '_') || 'Dataset';
  return {
    factTable: {
      name: `Fact_${baseName}`,
      grain: 'One row per source record',
      measures,
      keys,
    },
    dimensionTables: [],
    relationships: [],
    dateHierarchy: [],
  };
}

function buildFallbackDomain(): DomainDetectionResult {
  return {
    inferredDomain: 'General Analytics',
    confidence: 0,
    justification: 'Restored from persisted dataset metadata.',
    suggestedKpis: [],
  };
}

/**
 * Single serializer for client uploads -> POST /api/v1/datasets.
 */
export function serializeDatasetForServer(
  dataset: DatasetState,
  options?: { omitRows?: boolean }
): PersistedDatasetV1 {
  const omitRows = Boolean(options?.omitRows);
  return {
    schemaVersion: PERSISTED_DATASET_SCHEMA_VERSION,
    id: dataset.id,
    filename: dataset.filename,
    fileType: dataset.fileType || inferFileTypeFromFilename(dataset.filename),
    isMerged: dataset.isMerged ?? false,
    sourceFiles: dataset.sourceFiles,
    sheetNames: Array.isArray(dataset.sheetNames) && dataset.sheetNames.length > 0 ? dataset.sheetNames : ['Sheet1'],
    activeSheet: dataset.activeSheet || 'Sheet1',
    cleanedRows: omitRows ? [] : Array.isArray(dataset.cleanedRows) ? dataset.cleanedRows : [],
    columnProfiles: Array.isArray(dataset.columnProfiles) ? dataset.columnProfiles : [],
    qualityReport:
      dataset.qualityReport ??
      buildFallbackQualityReport(
        Array.isArray(dataset.cleanedRows) ? dataset.cleanedRows.length : 0,
        dataset.columnProfiles || [],
        dataset.qualityIssues || []
      ),
    qualityIssues: Array.isArray(dataset.qualityIssues) ? dataset.qualityIssues : [],
    transformationLog: Array.isArray(dataset.transformationLog) ? dataset.transformationLog : [],
    model: dataset.model ?? dataset.starSchemaModel ?? buildFallbackStarSchema(dataset.filename, dataset.columnProfiles || []),
    kpis: Array.isArray(dataset.kpis) ? dataset.kpis : [],
    domain: dataset.domain ?? buildFallbackDomain(),
    anomalies: Array.isArray(dataset.anomalies) ? dataset.anomalies : [],
    assumptions: Array.isArray(dataset.assumptions) ? dataset.assumptions : [],
    briefing: dataset.briefing ?? null,
    semanticMetrics: Array.isArray(dataset.semanticMetrics) ? dataset.semanticMetrics : [],
    dataContracts: Array.isArray(dataset.dataContracts) ? dataset.dataContracts : [],
    piiFindings: Array.isArray(dataset.piiFindings) ? dataset.piiFindings : [],
    testSuiteResults: Array.isArray(dataset.testSuiteResults) ? dataset.testSuiteResults : [],
    systemAuditLogs: Array.isArray(dataset.systemAuditLogs) ? dataset.systemAuditLogs : [],
    modelValidationIssues: Array.isArray(dataset.modelValidationIssues) ? dataset.modelValidationIssues : [],
    version: dataset.version,
    trustScore: dataset.trustScore,
    savedAt: new Date().toISOString(),
  };
}

/**
 * Server-side canonical normalizer for POST /api/v1/datasets persistence into JSONB.
 */
export function buildNormalizedPersistedDataset(
  datasetId: string,
  parsed: SaveDatasetRequestInput,
  effectiveRowCount: number
): PersistedDatasetV1 {
  const profiles = parsed.columnProfiles as unknown as ColumnProfile[];
  const issues = parsed.qualityIssues as unknown as DataQualityIssue[];
  const model = (parsed.model as unknown as StarSchemaModel | undefined) ?? buildFallbackStarSchema(parsed.filename, profiles);
  const qualityReport =
    parsed.qualityReport ?? buildFallbackQualityReport(effectiveRowCount, profiles, issues);

  return {
    schemaVersion: PERSISTED_DATASET_SCHEMA_VERSION,
    id: datasetId,
    filename: parsed.filename,
    fileType: parsed.fileType || inferFileTypeFromFilename(parsed.filename),
    isMerged: parsed.isMerged ?? false,
    sourceFiles: parsed.sourceFiles,
    sheetNames: parsed.sheetNames && parsed.sheetNames.length > 0 ? parsed.sheetNames : ['Sheet1'],
    activeSheet: parsed.activeSheet || 'Sheet1',
    cleanedRows: parsed.storageMode === 'CHUNKED_DB' ? [] : (parsed.cleanedRows as RawRow[]),
    columnProfiles: profiles,
    qualityReport: {
      ...qualityReport,
      rowCount: effectiveRowCount,
      columnCount: profiles.length || qualityReport.columnCount,
    },
    qualityIssues: issues,
    transformationLog: parsed.transformationLog as unknown as TransformationLogItem[],
    model,
    kpis: parsed.kpis as unknown as MetricKPI[],
    domain: (parsed.domain as DomainDetectionResult | undefined) ?? buildFallbackDomain(),
    anomalies: parsed.anomalies as unknown as AnomalyItem[],
    assumptions: parsed.assumptions,
    briefing: (parsed.briefing as unknown as ExecutiveBriefing | null | undefined) ?? null,
    semanticMetrics: parsed.semanticMetrics as unknown as SemanticMetric[],
    dataContracts: parsed.dataContracts as unknown as DataContractRule[],
    piiFindings: parsed.piiFindings as unknown as PiiFinding[],
    testSuiteResults: parsed.testSuiteResults as unknown as AnalyticalTestResult[],
    systemAuditLogs: parsed.systemAuditLogs as unknown as SystemAuditLogItem[],
    modelValidationIssues: parsed.modelValidationIssues as unknown as ModelValidationIssue[],
    version: parsed.version,
    trustScore: parsed.trustScore as unknown as DataTrustScore | undefined,
    savedAt: parsed.savedAt || new Date().toISOString(),
  };
}

function isRowArray(rows: unknown): rows is RawRow[] {
  return (
    Array.isArray(rows) &&
    rows.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row))
  );
}

/**
 * Validates that a restored object satisfies every invariant required by the AURA workspace UI.
 */
export function isRestorableDataset(value: unknown): value is DatasetState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<DatasetState>;

  return (
    typeof candidate.filename === 'string' &&
    candidate.filename.length > 0 &&
    isRowArray(candidate.rawRows) &&
    isRowArray(candidate.cleanedRows) &&
    Array.isArray(candidate.columnProfiles) &&
    Array.isArray(candidate.qualityIssues) &&
    Array.isArray(candidate.transformationLog) &&
    Array.isArray(candidate.kpis) &&
    candidate.qualityReport !== null &&
    typeof candidate.qualityReport === 'object' &&
    candidate.model !== null &&
    typeof candidate.model === 'object' &&
    candidate.domain !== null &&
    typeof candidate.domain === 'object'
  );
}

/**
 * Single deserializer for server responses -> DatasetState.
 * Handles both v1 PersistedDataset payloads and legacy pre-v1 records already saved in PostgreSQL.
 */
export function deserializeDatasetFromServer(
  raw: unknown,
  overrides?: { id?: string; reassembledRows?: RawRow[] }
): DatasetState | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const src = raw as Record<string, unknown>;

  const filename = typeof src.filename === 'string' ? src.filename.trim() : '';
  if (!filename) return null;

  const cleanedRows = isRowArray(overrides?.reassembledRows)
    ? overrides.reassembledRows
    : isRowArray(src.cleanedRows)
      ? src.cleanedRows
      : [];

  const rawRows = isRowArray(src.rawRows) && src.rawRows.length > 0 ? src.rawRows : cleanedRows;
  const columnProfiles = Array.isArray(src.columnProfiles) ? (src.columnProfiles as ColumnProfile[]) : [];
  const qualityIssues = Array.isArray(src.qualityIssues) ? (src.qualityIssues as DataQualityIssue[]) : [];

  // Legacy migration: pre-v1 stored `cleaningActions` instead of `transformationLog`
  const transformationLog = Array.isArray(src.transformationLog)
    ? (src.transformationLog as TransformationLogItem[])
    : Array.isArray(src.cleaningActions)
      ? (src.cleaningActions as TransformationLogItem[])
      : [];

  // Legacy migration: pre-v1 omitted `qualityReport`
  const qualityReport =
    src.qualityReport && typeof src.qualityReport === 'object' && !Array.isArray(src.qualityReport)
      ? {
          rowCount: Number((src.qualityReport as Record<string, unknown>).rowCount ?? cleanedRows.length),
          columnCount: Number((src.qualityReport as Record<string, unknown>).columnCount ?? columnProfiles.length),
          duplicateRowCount: Number((src.qualityReport as Record<string, unknown>).duplicateRowCount ?? 0),
          duplicateIdsCount: Number((src.qualityReport as Record<string, unknown>).duplicateIdsCount ?? 0),
          overallNullPct: Number((src.qualityReport as Record<string, unknown>).overallNullPct ?? 0),
          criticalIssues: Number((src.qualityReport as Record<string, unknown>).criticalIssues ?? 0),
          warnings: Number((src.qualityReport as Record<string, unknown>).warnings ?? 0),
          healthScore: String((src.qualityReport as Record<string, unknown>).healthScore ?? 'GOOD'),
        }
      : buildFallbackQualityReport(cleanedRows.length, columnProfiles, qualityIssues);

  // Legacy migration: pre-v1 stored `dataModel` instead of `model`
  const rawModel = src.model ?? src.starSchemaModel ?? src.dataModel;
  const model: StarSchemaModel =
    rawModel &&
    typeof rawModel === 'object' &&
    !Array.isArray(rawModel) &&
    'factTable' in rawModel
      ? {
          factTable: (rawModel as StarSchemaModel).factTable,
          dimensionTables: Array.isArray((rawModel as StarSchemaModel).dimensionTables)
            ? (rawModel as StarSchemaModel).dimensionTables
            : [],
          relationships: Array.isArray((rawModel as StarSchemaModel).relationships)
            ? (rawModel as StarSchemaModel).relationships
            : [],
          dateHierarchy: Array.isArray((rawModel as StarSchemaModel).dateHierarchy)
            ? (rawModel as StarSchemaModel).dateHierarchy
            : [],
        }
      : buildFallbackStarSchema(filename, columnProfiles);

  // Legacy migration: pre-v1 stored `domain: null` or partial domain
  const rawDomain = src.domain;
  const domain: DomainDetectionResult =
    rawDomain &&
    typeof rawDomain === 'object' &&
    !Array.isArray(rawDomain) &&
    typeof (rawDomain as Record<string, unknown>).inferredDomain === 'string'
      ? {
          inferredDomain: String((rawDomain as Record<string, unknown>).inferredDomain),
          confidence: Number((rawDomain as Record<string, unknown>).confidence ?? 0),
          justification: String((rawDomain as Record<string, unknown>).justification ?? ''),
          suggestedKpis: Array.isArray((rawDomain as Record<string, unknown>).suggestedKpis)
            ? ((rawDomain as Record<string, unknown>).suggestedKpis as string[])
            : [],
        }
      : buildFallbackDomain();

  // Legacy migration: pre-v1 stored `executiveSummary` instead of `briefing`
  const rawBriefing = src.briefing ?? src.executiveSummary ?? null;
  const briefing =
    rawBriefing && typeof rawBriefing === 'object' && !Array.isArray(rawBriefing)
      ? (rawBriefing as ExecutiveBriefing)
      : null;

  const sheetNames =
    Array.isArray(src.sheetNames) && src.sheetNames.length > 0
      ? src.sheetNames.map((s) => String(s))
      : ['Sheet1'];

  const restored: DatasetState = {
    id: overrides?.id ?? (typeof src.id === 'string' ? src.id : undefined),
    filename,
    fileType: typeof src.fileType === 'string' && src.fileType ? src.fileType : inferFileTypeFromFilename(filename),
    isMerged: Boolean(src.isMerged),
    sourceFiles: Array.isArray(src.sourceFiles) ? src.sourceFiles.map(String) : undefined,
    sheetNames,
    activeSheet: typeof src.activeSheet === 'string' && src.activeSheet ? src.activeSheet : sheetNames[0],
    rawRows,
    cleanedRows,
    columnProfiles,
    qualityReport,
    qualityIssues,
    transformationLog,
    model,
    starSchemaModel: model,
    kpis: Array.isArray(src.kpis) ? (src.kpis as MetricKPI[]) : [],
    domain,
    anomalies: Array.isArray(src.anomalies) ? (src.anomalies as AnomalyItem[]) : [],
    assumptions: Array.isArray(src.assumptions) ? src.assumptions.map(String) : [],
    briefing,
    semanticMetrics: Array.isArray(src.semanticMetrics) ? (src.semanticMetrics as SemanticMetric[]) : [],
    dataContracts: Array.isArray(src.dataContracts) ? (src.dataContracts as DataContractRule[]) : [],
    piiFindings: Array.isArray(src.piiFindings) ? (src.piiFindings as PiiFinding[]) : [],
    testSuiteResults: Array.isArray(src.testSuiteResults) ? (src.testSuiteResults as AnalyticalTestResult[]) : [],
    systemAuditLogs: Array.isArray(src.systemAuditLogs) ? (src.systemAuditLogs as SystemAuditLogItem[]) : [],
    modelValidationIssues: Array.isArray(src.modelValidationIssues)
      ? (src.modelValidationIssues as ModelValidationIssue[])
      : [],
    version: typeof src.version === 'string' ? src.version : undefined,
    trustScore:
      src.trustScore && typeof src.trustScore === 'object' && !Array.isArray(src.trustScore)
        ? (src.trustScore as DataTrustScore)
        : undefined,
  };

  return isRestorableDataset(restored) ? restored : null;
}
