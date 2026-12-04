import React, { useState } from 'react';
import {
  X,
  BarChart3,
  LineChart,
  PieChart,
  ScatterChart,
  Table as TableIcon,
  Plus,
  Hash,
  Layers,
  AreaChart,
  BarChart2,
  Sparkles,
} from 'lucide-react';
import { VisualType, VisualConfig } from './types';
import { DatasetState } from '../../types';
import { VISUAL_CATALOG } from '../../lib/dashboard/visualCatalog';

interface AddVisualModalProps {
  isOpen: boolean;
  dataset: DatasetState;
  onClose: () => void;
  onAddVisual: (visual: VisualConfig) => void;
}

const ICON_MAP: Record<VisualType, React.ComponentType<{ className?: string }>> = {
  kpi: Hash,
  bar: BarChart3,
  'horizontal-bar': BarChart2,
  'stacked-bar': Layers,
  line: LineChart,
  area: AreaChart,
  donut: PieChart,
  scatter: ScatterChart,
  histogram: BarChart3,
  table: TableIcon,
  'ai-insight': Sparkles,
};

export const AddVisualModal: React.FC<AddVisualModalProps> = ({
  isOpen,
  dataset,
  onClose,
  onAddVisual,
}) => {
  const { columnProfiles } = dataset;
  const measureCols = columnProfiles
    .filter(
      (p) =>
        p.semanticCategory === 'MEASURE' ||
        p.semanticCategory === 'CURRENCY' ||
        p.inferredType === 'number'
    )
    .map((p) => p.name);

  const dimensionCols = columnProfiles
    .filter((p) => p.semanticCategory !== 'MEASURE' && p.inferredType !== 'number')
    .map((p) => p.name);

  const [title, setTitle] = useState('');
  const [selectedType, setSelectedType] = useState<VisualType>('bar');
  const [dimension, setDimension] = useState(
    dimensionCols[0] || columnProfiles[0]?.name || 'Category'
  );
  const [secondaryDimension, setSecondaryDimension] = useState(
    dimensionCols[1] || dimensionCols[0] || ''
  );
  const [metric, setMetric] = useState(measureCols[0] || '__RECORD_COUNT__');
  const [width, setWidth] = useState<1 | 2 | 3 | 4>(2);

  if (!isOpen) return null;

  const selectedEntry = VISUAL_CATALOG.find((v) => v.type === selectedType) || VISUAL_CATALOG[0];
  const needsSecondaryDimension = selectedType === 'stacked-bar';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const isCount = metric === '__RECORD_COUNT__';
    const metricDisplay = isCount ? 'Record Count' : metric;
    const newVisual: VisualConfig = {
      id: `vis-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: title.trim() || `${metricDisplay} by ${dimension}`,
      subtitle: `${selectedEntry.label} evaluated deterministically`,
      type: selectedType,
      metricCol: metric,
      dimensionCol: dimension,
      secondaryDimensionCol: needsSecondaryDimension ? secondaryDimension || undefined : undefined,
      aggregation: isCount ? 'COUNT' : 'SUM',
      sort: selectedType === 'line' || selectedType === 'area' ? 'ALPHA_ASC' : 'DESC',
      width,
      showLegend: selectedType === 'donut' || selectedType === 'stacked-bar',
      showDataLabels: selectedType === 'bar' || selectedType === 'horizontal-bar',
      rationale: selectedEntry.description,
    };
    onAddVisual(newVisual);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">Add Visualization</h3>
              <p className="text-xs text-slate-500">
                All {VISUAL_CATALOG.length} registered visual patterns backed by deterministic computation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto text-xs">
          {/* Visual Type Picker */}
          <div>
            <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-2 font-semibold">
              Select Visual Pattern ({VISUAL_CATALOG.length})
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {VISUAL_CATALOG.map((vt) => {
                const Icon = ICON_MAP[vt.type] || BarChart3;
                const isSelected = selectedType === vt.type;
                return (
                  <button
                    type="button"
                    key={vt.type}
                    onClick={() => setSelectedType(vt.type)}
                    className={`p-2.5 rounded-xl border text-left flex items-start space-x-2 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-violet-600 bg-violet-600 text-white'
                        : 'border-slate-200 bg-slate-50/60 text-slate-800 hover:border-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-semibold truncate">{vt.label}</div>
                      <div
                        className={`text-[10px] leading-snug line-clamp-2 ${
                          isSelected ? 'text-violet-100' : 'text-slate-500'
                        }`}
                      >
                        {vt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dimension & Metric Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
                {selectedType === 'scatter' ? 'X-Axis Metric' : 'Dimension (Axis / Groups)'}
              </label>
              <select
                value={dimension}
                onChange={(e) => setDimension(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-800 outline-none focus:border-violet-500"
              >
                {columnProfiles.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.inferredType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
                {selectedType === 'scatter' ? 'Y-Axis Metric' : 'Metric (Measure)'}
              </label>
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-800 outline-none focus:border-violet-500"
              >
                <option value="__RECORD_COUNT__">Record Count (Row Volume)</option>
                {measureCols.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {needsSecondaryDimension && (
            <div>
              <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
                Stack Series Dimension
              </label>
              <select
                value={secondaryDimension}
                onChange={(e) => setSecondaryDimension(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-800 outline-none focus:border-violet-500"
              >
                {columnProfiles.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.inferredType})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Title & Width */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
                Custom Title (Optional)
              </label>
              <input
                type="text"
                placeholder={`${metric === '__RECORD_COUNT__' ? 'Record Count' : metric} by ${dimension}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-800 outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
                Width
              </label>
              <select
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) as 1 | 2 | 3 | 4)}
                className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-800 outline-none focus:border-violet-500"
              >
                <option value={1}>25% (1 col)</option>
                <option value={2}>50% (2 cols)</option>
                <option value={3}>75% (3 cols)</option>
                <option value={4}>100% (Full width)</option>
              </select>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-slate-200 flex justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-violet-600 text-white rounded-xl text-xs font-semibold hover:bg-violet-700 cursor-pointer"
            >
              Add Visual to Canvas
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
