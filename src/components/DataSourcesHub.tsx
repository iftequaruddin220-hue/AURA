import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Layers,
  Trash2,
  Upload,
} from 'lucide-react';
import { DatasetState, DataDriftReport, HistoricalBaselineSnapshot } from '../types';
import { computeDataDrift, createBaselineSnapshot } from '../lib/connectorEngine';
import { useAuth } from '../contexts/AuthContext';
import { getJson, postJson } from '../lib/apiClient';
import { persistItem, retrieveItem } from '../lib/storageEngine';

interface DataSourcesHubProps {
  datasets: DatasetState[];
  activeDataset: DatasetState | null;
  onSelectDataset: (filename: string) => void;
  onDeleteDataset: (filename: string) => void;
  onUploadClick: () => void;
  onOpenMergeModal: () => void;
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

export const DataSourcesHub: React.FC<DataSourcesHubProps> = ({
  datasets,
  activeDataset,
  onSelectDataset,
  onDeleteDataset,
  onUploadClick,
  onOpenMergeModal,
}) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const [baseline, setBaseline] = useState<HistoricalBaselineSnapshot | null>(null);
  const [driftReport, setDriftReport] = useState<DataDriftReport | null>(null);
  const [capturingBaseline, setCapturingBaseline] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadBaseline = useCallback(async () => {
    if (!activeDataset) {
      setBaseline(null);
      return;
    }

    if (isAuthenticated) {
      const token = await getIdToken();
      if (token) {
        try {
          const baseRes = await getJson<{ baselines: ServerBaselineRecord[] }>(
            `/api/v1/baselines?datasetName=${encodeURIComponent(activeDataset.filename)}`,
            { token }
          );
          const latest = baseRes.baselines?.[0];
          if (latest) {
            setBaseline({
              id: latest.id,
              datasetName: latest.datasetName,
              capturedAt: latest.capturedAt,
              rowCount: latest.rowCount,
              duplicateRowCount: latest.duplicateRowCount,
              duplicateIdsCount: latest.duplicateIdsCount,
              columnStats: Array.isArray(latest.columnStatsJson) ? latest.columnStatsJson : [],
              source: 'POSTGRESQL',
            });
            return;
          }
        } catch (err) {
          console.warn('Could not load server baseline:', err);
        }
      }
    }

    const localSnap = await retrieveItem<HistoricalBaselineSnapshot>(
      `baseline_v1_${activeDataset.filename}`
    );
    setBaseline(localSnap);
  }, [activeDataset, isAuthenticated, getIdToken]);

  useEffect(() => {
    void loadBaseline();
  }, [loadBaseline]);

  useEffect(() => {
    if (!activeDataset) {
      setDriftReport(null);
      return;
    }
    setDriftReport(
      computeDataDrift(
        activeDataset.columnProfiles,
        activeDataset.qualityReport.rowCount,
        activeDataset.qualityReport.duplicateRowCount,
        activeDataset.qualityReport.duplicateIdsCount,
        baseline
      )
    );
  }, [activeDataset, baseline]);

