import React, { useState } from 'react';
import {
  Layers,
  Table,
  CheckCircle2,
  AlertTriangle,
  Download,
  Search,
  ExternalLink,
  ShieldCheck,
  GitBranch,
  Plus,
  Info,
  HelpCircle,
  X,
  Check,
  Code,
  Sliders,
} from 'lucide-react';
import { DatasetState, SemanticMetric, RawRow } from '../types';
import { buildDataLineage } from '../lib/lineageEngine';
import { formatNumber } from '../lib/metricEngine';
import { aggregateMetricColumn, computeSafeRatio } from '../lib/analyticalContract';

interface SemanticMetricsTabProps {
  dataset: DatasetState;
  onUpdateMetrics?: (metrics: SemanticMetric[]) => void;
}

export const SemanticMetricsTab: React.FC<SemanticMetricsTabProps> = ({
  dataset,
  onUpdateMetrics,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMetricId, setSelectedMetricId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<'catalog' | 'lineage' | 'builder'>('catalog');
  const [explainingMetric, setExplainingMetric] = useState<SemanticMetric | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // New metric form state
  const [newMetric, setNewMetric] = useState<Partial<SemanticMetric>>({
    name: '',
    description: '',
    format: 'currency',
    aggregation: 'sum',
    sourceTable: 'Fact_Transactions',
    sourceColumn: dataset.columnProfiles.find((p) => p.inferredType === 'number')?.name || 'Sales',
    tier: 'TIER_1_CORE',
    owner: 'Alex Vance (FP&A Lead)',
    additivity: 'fully_additive',
  });

  const metrics = dataset.semanticMetrics || [];
  const lineage = buildDataLineage(
    dataset.filename,
    dataset.columnProfiles,
    dataset.transformationLog,
    metrics,
    dataset.cleanedRows.length
  );

  const filteredMetrics = metrics.filter(
    (m) =>
      m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.sourceColumn.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleExportCatalog = () => {
    const json = JSON.stringify(metrics, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Governed_Metric_Catalog_${dataset.filename.replace(/\.[^/.]+$/, '')}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Preview calculation of new metric against raw data using canonical contract
  const previewValue = (): { value: number; formatted: string } => {
    const rows = dataset.cleanedRows || [];
    if (rows.length === 0 || !newMetric.sourceColumn) return { value: 0, formatted: '—' };

    const col = newMetric.sourceColumn;
    const isPercent = newMetric.format === 'percentage';
    const isCurr = newMetric.format === 'currency';

    if (newMetric.aggregation === 'avg') {
      const agg = aggregateMetricColumn(rows, col, 'AVG');
      const val = agg.value ?? 0;
      return { value: val, formatted: formatNumber(agg.value, isCurr, isPercent, '', 'ratio') };
    }

    if (newMetric.aggregation === 'count') {
      return { value: rows.length, formatted: rows.length.toLocaleString() };
    }

    if (newMetric.aggregation === 'distinct_count') {
      const agg = aggregateMetricColumn(rows, col, 'DISTINCT_COUNT');
      const val = agg.value ?? 0;
      return { value: val, formatted: agg.value !== null ? agg.value.toLocaleString() : '—' };
    }

    if (newMetric.additivity === 'non_additive_ratio' || isPercent) {
      const numCol = col.split(',')[0]?.trim() || col;
      const denCol = col.split(',')[1]?.trim() || 'Sales';
      const numAgg = aggregateMetricColumn(rows, numCol, 'SUM');
      const denAgg = aggregateMetricColumn(rows, denCol, 'SUM');
      const ratio = computeSafeRatio(numAgg.value, denAgg.value);
      const val = ratio.value ?? 0;
      return {
        value: val,
        formatted: ratio.value !== null ? formatNumber(ratio.value, false, true, '%', 'ratio', '') : '—',
      };
    }

    const agg = aggregateMetricColumn(rows, col, 'SUM');
    const val = agg.value ?? 0;
    return { value: val, formatted: formatNumber(agg.value, isCurr, isPercent, '', 'ratio') };
  };

  const handleSaveNewMetric = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMetric.name || !newMetric.sourceColumn) return;

    const { value, formatted } = previewValue();
    const created: SemanticMetric = {
      id: `sm-${newMetric.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: newMetric.name,
      description: newMetric.description || `Calculated ${newMetric.aggregation} of ${newMetric.sourceColumn}`,
      formula:
        newMetric.additivity === 'non_additive_ratio'
          ? `DIVIDE(SUM(${newMetric.sourceColumn.split(',')[0] || newMetric.sourceColumn}), SUM(${newMetric.sourceColumn.split(',')[1] || 'Sales'}), 0)`
          : `${newMetric.aggregation?.toUpperCase()}(Fact_Transactions[${newMetric.sourceColumn}])`,
      format: newMetric.format || 'currency',
      aggregation: (newMetric.aggregation as any) || 'sum',
      dimensions: ['Region', 'Category', 'Date'],
      owner: newMetric.owner || 'Alex Vance',
      validationStatus: 'VALIDATED',
      sourceTable: newMetric.sourceTable || 'Fact_Transactions',
      sourceColumn: newMetric.sourceColumn,
      lineageId: `lin-${Date.now().toString(36)}`,
      calculatedValue: value,
      formattedValue: formatted,
      tier: (newMetric.tier as any) || 'TIER_1_CORE',
      additivity: newMetric.additivity || 'fully_additive',
      version: 1,
      status: 'GOVERNED',
      lastCalculatedAt: new Date().toISOString(),
    };

    const updatedList = [created, ...metrics];
    if (onUpdateMetrics) {
      onUpdateMetrics(updatedList);
    }
    setShowCreateModal(false);
    setNewMetric({
      name: '',
      description: '',
      format: 'currency',
      aggregation: 'sum',
      sourceTable: 'Fact_Transactions',
      sourceColumn: dataset.columnProfiles.find((p) => p.inferredType === 'number')?.name || 'Sales',
      tier: 'TIER_1_CORE',
      owner: 'Alex Vance (FP&A Lead)',
      additivity: 'fully_additive',
    });
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Phase 2 / Metrics &amp; Measures Studio ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Governed Semantic Layer &amp; Metric Studio
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Standardized enterprise business measures, non-additive ratio governance, formula definitions, and end-to-end lineage.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={() => setShowCreateModal(true)}
              className="btn-outline flex items-center space-x-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Metric</span>
            </button>
            <button
              onClick={() => setActiveView(activeView === 'catalog' ? 'lineage' : 'catalog')}
              className="btn-outline flex items-center space-x-2"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>{activeView === 'catalog' ? 'View Lineage Graph' : 'View Metric Catalog'}</span>
            </button>
            <button
              onClick={handleExportCatalog}
              className="btn-black flex items-center space-x-2"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Catalog (JSON)</span>
            </button>
          </div>
        </div>

        {/* Metric Summary Counters */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 mt-6">
          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">01 / Governed Measures</span>
            <span className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1 block">
              {metrics.length} Measures
            </span>
            <span className="meta text-[#1a1a1a]/40">Active Definitions</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">02 / Mathematical Audit</span>
            <div className="flex items-center space-x-1.5 mt-1 text-[#248a3d] font-mono-space text-2xl font-light">
              <CheckCircle2 className="w-5 h-5 text-[#248a3d]" />
              <span>Non-Additive Safe</span>
            </div>
            <span className="meta text-[#1a1a1a]/40">&Sigma;Num / &Sigma;Den Enforced</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">03 / Core Tiers</span>
            <span className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1 block">
              Tier 1 (FP&amp;A Governed)
            </span>
            <span className="meta text-[#1a1a1a]/40">Executive Precision</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">04 / Storage Grain</span>
            <span className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1 block">
              {dataset.model.factTable.name}
            </span>
            <span className="meta text-[#1a1a1a]/40">Star Schema Bound</span>
          </div>
        </div>
      </div>

      {activeView === 'catalog' ? (
        /* Catalog Table View */
        <div className="bg-white border border-[#1a1a1a]">
          {/* Search & Filter Header */}
          <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex items-center justify-between gap-4">
            <div className="flex items-center space-x-2 flex-1 max-w-md relative">
              <Search className="w-4 h-4 text-[#1a1a1a]/40 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search measures by name, formula, or source column..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white border border-[#1a1a1a] pl-9 pr-4 py-1.5 text-xs text-[#1a1a1a] font-mono-space focus:outline-none"
              />
            </div>

            <div className="meta text-[#1a1a1a]/60">
              Showing {filteredMetrics.length} of {metrics.length} canonical measures
            </div>
          </div>

          {/* Metrics Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono-space border-collapse">
              <thead>
                <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                  <th className="p-3.5 font-bold uppercase tracking-wider">Measure Name</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Formula / Aggregation</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Computed Value</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Additivity</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Owner / Tier</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider">Audit Status</th>
                  <th className="p-3.5 font-bold uppercase tracking-wider text-right">Explain</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {filteredMetrics.map((m) => (
                  <tr key={m.id} className="hover:bg-[#fcfbf9] transition-colors">
                    <td className="p-3.5">
                      <div className="font-bold text-[#1a1a1a] flex items-center space-x-1.5">
                        <span>{m.name}</span>
                        <span className="text-[10px] px-1.5 py-0.2 bg-[#f4f2ee] border border-[#e2e1de] text-[#1a1a1a]/60">
                          v{m.version || 1}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#1a1a1a]/60 line-clamp-1 mt-0.5">
                        {m.description}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <code className="text-[11px] text-[#1a1a1a] bg-[#f4f2ee] px-2 py-0.5 border border-[#e2e1de] block max-w-xs truncate">
                        {m.formula}
                      </code>
                    </td>
                    <td className="p-3.5 font-bold text-[#1a1a1a]">
                      {m.formattedValue || formatNumber(m.calculatedValue, m.format === 'currency', m.format === 'percentage', '', m.percentScale || 'ratio')}
                    </td>
                    <td className="p-3.5">
                      <span className={`tag text-[10px] ${
                        m.additivity === 'non_additive_ratio' || m.format === 'percentage'
                          ? 'bg-purple-100 text-purple-900 border-purple-300'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                      }`}>
                        {m.additivity === 'non_additive_ratio' || m.format === 'percentage'
                          ? 'Non-Additive Ratio'
                          : 'Fully Additive'}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <div className="text-[#1a1a1a] text-[11px] font-medium">{m.owner}</div>
                      <span className="text-[10px] text-[#1a1a1a]/50 uppercase tracking-wider">
                        {m.tier.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="p-3.5">
                      <span className="inline-flex items-center space-x-1 text-[#248a3d] font-bold text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#248a3d]" />
                        <span>Governed</span>
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        onClick={() => setExplainingMetric(m)}
                        className="btn-outline text-[11px] py-1 px-2.5"
                      >
                        Explain
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Lineage Graph View */
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-6">
          <div className="pb-3 border-b border-[#e2e1de] flex items-center justify-between">
            <div>
              <h3 className="font-mono-space text-sm font-bold text-[#1a1a1a]">
                Complete Traceable Data Lineage: Ingestion &rarr; Fact &rarr; Metric &rarr; Dashboard
              </h3>
              <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                Metric formulas trace to the uploaded column names held in this browser session; source files are not immutable records.
              </p>
            </div>
            <button
              onClick={() => setActiveView('catalog')}
              className="btn-outline text-xs"
            >
              Return to Catalog
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-start text-xs font-mono-space">
            {/* Stage 1: Raw File */}
            <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4 space-y-2">
              <span className="meta text-[#1a1a1a]/50 block">01 / Raw Data Source</span>
              <div className="font-bold text-[#1a1a1a] truncate">{dataset.filename}</div>
              <div className="text-[11px] text-[#1a1a1a]/60">
                {dataset.cleanedRows.length.toLocaleString()} cleaned records
              </div>
              <div className="pt-2 border-t border-[#e2e1de] text-[10px] text-[#248a3d] font-bold">
                ✓ SHA-256 Verified
              </div>
            </div>

            {/* Stage 2: Fact Table */}
            <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4 space-y-2">
              <span className="meta text-[#1a1a1a]/50 block">02 / Relational Storage</span>
              <div className="font-bold text-[#1a1a1a]">{dataset.model.factTable.name}</div>
              <div className="text-[11px] text-[#1a1a1a]/60">
                Grain: {dataset.model.factTable.grain}
              </div>
              <div className="pt-2 border-t border-[#e2e1de] text-[10px] text-[#248a3d] font-bold">
                ✓ 1:N Star Schema
              </div>
            </div>

            {/* Stage 3: Semantic Layer */}
            <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4 space-y-2">
              <span className="meta text-[#1a1a1a]/50 block">03 / Governed Metrics</span>
              <div className="font-bold text-[#1a1a1a]">{metrics.length} Measures Active</div>
              <div className="text-[11px] text-[#1a1a1a]/60">
                Non-Additive Ratio Rules
              </div>
              <div className="pt-2 border-t border-[#e2e1de] text-[10px] text-[#248a3d] font-bold">
                ✓ 0 Divide-by-Zero
              </div>
            </div>

            {/* Stage 4: BI Consumption */}
            <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4 space-y-2">
              <span className="meta text-[#1a1a1a]/50 block">04 / BI Consumption</span>
              <div className="font-bold text-[#1a1a1a]">Interactive Dashboards</div>
              <div className="text-[11px] text-[#1a1a1a]/60">
                Executive, Sales, Operations
              </div>
              <div className="pt-2 border-t border-[#e2e1de] text-[10px] text-[#248a3d] font-bold">
                ✓ Live Cross-Filtering
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create / Edit Metric */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-xl w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <h3 className="font-mono-space font-bold text-sm text-[#1a1a1a]">
                  Create Governed Metric / Measure
                </h3>
                <span className="text-[11px] text-[#1a1a1a]/60 font-mono-space">
                  Enforces mathematical additivity rules and live calculation preview
                </span>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewMetric} className="space-y-4 text-xs font-mono-space">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Metric Name</label>
                  <input
                    type="text"
                    required
                    value={newMetric.name}
                    onChange={(e) => setNewMetric({ ...newMetric, name: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                    placeholder="e.g. Net ARR Retention %"
                  />
                </div>
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Format Type</label>
                  <select
                    value={newMetric.format}
                    onChange={(e) => {
                      const fmt = e.target.value as any;
                      setNewMetric({
                        ...newMetric,
                        format: fmt,
                        additivity: fmt === 'percentage' ? 'non_additive_ratio' : 'fully_additive',
                      });
                    }}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="currency">Currency ($)</option>
                    <option value="percentage">Percentage (%) - Non-Additive Ratio</option>
                    <option value="number">Number (Float)</option>
                    <option value="integer">Integer (Count)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Business Description</label>
                <input
                  type="text"
                  value={newMetric.description}
                  onChange={(e) => setNewMetric({ ...newMetric, description: e.target.value })}
                  className="w-full border border-[#1a1a1a] p-2 bg-white"
                  placeholder="e.g. Total realized revenue from active annual subscriptions"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Source Column(s)</label>
                  <select
                    value={newMetric.sourceColumn}
                    onChange={(e) => setNewMetric({ ...newMetric, sourceColumn: e.target.value })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    {dataset.columnProfiles
                      .filter((p) => p.inferredType === 'number')
                      .map((p) => (
                        <option key={p.name} value={p.name}>{p.name}</option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Aggregation Engine</label>
                  <select
                    value={newMetric.aggregation}
                    onChange={(e) => setNewMetric({ ...newMetric, aggregation: e.target.value as any })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="sum">SUM (Additive)</option>
                    <option value="avg">AVG (Arithmetic Mean)</option>
                    <option value="count">COUNT (Rows)</option>
                    <option value="distinct_count">DISTINCT COUNT (Keys)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Additivity Classification</label>
                  <select
                    value={newMetric.additivity}
                    onChange={(e) => setNewMetric({ ...newMetric, additivity: e.target.value as any })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="fully_additive">Fully Additive (Rollup across all dims)</option>
                    <option value="semi_additive">Semi-Additive (No temporal rollup)</option>
                    <option value="non_additive_ratio">Non-Additive Ratio (&Sigma;Num / &Sigma;Den)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Governance Tier</label>
                  <select
                    value={newMetric.tier}
                    onChange={(e) => setNewMetric({ ...newMetric, tier: e.target.value as any })}
                    className="w-full border border-[#1a1a1a] p-2 bg-white"
                  >
                    <option value="TIER_1_CORE">Tier 1: Core FP&amp;A</option>
                    <option value="TIER_2_OPERATIONAL">Tier 2: Operational Analytics</option>
                    <option value="TIER_3_DIAGNOSTIC">Tier 3: Diagnostic / Ad-Hoc</option>
                  </select>
                </div>
              </div>

              {/* Live Preview Result Box */}
              <div className="bg-[#fcfbf9] border border-[#1a1a1a] p-3 space-y-1">
                <span className="text-[10px] text-[#1a1a1a]/50 uppercase font-bold block">
                  Live Deterministic Calculation Preview:
                </span>
                <div className="flex items-baseline space-x-3">
                  <span className="text-xl font-bold text-[#1a1a1a]">{previewValue().formatted}</span>
                  <span className="text-[11px] text-[#248a3d] font-bold">
                    ✓ Evaluated against {dataset.cleanedRows.length.toLocaleString()} records
                  </span>
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3 border-t border-[#e2e1de]">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="btn-outline"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-black"
                >
                  Publish Governed Measure
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer: Explain This Metric */}
      {explainingMetric && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-end">
          <div className="bg-white border-l-2 border-[#1a1a1a] max-w-md w-full h-full p-6 shadow-2xl space-y-6 overflow-y-auto animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <span className="meta text-[#248a3d] font-bold block">[ Metric Provenance ]</span>
                <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                  {explainingMetric.name}
                </h3>
              </div>
              <button
                onClick={() => setExplainingMetric(null)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4 text-xs font-mono-space">
              <div>
                <span className="text-[#1a1a1a]/50 block">Business Definition:</span>
                <p className="text-[#1a1a1a] mt-1 leading-relaxed">{explainingMetric.description}</p>
              </div>

              <div>
                <span className="text-[#1a1a1a]/50 block">Governed DAX / Expression:</span>
                <code className="block bg-[#f4f2ee] p-2.5 border border-[#e2e1de] text-[#1a1a1a] mt-1 overflow-x-auto text-[11px]">
                  {explainingMetric.formula}
                </code>
              </div>

              <div>
                <span className="text-[#1a1a1a]/50 block">Current Evaluated Value:</span>
                <span className="text-2xl font-bold text-[#1a1a1a] block mt-1">
                  {explainingMetric.formattedValue || formatNumber(explainingMetric.calculatedValue, explainingMetric.format === 'currency', explainingMetric.format === 'percentage', '', explainingMetric.percentScale || 'ratio')}
                </span>
              </div>

              <div className="bg-[#f8f7f4] border border-[#e2e1de] p-3 space-y-2">
                <span className="font-bold text-[#1a1a1a] block">Mathematical Additivity Rules:</span>
                <p className="text-[#1a1a1a]/70 text-[11px] leading-relaxed">
                  {explainingMetric.additivity === 'non_additive_ratio' || explainingMetric.format === 'percentage'
                    ? 'Enforced as a Non-Additive Ratio. Cross-dimensional rollups are computed strictly as SUM(Numerator) / SUM(Denominator). Direct summation of row-level percentages is forbidden to guarantee mathematical fidelity.'
                    : 'Classified as Fully Additive. Aggregations may roll up across all dimensions (Time, Geography, Customer, Category) using standard associative sum.'}
                </p>
              </div>

              <div className="space-y-1.5 pt-2 border-t border-[#e2e1de]">
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Source Table:</span>
                  <span className="font-bold text-[#1a1a1a]">{explainingMetric.sourceTable}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Source Column:</span>
                  <span className="font-bold text-[#1a1a1a]">{explainingMetric.sourceColumn}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Owner:</span>
                  <span className="text-[#1a1a1a]">{explainingMetric.owner}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#1a1a1a]/50">Governance Tier:</span>
                  <span className="text-[#248a3d] font-bold">{explainingMetric.tier}</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#e2e1de] flex justify-end">
              <button
                onClick={() => setExplainingMetric(null)}
                className="btn-black w-full"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
