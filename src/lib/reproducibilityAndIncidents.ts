import {
  DatasetState,
  DatasetVersionDiff,
  IncidentRecord,
  ReproducibilitySnapshot,
} from '../types';
import { aggregateMetricColumn } from './analyticalContract';

/**
 * AURA Reproducibility, Version Diffing, and Incident Management Engine
 */

export interface SystemHealthCheck {
  component: string;
  status: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY';
  latencyMs: number | null;
  lastChecked: string;
  details: string;
}

export interface MetricImpactReport {
  metricName: string;
  affectedDashboards: string[];
  affectedReports: string[];
  affectedAlerts: string[];
  affectedAiPrompts: string[];
  affectedForecasts: string[];
  affectedScenarios: string[];
  requiresMajorVersionBump: boolean;
}

// Runtime-local state is empty until an incident is actually recorded.
let activeIncidents: IncidentRecord[] = [];

let reproducibilityLedger: ReproducibilitySnapshot[] = [];
let snapshotSequence = 0;

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? String(value);
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(',')}}`;
}

// FNV-1a is a local change-detection fingerprint, not a cryptographic signature.
function localFingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a32-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

// ---------------------------------------------------------------------------
// 1. Reproducibility Engine (Section 19)
// ---------------------------------------------------------------------------

export function captureReproducibilitySnapshot(
  dataset: DatasetState,
  query: string,
  deterministicEvidence: any
): ReproducibilitySnapshot {
  const evidenceText = stableSerialize(deterministicEvidence);
  const datasetIdentity = {
    filename: dataset.filename,
    version: dataset.version || 'unversioned',
    rowCount: dataset.cleanedRows.length,
    columnCount: dataset.columnProfiles.length,
  };
  const snapshot: ReproducibilitySnapshot = {
    snapshotId: `snap-${Date.now().toString(36)}-${++snapshotSequence}`,
    createdAt: new Date().toISOString(),
    datasetVersion: dataset.version || 'unversioned',
    semanticModelVersion: dataset.version || 'v2.0.0',
    metricVersion: 'AURA.FORMULA_REGISTER@2.0.0',
    analysisVersion: '2.0.0',
    filters: {},
    parameters: {},
    query,
    calculationHash: localFingerprint(stableSerialize({ datasetIdentity, query, evidence: deterministicEvidence })),
    deterministicEvidence,
    aiModel: 'not-recorded',
    promptVersion: 'not-recorded',
    outputSignature: localFingerprint(evidenceText),
  };

  reproducibilityLedger.unshift(snapshot);
  if (reproducibilityLedger.length > 50) reproducibilityLedger.pop();
  return snapshot;
}

export function verifyReproducibility(snapshotId: string, currentEvidence: any): boolean {
  const found = reproducibilityLedger.find((s) => s.snapshotId === snapshotId);
  if (!found) return false;
  // Checks the current output against the recorded local fingerprint. The
  // in-memory ledger is not durable or tamper-resistant.
  return localFingerprint(stableSerialize(currentEvidence)) === found.outputSignature;
}

export function getReproducibilityLedger(): ReproducibilitySnapshot[] {
  return reproducibilityLedger;
}

// ---------------------------------------------------------------------------
// 2. Dataset Version Comparison / Diff Viewer (Section 17)
// ---------------------------------------------------------------------------

export function compareDatasetVersions(
  baseDataset: DatasetState,
  incomingDataset: DatasetState
): DatasetVersionDiff {
  const baseRows = baseDataset.cleanedRows || [];
  const currRows = incomingDataset.cleanedRows || [];
  const baseCols = baseDataset.columnProfiles || [];
  const currCols = incomingDataset.columnProfiles || [];

  const rowCountDelta = currRows.length - baseRows.length;
  const columnCountDelta = currCols.length - baseCols.length;

  const baseColNames = new Set(baseCols.map((c) => c.name));
  const currColNames = new Set(currCols.map((c) => c.name));

  const schemaChanges: { column: string; type: 'ADDED' | 'REMOVED' | 'TYPE_CHANGED'; details: string }[] = [];

  // Added columns
  currCols.forEach((c) => {
    if (!baseColNames.has(c.name)) {
      schemaChanges.push({ column: c.name, type: 'ADDED', details: `New column of type ${c.inferredType}` });
    }
  });

  // Removed columns
  baseCols.forEach((c) => {
    if (!currColNames.has(c.name)) {
      schemaChanges.push({ column: c.name, type: 'REMOVED', details: `Column removed from schema` });
    }
  });

  // Type changes & null rate drift
  const nullRateDrift: { column: string; baseNullPct: number; currentNullPct: number; deltaPct: number }[] = [];
  currCols.forEach((cc) => {
    const bc = baseCols.find((b) => b.name === cc.name);
    if (bc) {
      if (bc.inferredType !== cc.inferredType) {
        schemaChanges.push({
          column: cc.name,
          type: 'TYPE_CHANGED',
          details: `Changed from ${bc.inferredType} to ${cc.inferredType}`,
        });
      }
      const drift = cc.nullPercentage - bc.nullPercentage;
      if (Math.abs(drift) > 5) {
        nullRateDrift.push({
          column: cc.name,
          baseNullPct: bc.nullPercentage,
          currentNullPct: cc.nullPercentage,
          deltaPct: drift,
        });
      }
    }
  });

  // Metric shifts
  const metricShifts: { metric: string; baseValue: number; currentValue: number; shiftPct: number }[] = [];
  const numCol = currCols.find((c) => c.inferredType === 'number');
  if (numCol && baseColNames.has(numCol.name)) {
    const baseAgg = aggregateMetricColumn(baseRows, numCol.name, 'SUM');
    const currAgg = aggregateMetricColumn(currRows, numCol.name, 'SUM');
    if (baseAgg.value !== null && currAgg.value !== null) {
      const baseSum = baseAgg.value;
      const currSum = currAgg.value;
      const shiftPct = baseSum !== 0 ? ((currSum - baseSum) / Math.abs(baseSum)) * 100 : 0;
      metricShifts.push({
        metric: `Total ${numCol.name}`,
        baseValue: baseSum,
        currentValue: currSum,
        shiftPct,
      });
    }
  }

  const hasBreakingChanges = schemaChanges.some((sc) => sc.type === 'REMOVED' || sc.type === 'TYPE_CHANGED');
  const verdict = hasBreakingChanges ? 'BREAKING' : schemaChanges.length > 0 || nullRateDrift.length > 0 ? 'WARNING' : 'SAFE';

  return {
    baseVersion: baseDataset.version || 'unversioned',
    currentVersion: incomingDataset.version || 'unversioned',
    rowCountDelta,
    columnCountDelta,
    schemaChanges,
    nullRateDrift,
    metricShifts,
    verdict,
  };
}

// ---------------------------------------------------------------------------
// 3. Metric Regression & Impact Analyzer (Section 18)
// ---------------------------------------------------------------------------

export function analyzeMetricImpact(metricName: string): MetricImpactReport {
  return {
    metricName,
    affectedDashboards: [],
    affectedReports: [],
    affectedAlerts: [],
    affectedAiPrompts: [],
    affectedForecasts: [],
    affectedScenarios: [],
    requiresMajorVersionBump: false,
  };
}

// ---------------------------------------------------------------------------
// 4. System Health Checks & Autonomous Observability (Section 30, 31, 32)
// ---------------------------------------------------------------------------

export function runLiveSystemHealthChecks(dataset: DatasetState): SystemHealthCheck[] {
  const checks: SystemHealthCheck[] = [
    {
      component: 'Data Ingestion & Cleaning Engine',
      status: dataset.cleanedRows.length > 0 ? 'HEALTHY' : 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: `${dataset.cleanedRows.length} rows are loaded in this browser workspace.`,
    },
    {
      component: 'Semantic Modeling & Star Schema Engine',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: dataset.model?.factTable ? 'A heuristic model draft exists; relationships have not been validated.' : 'Defaulting to flat columnar view.',
    },
    {
      component: 'Metric Engine & DAX Compiler',
      status: dataset.kpis?.length ? 'HEALTHY' : 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: dataset.kpis?.length ? `${dataset.kpis.length} browser-calculated KPIs are available.` : 'No browser-calculated KPIs are available.',
    },
    {
      component: 'Root-Cause Variance Decomposition (RCA)',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: 'Root-cause analysis runs on demand; no production reconciliation health check is connected.',
    },
    {
      component: 'Dual-Pass Anomaly Isolation Engine',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: `${dataset.anomalies?.length || 0} profile anomaly finding(s); this is not a continuous anomaly monitor.`,
    },
    {
      component: 'Damped Holt-Trend Time-Series Engine',
      status: dataset.columnProfiles.some((c) => c.inferredType === 'date') ? 'HEALTHY' : 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: dataset.columnProfiles.some((c) => c.inferredType === 'date')
        ? 'Date-like columns exist; period continuity and forecast accuracy have not been validated.'
        : 'Gated: Missing valid date dimension.',
    },
    {
      component: 'What-If Linear Elasticity Simulator',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: 'Scenario calculations run locally on demand; no mutation-isolation test is connected.',
    },
    {
      component: 'AI Grounding & Numerical Claim Firewall',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: 'AI narratives require review; this browser check cannot guarantee claim accuracy.',
    },
    {
      component: 'Persistence & Version Ledger',
      status: 'DEGRADED',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: 'Dataset state and snapshots are browser-local; no server-backed immutable ledger exists.',
    },
    {
      component: 'RBAC & Tenant Isolation Gatekeeper',
      status: 'UNHEALTHY',
      latencyMs: null,
      lastChecked: new Date().toISOString(),
      details: 'Role selection is a UI preview; server-side authentication and tenant authorization are not configured.',
    },
  ];

  return checks;
}

// ---------------------------------------------------------------------------
// 5. Incident Management (Section 42 & 43)
// ---------------------------------------------------------------------------

export function getActiveIncidents(): IncidentRecord[] {
  return activeIncidents;
}

export function logAutonomousIncident(
  title: string,
  severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW',
  affectedComponent: string,
  impact: string,
  evidence: string
): IncidentRecord {
  const inc: IncidentRecord = {
    id: `inc-${(activeIncidents.length + 1).toString().padStart(3, '0')}`,
    title,
    severity,
    detectedAt: new Date().toISOString(),
    affectedComponent,
    impact,
    evidence,
    status: 'Open',
    timeline: [{ time: new Date().toISOString(), note: 'Incident detected by autonomous quality monitor.' }],
  };
  activeIncidents.unshift(inc);
  return inc;
}

export function resolveIncident(id: string, resolutionNote: string): void {
  const inc = activeIncidents.find((i) => i.id === id);
  if (inc) {
    inc.status = 'Resolved';
    inc.resolution = resolutionNote;
    inc.timeline.push({ time: new Date().toISOString(), note: `Resolved: ${resolutionNote}` });
  }
}