  const handleCaptureBaseline = async () => {
    if (!activeDataset) return;
    setCapturingBaseline(true);
    setFeedback(null);

    try {
      const localSnapshot = createBaselineSnapshot(
        activeDataset.filename,
        activeDataset.columnProfiles,
        activeDataset.qualityReport.rowCount,
        activeDataset.qualityReport.duplicateRowCount,
        activeDataset.qualityReport.duplicateIdsCount,
        isAuthenticated ? 'POSTGRESQL' : 'BROWSER_LOCAL'
      );

      if (isAuthenticated) {
        const token = await getIdToken();
        if (token) {
          const res = await postJson<{ baseline: ServerBaselineRecord }>(
            '/api/v1/baselines',
            {
              workspaceId: activeWorkspaceId || undefined,
              datasetName: activeDataset.filename,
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
          setFeedback({
            type: 'success',
            message: `Saved historical baseline for "${activeDataset.filename}" to PostgreSQL.`,
          });
          return;
        }
      }

      await persistItem(`baseline_v1_${activeDataset.filename}`, localSnapshot);
      setBaseline(localSnapshot);
      setFeedback({
        type: 'success',
        message: `Captured browser-local baseline for "${activeDataset.filename}". Sign in to sync baselines across devices.`,
      });
    } catch (error) {
      setFeedback({
        type: 'error',
        message: error instanceof Error ? error.message : 'Failed to capture baseline snapshot.',
      });
    } finally {
      setCapturingBaseline(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Data Sources</h1>
            <p className="text-xs text-slate-500 mt-1 max-w-2xl">
              Upload CSV, Excel, JSON, or TSV files, combine multiple datasets via Union or Join, and track schema drift against real historical baseline snapshots.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {datasets.length >= 2 && (
              <button
                type="button"
                onClick={onOpenMergeModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Merge / Join Datasets</span>
              </button>
            )}
            <button
              type="button"
              onClick={onUploadClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Dataset</span>
            </button>
          </div>
        </div>
      </div>

      {/* Workspace Datasets Inventory */}
      <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-3.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Loaded Workspace Datasets</h2>
          </div>
          <span className="text-xs text-slate-500 tabular-nums">
            {datasets.length} dataset{datasets.length === 1 ? '' : 's'} · {isAuthenticated ? 'PostgreSQL synced' : 'Browser-local'}
          </span>
        </div>

        {datasets.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Database className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="text-sm font-semibold text-slate-900">No datasets uploaded yet</div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Upload a CSV, Excel, JSON, or TSV file to start profiling, building dashboards, and running root-cause analysis.
            </p>
            <button
              type="button"
              onClick={onUploadClick}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload First Dataset</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-medium">
                  <th className="py-3 px-4">Dataset</th>
                  <th className="py-3 px-4">Format</th>
                  <th className="py-3 px-4 text-right">Rows</th>
                  <th className="py-3 px-4 text-right">Columns</th>
                  <th className="py-3 px-4">Domain</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {datasets.map((ds) => {
                  const isActive = activeDataset?.filename === ds.filename;
                  return (
                    <tr key={ds.id || ds.filename} className={isActive ? 'bg-violet-50/40' : 'hover:bg-slate-50/60'}>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{ds.filename}</div>
                        <div className="text-[11px] text-slate-500">
                          {isActive ? 'Active in workspace' : 'Available'}
                          {ds.isMerged ? ' · Merged output' : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-mono">{ds.fileType}</td>
                      <td className="py-3 px-4 text-right tabular-nums font-medium text-slate-800">
                        {ds.cleanedRows.length.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-slate-600">
                        {ds.columnProfiles.length}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{ds.domain.inferredDomain}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => onSelectDataset(ds.filename)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onDeleteDataset(ds.filename)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title={`Remove ${ds.filename}`}
                            aria-label={`Remove ${ds.filename}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Historical Baseline & Schema Drift Monitor */}
      {activeDataset && driftReport && (
        <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Historical Baseline &amp; Schema Drift ({activeDataset.filename})
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {driftReport.baselineCapturedAt
                  ? `Comparing active schema against ${driftReport.baselineSource} baseline captured on ${new Date(
                      driftReport.baselineCapturedAt
                    ).toLocaleString()}.`
                  : 'Capture a baseline snapshot to detect dropped columns, type changes, null-rate spikes, and row-volume shifts on future uploads.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCaptureBaseline()}
              disabled={capturingBaseline}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>
                {capturingBaseline
                  ? 'Saving…'
                  : baseline
                  ? 'Update Baseline Snapshot'
                  : 'Capture Baseline Snapshot'}
              </span>
            </button>
          </div>

          {feedback && (
            <div
              role="status"
              className={`px-4 py-2.5 rounded-xl text-xs border ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {feedback.message}
            </div>
          )}

          {driftReport.items.length === 0 ? (
            <div className="py-6 px-4 rounded-xl bg-slate-50/70 border border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-600">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                {baseline
                  ? 'No schema, null-rate, cardinality, or volume drift detected against the saved baseline.'
                  : 'No duplicate row or primary-key integrity anomalies detected. Capture a baseline to monitor cross-upload drift.'}
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {driftReport.items.map((item, idx) => (
                <div key={`${item.column}-${idx}`} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          item.severity === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      />
                      <span className="font-mono font-semibold text-slate-900">{item.column}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="text-slate-600">{item.driftType.replace(/_/g, ' ')}</span>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span
                        className={`font-semibold ${
                          item.severity === 'CRITICAL' ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {item.severity}
                      </span>
                    </div>
                    <p className="text-slate-500 mt-1">{item.actionRequired}</p>
                  </div>
                  <div className="text-slate-600 sm:text-right shrink-0 tabular-nums">
                    <div>
                      Baseline: <span className="font-medium text-slate-900">{item.baselineVal}</span>
                    </div>
                    <div>
                      Observed: <span className="font-semibold text-rose-700">{item.currentVal}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Honest Data Sync Scope Note */}
      <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-500">
        Direct file ingestion (CSV, Excel, JSON, TSV), multi-file Union/Join, and PostgreSQL historical baselines are active. Live external database and API sync connectors are hidden until full automated data synchronization is available.
      </div>
    </div>
  );
};
