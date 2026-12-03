import React, { useState } from 'react';
import {
  Database,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Settings,
  Plus,
  X,
  ExternalLink,
  ShieldCheck,
  Search,
  Activity,
} from 'lucide-react';
import {
  DatasetState,
  DataConnectorConfig,
  DataDriftReport,
  ConnectorType,
} from '../types';
import {
  getDefaultConnectors,
  computeDataDrift,
} from '../lib/connectorEngine';

interface ConnectorsTabProps {
  dataset: DatasetState;
}

export const ConnectorsTab: React.FC<ConnectorsTabProps> = ({ dataset }) => {
  const [activeSubTab, setActiveSubTab] = useState<'connectors' | 'refresh' | 'drift'>('connectors');
  const [connectors, setConnectors] = useState<DataConnectorConfig[]>(getDefaultConnectors());
  const [driftReport, setDriftReport] = useState<DataDriftReport>(() =>
    computeDataDrift(
      dataset.columnProfiles,
      dataset.qualityReport.rowCount,
      dataset.qualityReport.duplicateRowCount,
      dataset.qualityReport.duplicateIdsCount
    )
  );
  const [showAddModal, setShowAddModal] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const [newConn, setNewConn] = useState<Partial<DataConnectorConfig>>({
    name: '',
    type: 'POSTGRESQL',
    host: '',
    port: 5432,
    database: '',
    username: '',
    refreshCadence: 'HOURLY',
  });

  const handleTriggerRefresh = (connId: string) => {
    setRefreshingId(connId);
    setTimeout(() => {
      setConnectors((prev) =>
        prev.map((c) =>
          c.id === connId
            ? { ...c, lastRefreshedAt: new Date().toISOString(), status: 'CONNECTED' }
            : c
        )
      );
      setRefreshingId(null);
    }, 1200);
  };

  const handleSaveConnector = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newConn.name) return;

    const created: DataConnectorConfig = {
      id: `conn-${Date.now().toString(36)}`,
      name: newConn.name,
      type: newConn.type || 'POSTGRESQL',
      host: newConn.host || 'localhost',
      port: newConn.port || 5432,
      database: newConn.database || 'main_db',
      username: newConn.username || 'aura_app',
      status: 'CONNECTED',
      lastRefreshedAt: new Date().toISOString(),
      refreshCadence: newConn.refreshCadence || 'DAILY',
      selectedTables: ['core_facts', 'dim_entities'],
    };

    setConnectors([...connectors, created]);
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Data Sources &amp; Drift Monitor ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Data Sources, Scheduled Refresh &amp; Drift
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Connect external databases or cloud sheets, schedule automated syncs, and monitor statistical distribution and schema drift over time.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowAddModal(true)}
              className="btn-outline flex items-center space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Configure New Connector</span>
            </button>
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
            <span>Connected Pipelines</span>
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
            Scheduled Refresh Manager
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
                {driftReport.items.length} Shifts
              </span>
            )}
          </button>
        </div>
      </div>

      {/* VIEW 1: Connectors Grid */}
      {activeSubTab === 'connectors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {connectors.map((conn) => (
            <div key={conn.id} className="bg-white border border-[#1a1a1a] p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
                <div className="flex items-center space-x-2">
                  <Database className="w-4 h-4 text-[#1a1a1a]" />
                  <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{conn.name}</span>
                </div>
                <span className={`tag text-[10px] ${
                  conn.status === 'CONNECTED'
                    ? 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]'
                    : 'bg-amber-100 text-amber-900 border-amber-300'
                }`}>
                  {conn.status}
                </span>
              </div>

              <div className="space-y-2 text-xs font-mono-space">
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Engine:</span>
                  <span className="font-bold text-[#1a1a1a]">{conn.type}</span>
                </div>
                <div className="flex justify-between truncate">
                  <span className="text-[#1a1a1a]/50">Target / Host:</span>
                  <span className="text-[#1a1a1a] truncate max-w-[240px]">
                    {conn.host || conn.database || 'Cloud Storage'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Cadence:</span>
                  <span className="text-[#1a1a1a] font-bold">{conn.refreshCadence}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Last Refreshed:</span>
                  <span className="text-[#1a1a1a]/70">
                    {conn.lastRefreshedAt ? new Date(conn.lastRefreshedAt).toLocaleString() : 'Never'}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#e2e1de] flex items-center justify-between">
                <span className="text-[11px] font-mono-space text-[#1a1a1a]/50">
                  Tables: {conn.selectedTables.join(', ')}
                </span>
                <button
                  onClick={() => handleTriggerRefresh(conn.id)}
                  disabled={refreshingId === conn.id}
                  className="btn-outline text-xs flex items-center space-x-1"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${refreshingId === conn.id ? 'animate-spin' : ''}`} />
                  <span>{refreshingId === conn.id ? 'Syncing...' : 'Sync Now'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* VIEW 2: Scheduled Refresh Manager */}
      {activeSubTab === 'refresh' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                Scheduled Refresh Policies &amp; Resilience Fallback
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                On refresh pipeline exception, AURA automatically preserves the last-known-good analytical snapshot and alerts subscribers.
              </p>
            </div>
          </div>

          <div className="space-y-3 font-mono-space text-xs">
            {connectors.map((c) => (
              <div key={c.id} className="p-4 bg-[#fcfbf9] border border-[#e2e1de] flex items-center justify-between">
                <div>
                  <div className="font-bold text-[#1a1a1a]">{c.name}</div>
                  <span className="text-[11px] text-[#1a1a1a]/60">
                    Cadence: {c.refreshCadence} &bull; Next scheduled sync in ~45 minutes
                  </span>
                </div>
                <div className="flex items-center space-x-3">
                  <span className="text-[10px] text-[#248a3d] font-bold">
                    ✓ Snapshot Protected
                  </span>
                  <button
                    onClick={() => handleTriggerRefresh(c.id)}
                    className="btn-outline text-xs"
                  >
                    Trigger Run
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 3: Data Drift Monitor */}
      {activeSubTab === 'drift' && (
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                Automated Data Drift &amp; Distribution Shifts
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                Audits structural schema mutations, type coercions, elevated null rates, and distribution shifts across sync runs.
              </p>
            </div>
          </div>

          {driftReport.items.length === 0 ? (
            <div className="p-8 text-center bg-[#fcfbf9] border border-dashed border-[#e2e1de] font-mono-space text-xs text-[#1a1a1a]/60">
              ✓ No critical schema drift or distribution anomalies detected between baseline and active sync.
            </div>
          ) : (
            <div className="space-y-3 font-mono-space text-xs">
              {driftReport.items.map((item, i) => (
                <div key={i} className="p-4 bg-[#fcfbf9] border border-[#e2e1de] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1a1a1a]">
                      Column [{item.column}] &bull; {item.driftType.replace(/_/g, ' ')}
                    </span>
                    <span className="tag text-[10px] bg-amber-100 text-amber-900 border-amber-300 uppercase">
                      {item.severity}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 text-[11px] text-[#1a1a1a]/70">
                    <div>Baseline: <strong className="text-[#1a1a1a]">{item.baselineVal}</strong></div>
                    <div>Observed: <strong className="text-rose-700">{item.currentVal}</strong></div>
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
                Configure Data Connector Pipeline
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveConnector} className="space-y-4 text-xs font-mono-space">
              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Pipeline Name</label>
                <input
                  type="text"
                  required
                  value={newConn.name}
                  onChange={(e) => setNewConn({ ...newConn, name: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                  placeholder="e.g. Snowflake Production Analytics"
                />
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Connector Engine</label>
                <select
                  value={newConn.type}
                  onChange={(e) => setNewConn({ ...newConn, type: e.target.value as any })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="POSTGRESQL">PostgreSQL Database</option>
                  <option value="MYSQL">MySQL Storefront</option>
                  <option value="SNOWFLAKE">Snowflake Data Cloud</option>
                  <option value="BIGQUERY">Google Cloud BigQuery</option>
                  <option value="GOOGLE_SHEETS">Google Sheets Integration</option>
                  <option value="REST_API">REST API Endpoint</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Host / URL</label>
                  <input
                    type="text"
                    value={newConn.host}
                    onChange={(e) => setNewConn({ ...newConn, host: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                    placeholder="db.internal.corp"
                  />
                </div>
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Database Name</label>
                  <input
                    type="text"
                    value={newConn.database}
                    onChange={(e) => setNewConn({ ...newConn, database: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                    placeholder="analytics_prod"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Scheduled Cadence</label>
                <select
                  value={newConn.refreshCadence}
                  onChange={(e) => setNewConn({ ...newConn, refreshCadence: e.target.value as any })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="HOURLY">Hourly Sync</option>
                  <option value="DAILY">Daily at Midnight</option>
                  <option value="WEEKLY">Weekly Sync</option>
                  <option value="MANUAL">Manual Trigger Only</option>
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
                  className="btn-black"
                >
                  Save &amp; Test Connection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
