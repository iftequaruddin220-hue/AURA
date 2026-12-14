import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  ShieldAlert,
  Search,
  Sliders,
  Plus,
  X,
  ExternalLink,
  ChevronRight,
  Filter,
  Check,
  RefreshCw,
} from 'lucide-react';
import { DatasetState, AnomalyRecord, AlertRule, AnomalyStatus } from '../types';
import {
  detectDatasetAnomaliesWithCoverage,
  getDefaultAlertRules,
  evaluateAlertRules,
  type AnomalyScanResult,
} from '../lib/anomalyAlertEngine';
import { formatSmartNumber } from '../lib/dashboardVisualEngine';

interface AnomalyCenterTabProps {
  dataset: DatasetState;
}

export const AnomalyCenterTab: React.FC<AnomalyCenterTabProps> = ({ dataset }) => {
  const { cleanedRows = [], columnProfiles = [], semanticMetrics = [] } = dataset;

  const [activeSubTab, setActiveSubTab] = useState<'anomalies' | 'alerts'>('anomalies');
  const [scanResult, setScanResult] = useState<AnomalyScanResult>(() =>
    detectDatasetAnomaliesWithCoverage(cleanedRows, columnProfiles)
  );
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>(() => scanResult.anomalies);
  const [selectedAnomaly, setSelectedAnomaly] = useState<AnomalyRecord | null>(null);

  const [alertRules, setAlertRules] = useState<AlertRule[]>(() =>
    getDefaultAlertRules(semanticMetrics)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showAddAlertModal, setShowAddAlertModal] = useState(false);

  const [newRule, setNewRule] = useState<Partial<AlertRule>>({
    name: 'New Custom Metric Alert',
    metric: semanticMetrics[0]?.name || 'Revenue',
    condition: 'PERCENT_DROP',
    threshold: 15,
    severity: 'WARNING',
    isActive: true,
  });

  useEffect(() => {
    const nextScan = detectDatasetAnomaliesWithCoverage(cleanedRows, columnProfiles);
    setScanResult(nextScan);
    setAnomalies(nextScan.anomalies);
    setAlertRules(getDefaultAlertRules(semanticMetrics));
    setSelectedAnomaly(null);
  }, [dataset.id, cleanedRows, columnProfiles, semanticMetrics]);

  const evaluatedRules = evaluateAlertRules(alertRules, anomalies, semanticMetrics, {
    rows: cleanedRows,
    overallNullPct: dataset.qualityReport?.overallNullPct,
  });

  const filteredAnomalies = anomalies.filter((a) => {
    const matchesSearch =
      a.metric.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.dimensionValue.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.supportingEvidence.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || a.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleUpdateStatus = (id: string, newStatus: AnomalyStatus) => {
    setAnomalies((prev) =>
      prev.map((a) => (a.id === id ? { ...a, status: newStatus } : a))
    );
    if (selectedAnomaly && selectedAnomaly.id === id) {
      setSelectedAnomaly((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
  };

  const handleToggleRule = (ruleId: string) => {
    setAlertRules((prev) =>
      prev.map((r) => (r.id === ruleId ? { ...r, isActive: !r.isActive } : r))
    );
  };

  const handleCreateAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const created: AlertRule = {
      id: `alert-${Date.now().toString(36)}`,
      name: newRule.name || 'Custom Rule',
      metric: newRule.metric || 'Sales',
      condition: (newRule.condition as any) || 'PERCENT_DROP',
      threshold: Number.isFinite(Number(newRule.threshold)) ? Number(newRule.threshold) : 10,
      severity: (newRule.severity as any) || 'WARNING',
      isActive: true,
      status: 'HEALTHY',
      lastEvaluatedAt: new Date().toISOString(),
      triggerDetails: 'Evaluated against the active browser dataset when opened.',
    };
    setAlertRules([...alertRules, created]);
    setShowAddAlertModal(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Phase 6 / Anomaly Center &amp; Alerts ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Statistical Anomaly Center &amp; Alert Engine
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Local Z-score outlier review and on-demand threshold rules. Rules run against the active browser dataset; they do not monitor continuously or send notifications.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowAddAlertModal(true)}
              className="btn-outline flex items-center space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Configure Alert Rule</span>
            </button>
          </div>
        </div>

        {/* Sub tabs */}
        <div className="flex items-center space-x-6 mt-4 border-b border-[#e2e1de] text-xs font-mono-space">
          <button
            onClick={() => setActiveSubTab('anomalies')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'anomalies'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Detected Anomalies</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {anomalies.length}
            </span>
          </button>
          <button
            onClick={() => setActiveSubTab('alerts')}
            className={`pb-3 font-bold border-b-2 cursor-pointer transition-colors flex items-center space-x-1.5 ${
              activeSubTab === 'alerts'
                ? 'border-[#1a1a1a] text-[#1a1a1a]'
                : 'border-transparent text-[#1a1a1a]/50 hover:text-[#1a1a1a]'
            }`}
          >
            <span>Governed Alert Rules</span>
            <span className="px-1.5 py-0.2 bg-[#f4f2ee] text-[10px] border border-[#e2e1de]">
              {evaluatedRules.length}
            </span>
          </button>
        </div>
      </div>

      {activeSubTab === 'anomalies' ? (
        /* VIEW 1: Anomalies Catalog & Investigation Drawer */
        <div className="bg-white border border-[#1a1a1a]">
          {/* Scan Coverage Strip */}
          <div className="px-4 py-2.5 bg-[#fcfbf9] border-b border-[#e2e1de] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-space text-[#1a1a1a]/70">
            <span>
              Scan Coverage: <strong>{scanResult.testedColumns.length}</strong> numeric column(s) tested (threshold |Z| &ge; {scanResult.threshold})
              {scanResult.skippedColumns.length > 0 ? ` • ${scanResult.skippedColumns.length} skipped` : ''}
            </span>
            <span>
              {scanResult.truncated
                ? `Showing top ${scanResult.anomalies.length} of ${scanResult.totalDetectedCount} detected statistical outliers`
                : `${scanResult.totalDetectedCount} outlier(s) detected (requires domain review)`}
            </span>
          </div>
          {/* Filter and Search Bar */}
          <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs font-mono-space">
            <div className="flex items-center space-x-2 flex-1 w-full relative">
              <Search className="w-4 h-4 text-[#1a1a1a]/40 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search anomalies by measure, dimension segment, or evidence..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#1a1a1a] pl-9 pr-4 py-1.5 text-xs text-[#1a1a1a] font-mono-space focus:outline-none"
              />
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
              <span className="text-[#1a1a1a]/60">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-[#1a1a1a] bg-white px-2 py-1"
              >
                <option value="ALL">All Statuses</option>
                <option value="New">New</option>
                <option value="Investigating">Investigating</option>
                <option value="Confirmed">Confirmed</option>
                <option value="Dismissed">Dismissed</option>
                <option value="Resolved">Resolved</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space border-collapse">
              <thead>
                <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                  <th className="p-3.5 font-bold uppercase tracking-wider">Severity</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Metric &bull; Dimension Segment</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Observed Value</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Expected Baseline</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Deviation</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Detection Engine</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Workflow Status</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {filteredAnomalies.map((anom) => (
                  <tr key={anom.id} className="hover:bg-[#fcfbf9] transition-colors">
                    <td className="p-3.5">
                      <span className={`tag text-[10px] ${
                        anom.severity === 'CRITICAL'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : anom.severity === 'HIGH'
                          ? 'bg-amber-100 text-amber-800 border-amber-300'
                          : 'bg-blue-100 text-blue-800 border-blue-300'
                      }`}>
                        {anom.severity}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-[#1a1a1a]">{anom.metric}</div>
                      <span className="text-[11px] text-[#1a1a1a]/60">
                        {anom.dimension}: <strong className="text-[#1a1a1a]">{anom.dimensionValue}</strong> ({anom.dateOrRow})
                      </span>
                    </td>
                    <td className="p-3.5 font-bold text-[#1a1a1a]">
                      {formatSmartNumber(anom.actualValue)}
                    </td>
                    <td className="p-3.5 text-[#1a1a1a]/60">
                      {formatSmartNumber(anom.expectedValue)}
                    </td>
                    <td className="p-3.5 font-bold text-rose-700">
                      {anom.deviationPct >= 0 ? '+' : ''}{anom.deviationPct.toFixed(1)}%
                    </td>
                    <td className="p-3.5 text-[11px] text-[#1a1a1a]/70">
                      {anom.detectionMethod.replace(/_/g, ' ')}
                    </td>
                    <td className="p-3.5">
                      <select
                        value={anom.status}
                        onChange={(e) => handleUpdateStatus(anom.id, e.target.value as AnomalyStatus)}
                        className="text-[11px] border border-[#e2e1de] bg-white p-1 font-bold cursor-pointer"
                      >
                        <option value="New">New</option>
                        <option value="Investigating">Investigating</option>
                        <option value="Confirmed">Confirmed</option>
                        <option value="Dismissed">Dismissed</option>
                        <option value="Resolved">Resolved</option>
                      </select>
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        onClick={() => setSelectedAnomaly(anom)}
                        className="btn-outline text-[11px] py-1 px-2.5"
                      >
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* VIEW 2: Governed Alert Rules */
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <div>
              <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                Active Metric Alert Rules &amp; Health Checks
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                Automated threshold guards triggering when margin floors or deviation limits are breached.
              </p>
            </div>
            <button
              onClick={() => setShowAddAlertModal(true)}
              className="btn-outline text-xs flex items-center space-x-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Rule</span>
            </button>
          </div>

          <div className="space-y-3">
            {evaluatedRules.map((rule) => (
              <div
                key={rule.id}
                className="flex items-center justify-between p-4 bg-[#fcfbf9] border border-[#e2e1de] text-xs font-mono-space"
              >
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-[#1a1a1a] text-sm">{rule.name}</span>
                    <span className={`tag text-[10px] ${
                      rule.status === 'TRIGGERED'
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : rule.status === 'NOT_EVALUATED'
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]'
                    }`}>
                      {rule.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#1a1a1a]/60">{rule.triggerDetails}</p>
                  <span className="text-[10px] text-[#1a1a1a]/40">
                    Last evaluated: {rule.lastEvaluatedAt ? new Date(rule.lastEvaluatedAt).toLocaleTimeString() : 'Not evaluated'}
                  </span>
                </div>

                <div className="flex items-center space-x-3">
                  <button
                    onClick={() => handleToggleRule(rule.id)}
                    className={`px-3 py-1.5 border text-xs font-bold transition-colors ${
                      rule.isActive
                        ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                        : 'bg-white text-[#1a1a1a]/60 border-[#e2e1de]'
                    }`}
                  >
                    {rule.isActive ? 'Active' : 'Muted'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Drawer: Anomaly Detailed Investigation */}
      {selectedAnomaly && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-end">
          <div className="bg-white border-l-2 border-[#1a1a1a] max-w-md w-full h-full p-6 shadow-2xl space-y-6 overflow-y-auto animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <span className="meta text-rose-700 font-bold block">[ Anomaly Detail Report ]</span>
                <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                  {selectedAnomaly.metric} Spike
                </h3>
              </div>
              <button
                onClick={() => setSelectedAnomaly(null)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs font-mono-space">
              <div className="bg-[#f8f7f4] border border-[#e2e1de] p-3 space-y-2">
                <span className="font-bold text-[#1a1a1a] block">Statistical Evidence:</span>
                <p className="text-[#1a1a1a]/80 text-[11px] leading-relaxed">
                  {selectedAnomaly.supportingEvidence}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-[#fcfbf9] border border-[#e2e1de]">
                  <span className="text-[#1a1a1a]/50 block">Observed Value:</span>
                  <span className="text-xl font-bold text-rose-700 block mt-0.5">
                    {formatSmartNumber(selectedAnomaly.actualValue)}
                  </span>
                </div>
                <div className="p-3 bg-[#fcfbf9] border border-[#e2e1de]">
                  <span className="text-[#1a1a1a]/50 block">Population Baseline:</span>
                  <span className="text-xl font-bold text-[#1a1a1a] block mt-0.5">
                    {formatSmartNumber(selectedAnomaly.expectedValue)}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#e2e1de]">
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Deviation:</span>
                  <span className="font-bold text-rose-700">
                    {selectedAnomaly.deviationPct >= 0 ? '+' : ''}{selectedAnomaly.deviationPct.toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Heuristic Severity Score:</span>
                  <span className="font-bold text-[#248a3d]">
                    {((selectedAnomaly.severityScore ?? selectedAnomaly.confidence) * 100).toFixed(0)}% (non-probabilistic)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Affected Row / Date:</span>
                  <span className="text-[#1a1a1a]">{selectedAnomaly.dateOrRow}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Dimension Segment:</span>
                  <span className="font-bold text-[#1a1a1a]">{selectedAnomaly.dimensionValue}</span>
                </div>
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Investigation Workflow Status:</label>
                <select
                  value={selectedAnomaly.status}
                  onChange={(e) => handleUpdateStatus(selectedAnomaly.id, e.target.value as AnomalyStatus)}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                >
                  <option value="New">New</option>
                  <option value="Investigating">Investigating</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="Dismissed">Dismissed</option>
                  <option value="Resolved">Resolved</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-[#e2e1de] flex justify-end">
              <button
                onClick={() => setSelectedAnomaly(null)}
                className="btn-black w-full"
              >
                Close Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Alert Rule */}
      {showAddAlertModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <h3 className="font-mono-space font-bold text-sm text-[#1a1a1a]">
                Create Metric Alert Rule
              </h3>
              <button
                onClick={() => setShowAddAlertModal(false)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAlert} className="space-y-4 text-xs font-mono-space">
              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Rule Name</label>
                <input
                  type="text"
                  required
                  value={newRule.name}
                  onChange={(e) => setNewRule({ ...newRule, name: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Target Metric</label>
                  <select
                    value={newRule.metric}
                    onChange={(e) => setNewRule({ ...newRule, metric: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    {semanticMetrics.map((m) => (
                      <option key={m.id} value={m.name}>{m.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Condition</label>
                  <select
                    value={newRule.condition}
                    onChange={(e) => setNewRule({ ...newRule, condition: e.target.value as any })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="PERCENT_DROP">Drops by &gt; %</option>
                    <option value="LESS_THAN">Falls Below (Floor)</option>
                    <option value="PERCENT_SPIKE">Spikes by &gt; %</option>
                    <option value="ANOMALY_DETECTED">Statistical Anomaly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Threshold Value</label>
                  <input
                    type="number"
                    value={newRule.threshold}
                    onChange={(e) => setNewRule({ ...newRule, threshold: Number(e.target.value) })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Severity</label>
                  <select
                    value={newRule.severity}
                    onChange={(e) => setNewRule({ ...newRule, severity: e.target.value as any })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="CRITICAL">Critical</option>
                    <option value="WARNING">Warning</option>
                    <option value="INFO">Info</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-[#e2e1de]">
                <button
                  type="button"
                  onClick={() => setShowAddAlertModal(false)}
                  className="btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-black"
                >
                  Save Alert Rule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
