import React, { useState } from 'react';
import { X, BarChart3, LineChart, PieChart, ScatterChart, Table as TableIcon, Plus } from 'lucide-react';
import { VisualType, VisualConfig } from './types';
import { DatasetState } from '../../types';

interface AddVisualModalProps {
  isOpen: boolean;
  dataset: DatasetState;
  onClose: () => void;
  onAddVisual: (visual: VisualConfig) => void;
}

export const AddVisualModal: React.FC<AddVisualModalProps> = ({
  isOpen,
  dataset,
  onClose,
  onAddVisual,
}) => {
  const { columnProfiles } = dataset;
  const measureCols = columnProfiles
    .filter((p) => p.semanticCategory === 'MEASURE' || p.semanticCategory === 'CURRENCY' || p.inferredType === 'number')
    .map((p) => p.name);

  const dimensionCols = columnProfiles
    .filter((p) => p.semanticCategory !== 'MEASURE' && p.inferredType !== 'number')
    .map((p) => p.name);

  const [title, setTitle] = useState('');
  const [selectedType, setSelectedType] = useState<VisualType>('bar');
  const [dimension, setDimension] = useState(dimensionCols[0] || 'Category');
  const [metric, setMetric] = useState(measureCols[0] || 'Sales');
  const [width, setWidth] = useState<1 | 2 | 3 | 4>(2);

  if (!isOpen) return null;

  const visualTypes: { type: VisualType; label: string; desc: string; icon: any }[] = [
    { type: 'bar', label: 'Vertical Column', desc: 'Ranked comparisons & discrete categories', icon: BarChart3 },
    { type: 'horizontal-bar', label: 'Horizontal Bar', desc: 'Long category labels & rankings', icon: BarChart3 },
    { type: 'area', label: 'Area Trend', desc: 'Time series & cumulative run-rate trajectories', icon: LineChart },
    { type: 'line', label: 'Line Trajectory', desc: 'Continuous temporal trends & rates', icon: LineChart },
    { type: 'donut', label: 'Donut Composition', desc: 'Part-to-whole dimensional distribution', icon: PieChart },
    { type: 'table', label: 'Matrix Table', desc: 'High-density multi-metric scorecards', icon: TableIcon },
    { type: 'scatter', label: 'Scatter Correlation', desc: 'Bivariate dispersion & cluster analysis', icon: ScatterChart },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newVisual: VisualConfig = {
      id: `vis-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      title: title.trim() || `${metric} by ${dimension}`,
      subtitle: `${selectedType.toUpperCase()} breakdown evaluated deterministically`,
      type: selectedType,
      metricCol: metric,
      dimensionCol: dimension,
      aggregation: 'SUM',
      sort: 'DESC',
      width,
      showLegend: selectedType === 'donut',
      showDataLabels: selectedType === 'bar' || selectedType === 'horizontal-bar',
    };
    onAddVisual(newVisual);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border-2 border-[#1a1a1a] shadow-2xl max-w-xl w-full">
        {/* Header */}
        <div className="p-4 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="p-1 bg-[#1a1a1a] text-white">
              <Plus className="w-4 h-4" />
            </div>
            <h3 className="font-serif-cormorant text-xl font-normal text-[#1a1a1a]">
              Add New Visualization
            </h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs font-mono-space">
          {/* Visual Type Picker */}
          <div>
            <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-2 font-bold">
              Select Chart Pattern
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {visualTypes.map((vt) => {
                const Icon = vt.icon;
                const isSelected = selectedType === vt.type;
                return (
                  <button
                    type="button"
                    key={vt.type}
                    onClick={() => setSelectedType(vt.type)}
                    className={`p-2.5 border text-left flex items-start space-x-2.5 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white'
                        : 'border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a] hover:border-[#1a1a1a]'
                    }`}
                  >
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                    <div>
                      <div className="font-bold">{vt.label}</div>
                      <div className={`text-[10px] ${isSelected ? 'text-white/70' : 'text-[#1a1a1a]/50'}`}>
                        {vt.desc}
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
              <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
                Dimension (X-Axis)
              </label>
              <select
                value={dimension}
                onChange={(e) => setDimension(e.target.value)}
                className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none"
              >
                {columnProfiles.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name} ({c.inferredType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
                Metric (Y-Axis)
              </label>
              <select
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
                className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none"
              >
                {measureCols.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Title & Width */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
                Custom Title (Optional)
              </label>
              <input
                type="text"
                placeholder={`${metric} by ${dimension}`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none"
              />
            </div>

            <div>
              <label className="block text-[#1a1a1a]/60 uppercase tracking-wider text-[10px] mb-1 font-bold">
                Width
              </label>
              <select
                value={width}
                onChange={(e) => setWidth(Number(e.target.value) as any)}
                className="w-full bg-[#f8f7f4] border border-[#1a1a1a] p-2 text-xs font-mono-space outline-none"
              >
                <option value={1}>25% (1 col)</option>
                <option value={2}>50% (2 cols)</option>
                <option value={3}>75% (3 cols)</option>
                <option value={4}>100% (Full width)</option>
              </select>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-4 border-t border-[#e2e1de] flex justify-end space-x-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#1a1a1a] text-xs font-mono-space font-bold hover:bg-[#f8f7f4] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#1a1a1a] text-white text-xs font-mono-space font-bold hover:bg-black cursor-pointer"
            >
              Add Visual to Canvas
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
