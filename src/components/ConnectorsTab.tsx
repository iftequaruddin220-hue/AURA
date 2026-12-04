import React, { useState, useEffect, useCallback } from 'react';
import {
  Database,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Plus,
  X,
  Camera,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import {
  DatasetState,
  DataConnectorConfig,
  DataDriftReport,
  ConnectorType,
  HistoricalBaselineSnapshot,
} from '../types';
import {
  getDefaultConnectors,
  computeDataDrift,
  createBaselineSnapshot,
  isConnectorTypeImplemented,
} from '../lib/connectorEngine';
import { useAuth } from '../contexts/AuthContext';
import { getJson, postJson } from '../lib/apiClient';
import { persistItem, retrieveItem } from '../lib/storageEngine';

interface ConnectorsTabProps {
  dataset: DatasetState;
}

interface ServerConnectorRecord {
  id: string;
  name: string;
  type: ConnectorType;
  host?: string | null;
  port?: number | null;
  databaseName?: string | null;
  endpointUrl?: string | null;
  status: DataConnectorConfig['status'];
  refreshCadence: DataConnectorConfig['refreshCadence'];
  lastTestedAt?: string | null;
  lastError?: string | null;
}

interface ServerBaselineRecord {
  id: string;
  datasetName: string;
  rowCount: number;
  duplicateRowCount: number;
  duplicateIdsCount: number;
  columnStatsJson: HistoricalBaselineSnapshot['columnStats'];
  capturedAt: string;
}

function mapServerConnector(record: ServerConnectorRecord): DataConnectorConfig {
  return {
    id: record.id,
    name: record.name,
    type: record.type,
    host: record.host || '',
    port: record.port || undefined,
    database: record.databaseName || '',
    endpointUrl: record.endpointUrl || '',
    status: record.status,
    refreshCadence: record.refreshCadence,
    lastTestedAt: record.lastTestedAt || undefined,
    lastError: record.lastError || null,
    selectedTables: [],
  };
}

export const ConnectorsTab: React.FC<ConnectorsTabProps> = ({ dataset }) => {
  const { isAuthenticated, getIdToken, activeWorkspaceId, signInWithGoogle } = useAuth();
  const [activeSubTab, setActiveSubTab] = useState<'connectors' | 'refresh' | 'drift'>('connectors');
  const [connectors, setConnectors] = useState<DataConnectorConfig[]>(getDefaultConnectors());
  const [baseline, setBaseline] = useState<HistoricalBaselineSnapshot | null>(null);
  const [driftReport, setDriftReport] = useState<DataDriftReport>(() =>
    computeDataDrift(
      dataset.columnProfiles,
      dataset.qualityReport.rowCount,
      dataset.qualityReport.duplicateRowCount,
      dataset.qualityReport.duplicateIdsCount,
      null
    )
  );

  const [showAddModal, setShowAddModal] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [savingConnector, setSavingConnector] = useState(false);
  const [capturingBaseline, setCapturingBaseline] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [newConn, setNewConn] = useState<{
    name: string;
    type: ConnectorType;
    host: string;
    port: number;
    database: string;
    endpointUrl: string;
    refreshCadence: DataConnectorConfig['refreshCadence'];
  }>({
    name: '',
    type: 'REST_API',
    host: '',
    port: 5432,
    database: '',
    endpointUrl: '',
    refreshCadence: 'MANUAL',
  });

  // Load saved connectors and historical baseline from PostgreSQL (when authenticated) or local IndexedDB
  const loadConnectorsAndBaseline = useCallback(async () => {
    if (isAuthenticated) {
      const token = await getIdToken();
      if (token) {
        try {
          const [connRes, baseRes] = await Promise.all([
            getJson<{ connectors: ServerConnectorRecord[] }>('/api/v1/connectors', { token }),
            getJson<{ baselines: ServerBaselineRecord[] }>(
              `/api/v1/baselines?datasetName=${encodeURIComponent(dataset.filename)}`,
              { token }
            ),
          ]);
          const serverConnectors = (connRes.connectors || []).map(mapServerConnector);
          setConnectors(serverConnectors.length > 0 ? serverConnectors : getDefaultConnectors());

          const latest = baseRes.baselines?.[0];
          if (latest) {
            const snap: HistoricalBaselineSnapshot = {
              id: latest.id,
              datasetName: latest.datasetName,
              capturedAt: latest.capturedAt,
              rowCount: latest.rowCount,
              duplicateRowCount: latest.duplicateRowCount,
              duplicateIdsCount: latest.duplicateIdsCount,
              columnStats: Array.isArray(latest.columnStatsJson) ? latest.columnStatsJson : [],
              source: 'POSTGRESQL',
            };
            setBaseline(snap);
            return;
          }
        } catch (err) {
          console.warn('Could not load server connectors/baselines:', err);
        }
      }
    }

    // Signed-out fallback: check for explicitly captured browser-local baseline
    const localSnap = await retrieveItem<HistoricalBaselineSnapshot>(`baseline_v1_${dataset.filename}`);
    setBaseline(localSnap);
  }, [dataset.filename, isAuthenticated, getIdToken]);

  useEffect(() => {
    void loadConnectorsAndBaseline();
  }, [loadConnectorsAndBaseline]);

  useEffect(() => {
    setDriftReport(
      computeDataDrift(
        dataset.columnProfiles,
        dataset.qualityReport.rowCount,
        dataset.qualityReport.duplicateRowCount,
        dataset.qualityReport.duplicateIdsCount,
        baseline
      )
    );
  }, [dataset, baseline]);

  const handleTestConnector = async (conn: DataConnectorConfig) => {
    setActionFeedback(null);

    if (!isConnectorTypeImplemented(conn.type)) {
      setActionFeedback({
        type: 'info',
        message: `${conn.type} is not implemented in this version. Only REST_API (HTTPS) and PostgreSQL TCP probes are supported.`,
      });
      return;
    }

    if (!isAuthenticated) {
      setActionFeedback({
        type: 'info',
        message: 'Sign in with Google to save connectors and run verified server-side connectivity probes.',
      });
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    setTestingId(conn.id);
    try {
      const response = await postJson<{
        connector: ServerConnectorRecord;
        probe: { status: DataConnectorConfig['status']; latencyMs: number | null; message: string };
      }>(`/api/v1/connectors/${encodeURIComponent(conn.id)}/test`, {}, { token });

      const updated = mapServerConnector(response.connector);
      setConnectors((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setActionFeedback({
        type:
          response.probe.status === 'NETWORK_REACHABLE' || response.probe.status === 'CONNECTED_VERIFIED'
            ? 'success'
            : 'error',
        message: `${conn.name}: ${response.probe.message}${
          response.probe.latencyMs !== null ? ` (${response.probe.latencyMs}ms)` : ''
        }`,
      });
    } catch (error) {
      setActionFeedback({
        type: 'error',
        message:
          error instanceof Error
            ? error.message
            : 'Connectivity test failed. Ensure this connector is saved in your workspace first.',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConn.name.trim()) return;
    setActionFeedback(null);

    if (!isAuthenticated) {
      setActionFeedback({
        type: 'info',
        message: 'Sign in with Google to save and test external connectors in your workspace database.',
      });
      return;
    }

    const token = await getIdToken();
    if (!token) return;

    setSavingConnector(true);
    try {
      const res = await postJson<{ connector: ServerConnectorRecord }>(
        '/api/v1/connectors',
        {
          workspaceId: activeWorkspaceId || undefined,
          name: newConn.name.trim(),
          type: newConn.type,
          host: newConn.host.trim(),
          port: Number(newConn.port) || undefined,
          databaseName: newConn.database.trim(),
          endpointUrl: newConn.endpointUrl.trim(),
          refreshCadence: newConn.refreshCadence,
        },
        { token }
      );

      const created = mapServerConnector(res.connector);
      setConnectors((prev) => [created, ...prev.filter((c) => !c.id.startsWith('conn-postgres-dw') && !c.id.startsWith('conn-rest-crm') && !c.id.startsWith('conn-sheets-kpi') && !c.id.startsWith('conn-mysql-replica'))]);
      setShowAddModal(false);
      setNewConn({
        name: '',
        type: 'REST_API',
        host: '',
        port: 5432,
        database: '',
        endpointUrl: '',
        refreshCadence: 'MANUAL',
      });
      setActionFeedback({
        type: 'info',
        message: `Saved "${created.name}" with status ${created.status}. Click "Test Connection" to verify reachability.`,
      });
    } catch (error) {
      setActionFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to save connector configuration.',
      });
    } finally {
      setSavingConnector(false);
    }
  };

  const handleCaptureBaseline = async () => {
    setCapturingBaseline(true);
    setActionFeedback(null);
    try {
      const localSnapshot = createBaselineSnapshot(
        dataset.filename,
        dataset.columnProfiles,
        dataset.qualityReport.rowCount,
        dataset.qualityReport.duplicateRowCount,
        dataset.qualityReport.duplicateIdsCount,
        isAuthenticated ? 'POSTGRESQL' : 'BROWSER_LOCAL'
      );

      if (isAuthenticated) {
        const token = await getIdToken();
        if (token) {
          const res = await postJson<{ baseline: ServerBaselineRecord }>(
            '/api/v1/baselines',
            {
              workspaceId: activeWorkspaceId || undefined,
              datasetName: dataset.filename,
              rowCount: localSnapshot.rowCount,
              duplicateRowCount: localSnapshot.duplicateRowCount,
              duplicateIdsCount: localSnapshot.duplicateIdsCount,
              columnStats: localSnapshot.columnStats,
            },
            { token }
          );
          setBaseline({
            id: res.baseline.id,
            datasetName: res.baseline.datasetName,
            capturedAt: res.baseline.capturedAt,
            rowCount: res.baseline.rowCount,
            duplicateRowCount: res.baseline.duplicateRowCount,
            duplicateIdsCount: res.baseline.duplicateIdsCount,
            columnStats: res.baseline.columnStatsJson,
            source: 'POSTGRESQL',
          });
          setActionFeedback({
            type: 'success',
            message: `Saved historical baseline snapshot for "${dataset.filename}" to PostgreSQL. Future uploads will diff against this snapshot.`,
          });
          return;
        }
      }

      await persistItem(`baseline_v1_${dataset.filename}`, localSnapshot);
      setBaseline(localSnapshot);
      setActionFeedback({
        type: 'success',
        message: `Captured browser-local baseline snapshot for "${dataset.filename}". Sign in to persist baselines across devices.`,
      });
    } catch (error) {
      setActionFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to capture baseline snapshot.',
      });
    } finally {
      setCapturingBaseline(false);
    }
  };

  const statusBadgeStyle = (status: DataConnectorConfig['status']) => {
    switch (status) {
      case 'NETWORK_REACHABLE':
      case 'CONNECTED_VERIFIED':
        return 'bg-[#ECFDF5] text-[#065F46] border-[#A7F3D0]';
      case 'FAILED':
        return 'bg-rose-50 text-rose-800 border-rose-300';
      case 'NOT_IMPLEMENTED':
        return 'bg-[#f4f2ee] text-[#1a1a1a]/60 border-[#d2d0cc]';
      default:
        return 'bg-amber-50 text-amber-900 border-amber-300';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Data Sources &amp; Drift Monitor ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Data Connectors &amp; Real Baseline Drift
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Configure external REST API or PostgreSQL targets with server-side SSRF-protected reachability probes, and audit dataset schema/null drift against real captured historical baselines.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            {!isAuthenticated ? (
              <button
                onClick={signInWithGoogle}
                className="btn-black flex items-center space-x-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Sign In to Configure Connectors</span>
              </button>
            ) : (
              <button
                onClick={() => setShowAddModal(true)}
                className="btn-outline flex items-center space-x-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Configure New Connector</span>
              </button>
            )}
          </div>
        </div>

        {/* Sub tabs */}
        <div className="flex items-center space-x-6 mt-4 border-b border-[#e2e1de] text-xs font-mono-space">
          <button
            onClick={() => setActiveSubTab('connectors')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'connectors'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Connectors</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {connectors.length}
            </span>
          </button>
          <button
            onClick={() => setActiveSubTab('refresh')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors ${
              activeSubTab === 'refresh'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            Refresh Cadence Status
          </button>
          <button
            onClick={() => setActiveSubTab('drift')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'drift'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Data Drift Monitor</span>
            {driftReport.items.length > 0 && (
              <span className="px-1.5 py-0.2 bg-amber-100 text-amber-900 text-[10px] font-bold">
                {driftReport.items.length} Findings
              </span>
            )}
          </button>
        </div>
      </div>

      {actionFeedback && (
        <div
          role="status"
          className={`p-4 border text-xs font-mono-space flex items-center justify-between ${
            actionFeedback.type === 'success'
              ? 'bg-[#248a3d]/10 border-[#248a3d] text-[#1a1a1a]'
              : actionFeedback.type === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : 'bg-amber-50 border-amber-300 text-amber-950'
          }`}
        >
          <span>{actionFeedback.message}</span>
          <button
            onClick={() => setActionFeedback(null)}
            className="underline font-bold ml-4 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* VIEW 1: Connectors Grid */}
      {activeSubTab === 'connectors' && (
        <div className="space-y-4">
          <div className="p-3 bg-[#f8f7f4] border border-[#e2e1de] text-xs font-mono-space text-[#1a1a1a]/75">
            Connectors are never marked connected until a real server-side probe succeeds. Private/loopback IPs and cloud metadata hosts are blocked (SSRF protection). Unsupported adapters are explicitly marked <strong className="text-[#1a1a1a]">NOT_IMPLEMENTED</strong>.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {connectors.map((conn) => {
              const implemented = isConnectorTypeImplemented(conn.type);
              const isTemplate = conn.id.startsWith('conn-postgres-dw') || conn.id.startsWith('conn-rest-crm') || conn.id.startsWith('conn-sheets-kpi') || conn.id.startsWith('conn-mysql-replica');
              return (
                <div key={conn.id} className="bg-white border border-[#1a1a1a] p-6 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
                    <div className="flex items-center space-x-2">
                      <Database className="w-4 h-4 text-[#1a1a1a]" />
                      <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{conn.name}</span>
                    </div>
                    <span className={`tag text-[10px] ${statusBadgeStyle(conn.status)}`}>
                      {conn.status}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs font-mono-space">
                    <div className="flex justify-between">
                      <span className="text-[#1a1a1a]/50">Adapter:</span>
                      <span className="font-bold text-[#1a1a1a]">{conn.type}</span>
                    </div>
                    <div className="flex justify-between truncate">
                      <span className="text-[#1a1a1a]/50">Target / Endpoint:</span>
                      <span className="text-[#1a1a1a] truncate max-w-[240px]">
                        {conn.endpointUrl || conn.host || conn.database || 'Not configured'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#1a1a1a]/50">Cadence:</span>
                      <span className="text-[#1a1a1a] font-bold">{conn.refreshCadence}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#1a1a1a]/50">Last Verified Probe:</span>
                      <span className="text-[#1a1a1a]/70">
                        {conn.lastTestedAt ? new Date(conn.lastTestedAt).toLocaleString() : 'Never verified'}
                      </span>
                    </div>
                  </div>

                  {conn.lastError && (
                    <div className="p-2.5 bg-[#fcfbf9] border border-[#e2e1de] text-[11px] font-mono-space text-[#1a1a1a]/70 flex items-start space-x-2">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                      <span>{conn.lastError}</span>
                    </div>
                  )}

                  <div className="pt-3 border-t border-[#e2e1de] flex items-center justify-between">
                    <span className="text-[11px] font-mono-space text-[#1a1a1a]/50">
                      {!implemented
                        ? 'Adapter unavailable'
                        : isTemplate
                        ? 'Template — add a saved connector to probe'
                        : 'Saved in workspace'}
                    </span>
                    <button
                      onClick={() => handleTestConnector(conn)}
                      disabled={!implemented || isTemplate || testingId === conn.id}
                      className="btn-outline text-xs flex items-center space-x-1 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingId === conn.id ? 'animate-spin' : ''}`} />
                      <span>
                        {!implemented
                          ? 'Not Implemented'
                          : testingId === conn.id
                          ? 'Probing...'
                          : 'Test Connection'}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 2: Scheduled Refresh Manager */}
      {activeSubTab === 'refresh' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="pb-3 border-b border-[#e2e1de]">
            <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
              Scheduled Refresh Runtime Status
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
              Background cron execution requires a dedicated external worker/scheduler service. Currently, connectors support on-demand verification probes only; automated unattended ingestion runs are not active.
            </p>
          </div>

          <div className="space-y-3 font-mono-space text-xs">
            {connectors.map((c) => (
              <div key={c.id} className="p-4 bg-[#fcfbf9] border border-[#e2e1de] flex items-center justify-between gap-4">
                <div>
                  <div className="font-bold text-[#1a1a1a]">{c.name}</div>
                  <span className="text-[11px] text-[#1a1a1a]/60">
                    Configured Cadence: {c.refreshCadence} &bull; Status: {c.status}
                  </span>
                </div>
                <span className={`tag text-[10px] ${statusBadgeStyle(c.status)}`}>
                  {c.status === 'NETWORK_REACHABLE' || c.status === 'CONNECTED_VERIFIED'
                    ? 'Network Reachable (Probe Only — No Sync)'
                    : 'No Automated Schedule Active'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 3: Data Drift Monitor */}
      {activeSubTab === 'drift' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
            <div>
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                Schema &amp; Distribution Drift Monitor
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                {driftReport.baselineCapturedAt
                  ? `Comparing active dataset against captured ${driftReport.baselineSource} baseline from ${new Date(
                      driftReport.baselineCapturedAt
                    ).toLocaleString()}.`
                  : 'No historical baseline snapshot has been captured for this dataset yet. Capture a baseline now to detect schema mutations, null surges, and volume shifts across future uploads.'}
              </p>
            </div>
            <button
              onClick={handleCaptureBaseline}
              disabled={capturingBaseline}
              className="btn-black text-xs flex items-center space-x-1.5 shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{capturingBaseline ? 'Capturing...' : baseline ? 'Update Baseline Snapshot' : 'Capture Baseline Snapshot'}</span>
            </button>
          </div>

          {!baseline && (
            <div className="p-4 bg-amber-50 border border-amber-300 text-xs font-mono-space text-amber-950 flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong>No historical baseline recorded yet.</strong> Only static integrity checks (duplicate rows and primary key collisions) are evaluated below. Click <em>Capture Baseline Snapshot</em> to record the current schema, null percentages, cardinalities, and row count as your reference baseline.
              </div>
            </div>
          )}

          {driftReport.items.length === 0 ? (
            <div className="p-8 text-center bg-[#fcfbf9] border border-dashed border-[#e2e1de] font-mono-space text-xs text-[#1a1a1a]/70 flex items-center justify-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
              <span>
                {baseline
                  ? 'No schema, type, null-rate, cardinality, or volume drift detected against the captured baseline.'
                  : 'No duplicate row or primary key integrity anomalies detected in the active dataset.'}
              </span>
            </div>
          ) : (
            <div className="space-y-3 font-mono-space text-xs">
              {driftReport.items.map((item, i) => (
                <div key={i} className="p-4 bg-[#fcfbf9] border border-[#e2e1de] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1a1a1a]">
                      Column [{item.column}] &bull; {item.driftType.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`tag text-[10px] uppercase ${
                        item.severity === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-900 border-rose-300'
                          : 'bg-amber-100 text-amber-900 border-amber-300'
                      }`}
                    >
                      {item.severity}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[11px] text-[#1a1a1a]/70">
                    <div>
                      Baseline: <strong className="text-[#1a1a1a]">{item.baselineVal}</strong>
                    </div>
                    <div>
                      Observed: <strong className="text-rose-700">{item.currentVal}</strong>
                    </div>
                  </div>
                  <div className="text-[10px] text-[#248a3d] font-bold pt-1 border-t border-[#e2e1de]">
                    Action Required: {item.actionRequired}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Add Connector */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <h3 className="font-mono-space font-bold text-sm text-[#1a1a1a]">
                Configure Data Connector
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConnector} className="space-y-4 text-xs font-mono-space">
              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Connector Name</label>
                <input
                  type="text"
                  required
                  value={newConn.name}
                  onChange={(e) => setNewConn({ ...newConn, name: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                  placeholder="e.g. Public Metrics API"
                />
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Connector Adapter</label>
                <select
                  value={newConn.type}
                  onChange={(e) => setNewConn({ ...newConn, type: e.target.value as ConnectorType })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="REST_API">REST API Endpoint (Network Probe Supported)</option>
                  <option value="POSTGRESQL">PostgreSQL Database (TCP Probe Supported)</option>
                  <option value="MYSQL" disabled>MySQL Storefront (Not Yet Implemented)</option>
                  <option value="SNOWFLAKE" disabled>Snowflake Data Cloud (Not Yet Implemented)</option>
                  <option value="BIGQUERY" disabled>Google Cloud BigQuery (Not Yet Implemented)</option>
                  <option value="GOOGLE_SHEETS" disabled>Google Sheets (Not Yet Implemented)</option>
                </select>
              </div>

              {newConn.type === 'REST_API' ? (
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">HTTPS Endpoint URL</label>
                  <input
                    type="url"
                    required
                    value={newConn.endpointUrl}
                    onChange={(e) => setNewConn({ ...newConn, endpointUrl: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                    placeholder="https://api.example.com/v1/health"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Host</label>
                    <input
                      type="text"
                      value={newConn.host}
                      onChange={(e) => setNewConn({ ...newConn, host: e.target.value })}
                      className="w-full border border-[#1a1a1a] p-2 bg-white"
                      placeholder="db.example.com"
                    />
                  </div>
                  <div>
                    <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Port / Database</label>
                    <input
                      type="text"
                      value={newConn.database}
                      onChange={(e) => setNewConn({ ...newConn, database: e.target.value })}
                      className="w-full border border-[#1a1a1a] p-2 bg-white"
                      placeholder="analytics_prod"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Refresh Cadence Metadata</label>
                <select
                  value={newConn.refreshCadence}
                  onChange={(e) =>
                    setNewConn({ ...newConn, refreshCadence: e.target.value as DataConnectorConfig['refreshCadence'] })
                  }
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="MANUAL">Manual Trigger Only</option>
                  <option value="HOURLY">Hourly (Requires External Scheduler)</option>
                  <option value="DAILY">Daily (Requires External Scheduler)</option>
                  <option value="WEEKLY">Weekly (Requires External Scheduler)</option>
                </select>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-[#e2e1de]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConnector}
                  className="btn-black"
                >
                  {savingConnector ? 'Saving...' : 'Save Unverified Connector'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
