import React from 'react';
import {
  X,
  Sliders,
  Type,
  Layers,
  BarChart3,
  PieChart,
  LineChart,
  Table as TableIcon,
  ScatterChart,
  ArrowDownUp,
  Check,
} from 'lucide-react';
import { VisualConfig, VisualType, AggregationType } from './types';
import { DatasetState } from '../../types';

interface PropertiesPanelProps {
  config: VisualConfig | null;
  dataset: DatasetState;
  onClose: () => void;
  onUpdateConfig: (updated: VisualConfig) => void;
}

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({
  config,
  dataset,
  onClose,
  onUpdateConfig,
}) => {
  if (!config) return null;

  const { columnProfiles } = dataset;
  const measureCols = columnProfiles
    .filter((p) => p.semanticCategory === 'MEASURE' || p.semanticCategory === 'CURRENCY' || p.inferredType === 'number')
    .map((p) => p.name);

  const dimensionCols = columnProfiles
    .filter((p) => p.semanticCategory !== 'MEASURE' && p.inferredType !== 'number')
    .map((p) => p.name);

  const visualTypes: { type: VisualType; label: string; icon: any }[] = [
    { type: 'bar', label: 'Column', icon: BarChart3 },
    { type: 'horizontal-bar', label: 'Bar', icon: BarChart3 },
    { type: 'line', label: 'Line', icon: LineChart },
    { type: 'area', label: 'Area', icon: LineChart },
    { type: 'donut', label: 'Donut', icon: PieChart },
    { type: 'scatter', label: 'Scatter', icon: ScatterChart },
    { type: 'table', label: 'Matrix', icon: TableIcon },
  ];

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-sm bg-white border-l-2 border-[#1a1a1a] shadow-2xl flex flex-col animate-in slide-in-from-right-4">
      {/* Header */}
      <div className="p-4 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <Sliders className="w-4 h-4 text-[#1a1a1a]" />
          <h3 className="font-serif-cormorant text-lg font-medium text-[#1a1a1a]">
            Visual Properties &amp; Field Well
          </h3>
        </div>
        <button onClick={onClose} className="p-1 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Settings Form Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6 text-xs font-mono-space">
        {/* Title & Subtitle */}
        <div>
          <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Visual Title
          </label>
          <input
            type="text"
            value={config.title}
            onChange={(e) => onUpdateConfig({ ...config, title: e.target.value })}
            className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none"
          />
          <input
            type="text"
            placeholder="Optional subtitle..."
            value={config.subtitle || ''}
            onChange={(e) => onUpdateConfig({ ...config, subtitle: e.target.value })}
            className="w-full bg-[#f8f7f4] border border-[#e2e1de] p-2 text-[11px] font-mono-space outline-none mt-1"
          />
        </div>

        {/* Visual Type Selector */}
        <div>
          <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1.5 font-bold">
            Visualization Type
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {visualTypes.map((vt) => {
              const Icon = vt.icon;
              const isSelected = config.type === vt.type;
              return (
                <button
                  key={vt.type}
                  onClick={() => onUpdateConfig({ ...config, type: vt.type })}
                  className={`p-2 border text-left flex items-center space-x-2 transition-all cursor-pointer ${
                    isSelected
                      ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white font-bold'
                      : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a] hover:border-[#1a1a1a]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{vt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Field Well: Dimension / X-Axis */}
        <div className="p-3 bg-[#f8f7f4] border border-[#e2e1de]">
          <label className="block text-[#1a1a1a]/80 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Dimension (Axis / Slices)
          </label>
          <select
            value={config.dimensionCol}
            onChange={(e) => onUpdateConfig({ ...config, dimensionCol: e.target.value })}
            className="w-full bg-white border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none cursor-pointer"
          >
            {columnProfiles.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.inferredType})
              </option>
            ))}
          </select>
        </div>

        {/* Field Well: Primary Measure / Y-Axis */}
        <div className="p-3 bg-[#f8f7f4] border border-[#e2e1de]">
          <label className="block text-[#1a1a1a]/80 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Primary Metric (Measure)
          </label>
          <select
            value={config.metricCol}
            onChange={(e) => onUpdateConfig({ ...config, metricCol: e.target.value })}
            className="w-full bg-white border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none cursor-pointer"
          >
            {measureCols.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {/* Field Well: Secondary Measure (Optional) */}
        <div className="p-3 bg-[#f8f7f4] border border-[#e2e1de]">
          <label className="block text-[#1a1a1a]/80 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Secondary Metric (Optional)
          </label>
          <select
            value={config.secondaryMetricCol || ''}
            onChange={(e) => onUpdateConfig({ ...config, secondaryMetricCol: e.target.value || undefined })}
            className="w-full bg-white border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none cursor-pointer"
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
          <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Aggregation Function
          </label>
          <div className="grid grid-cols-3 gap-1">
            {(['SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'DISTINCT_COUNT'] as AggregationType[]).map((agg) => (
              <button
                key={agg}
                onClick={() => onUpdateConfig({ ...config, aggregation: agg })}
                className={`py-1.5 px-2 text-[10px] border transition-all cursor-pointer ${
                  config.aggregation === agg
                    ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white font-bold'
                    : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a] hover:border-[#1a1a1a]'
                }`}
              >
                {agg}
              </button>
            ))}
          </div>
        </div>

        {/* Sorting */}
        <div>
          <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Sort Order
          </label>
          <select
            value={config.sort}
            onChange={(e) => onUpdateConfig({ ...config, sort: e.target.value as any })}
            className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none cursor-pointer"
          >
            <option value="DESC">Value: High to Low (Descending)</option>
            <option value="ASC">Value: Low to High (Ascending)</option>
            <option value="ALPHA_ASC">Name: A to Z</option>
            <option value="ALPHA_DESC">Name: Z to A</option>
          </select>
        </div>

        {/* Width Grid Sizing */}
        <div>
          <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
            Grid Width
          </label>
          <div className="grid grid-cols-4 gap-1">
            {([1, 2, 3, 4] as const).map((w) => (
              <button
                key={w}
                onClick={() => onUpdateConfig({ ...config, width: w })}
                className={`py-1.5 text-[10px] border transition-all cursor-pointer ${
                  config.width === w
                    ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white font-bold'
                    : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a]'
                }`}
              >
                {w * 25}%
              </button>
            ))}
          </div>
        </div>

        {/* Display Toggles */}
        <div className="space-y-2 pt-2 border-t border-[#e2e1de]">
          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showLegend}
              onChange={(e) => onUpdateConfig({ ...config, showLegend: e.target.checked })}
              className="accent-[#1a1a1a]"
            />
            <span className="text-xs">Display Legend</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showDataLabels}
              onChange={(e) => onUpdateConfig({ ...config, showDataLabels: e.target.checked })}
              className="accent-[#1a1a1a]"
            />
            <span className="text-xs">Display Value Data Labels</span>
          </label>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-[#e2e1de] bg-[#f8f7f4]">
        <button
          onClick={onClose}
          className="w-full btn-black text-center py-2 text-xs font-mono-space cursor-pointer"
        >
          Apply &amp; Close
        </button>
      </div>
    </div>
  );
};
