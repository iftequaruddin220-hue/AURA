import React from 'react';
import {
  X,
  Sliders,
  BarChart3,
  PieChart,
  LineChart,
  Table as TableIcon,
  ScatterChart,
  Hash,
  Layers,
  AreaChart,
  BarChart2,
  Sparkles,
} from 'lucide-react';
import { VisualConfig, VisualType, AggregationType } from './types';
import { DatasetState } from '../../types';
import { VISUAL_CATALOG } from '../../lib/dashboard/visualCatalog';

interface PropertiesPanelProps {
  config: VisualConfig | null;
  dataset: DatasetState;
  onClose: () => void;
  onUpdateConfig: (updated: VisualConfig) => void;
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

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  config,
  dataset,
  onClose,
  onUpdateConfig,
}) => {
  if (!config) return null;

  const { columnProfiles } = dataset;
  const measureCols = columnProfiles
    .filter(
      (p) =>
        p.semanticCategory === 'MEASURE' ||
        p.semanticCategory === 'CURRENCY' ||
        p.inferredType === 'number'
    )
    .map((p) => p.name);

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white border-l border-slate-200 shadow-2xl flex flex-col animate-in slide-in-from-right-4">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Sliders className="w-4 h-4 text-violet-600" />
          <h3 className="text-sm font-semibold text-slate-900">Visual Properties &amp; Field Well</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Settings Form Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 text-xs">
        {/* Title & Subtitle */}
        <div>
          <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Visual Title
          </label>
          <input
            type="text"
            value={config.title}
            onChange={(e) => onUpdateConfig({ ...config, title: e.target.value })}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none focus:border-violet-500"
          />
          <input
            type="text"
            placeholder="Optional subtitle..."
            value={config.subtitle || ''}
            onChange={(e) => onUpdateConfig({ ...config, subtitle: e.target.value })}
            className="w-full bg-slate-50 border border-slate-200 rounded-lg p-2 text-[11px] text-slate-700 outline-none mt-1.5 focus:border-violet-500"
          />
        </div>

        {/* Visual Type Selector */}
        <div>
          <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1.5 font-semibold">
            Visualization Type ({VISUAL_CATALOG.length})
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {VISUAL_CATALOG.map((vt) => {
              const Icon = ICON_MAP[vt.type] || BarChart3;
              const isSelected = config.type === vt.type;
              return (
                <button
                  type="button"
                  key={vt.type}
                  onClick={() => onUpdateConfig({ ...config, type: vt.type })}
                  className={`p-2 rounded-xl border text-left flex items-center space-x-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-violet-600 bg-violet-600 text-white font-semibold'
                      : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{vt.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Field Well: Dimension / X-Axis */}
        <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
          <label className="block text-slate-600 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Dimension (Axis / Slices)
          </label>
          <select
            value={config.dimensionCol}
            onChange={(e) => onUpdateConfig({ ...config, dimensionCol: e.target.value })}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none cursor-pointer focus:border-violet-500"
          >
            {columnProfiles.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.inferredType})
              </option>
            ))}
          </select>
        </div>

        {/* Secondary Dimension for Stacked Bar */}
        {config.type === 'stacked-bar' && (
          <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
            <label className="block text-slate-600 uppercase tracking-wider text-[10px] mb-1 font-semibold">
              Stack Series Dimension
            </label>
            <select
              value={config.secondaryDimensionCol || ''}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  secondaryDimensionCol: e.target.value || undefined,
                })
              }
              className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none cursor-pointer focus:border-violet-500"
            >
              <option value="">None</option>
              {columnProfiles.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.inferredType})
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Field Well: Primary Measure / Y-Axis */}
        <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
          <label className="block text-slate-600 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Primary Metric (Measure)
          </label>
          <select
            value={config.metricCol}
            onChange={(e) => onUpdateConfig({ ...config, metricCol: e.target.value })}
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none cursor-pointer focus:border-violet-500"
          >
            <option value="__RECORD_COUNT__">Record Count</option>
            {measureCols.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Field Well: Secondary Measure (Optional) */}
        <div className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl">
          <label className="block text-slate-600 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Secondary Metric (Optional)
          </label>
          <select
            value={config.secondaryMetricCol || ''}
            onChange={(e) =>
              onUpdateConfig({ ...config, secondaryMetricCol: e.target.value || undefined })
            }
            className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none cursor-pointer focus:border-violet-500"
          >
            <option value="">None</option>
            {measureCols.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Aggregation Function */}
        <div>
          <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Aggregation Function
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'DISTINCT_COUNT'] as AggregationType[]).map(
              (agg) => (
                <button
                  type="button"
                  key={agg}
                  onClick={() => onUpdateConfig({ ...config, aggregation: agg })}
                  className={`py-1.5 px-2 text-[10px] rounded-lg border transition-all cursor-pointer ${
                    config.aggregation === agg
                      ? 'border-violet-600 bg-violet-600 text-white font-semibold'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  {agg}
                </button>
              )
            )}
          </div>
        </div>

        {/* Sorting */}
        <div>
          <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Sort Order
          </label>
          <select
            value={config.sort}
            onChange={(e) => onUpdateConfig({ ...config, sort: e.target.value as VisualConfig['sort'] })}
            className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 text-xs text-slate-900 outline-none cursor-pointer"
          >
            <option value="DESC">Value: High to Low (Descending)</option>
            <option value="ASC">Value: Low to High (Ascending)</option>
            <option value="ALPHA_ASC">Name: A to Z</option>
            <option value="ALPHA_DESC">Name: Z to A</option>
          </select>
        </div>

        {/* Width Grid Sizing */}
        <div>
          <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1 font-semibold">
            Grid Width
          </label>
          <div className="grid grid-cols-4 gap-1">
            {([1, 2, 3, 4] as const).map((w) => (
              <button
                type="button"
                key={w}
                onClick={() => onUpdateConfig({ ...config, width: w })}
                className={`py-1.5 text-[10px] rounded-lg border transition-all cursor-pointer ${
                  config.width === w
                    ? 'border-violet-600 bg-violet-600 text-white font-semibold'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                {w * 25}%
              </button>
            ))}
          </div>
        </div>

        {/* Display Toggles */}
        <div className="space-y-2.5 pt-2 border-t border-slate-200">
          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showLegend}
              onChange={(e) => onUpdateConfig({ ...config, showLegend: e.target.checked })}
              className="accent-violet-600"
            />
            <span className="text-xs text-slate-700">Display Legend</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showDataLabels}
              onChange={(e) => onUpdateConfig({ ...config, showDataLabels: e.target.checked })}
              className="accent-violet-600"
            />
            <span className="text-xs text-slate-700">Display Value Data Labels</span>
          </label>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70">
        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white text-xs font-semibold cursor-pointer"
        >
          Apply &amp; Close
        </button>
      </div>
    </div>
  );
};
