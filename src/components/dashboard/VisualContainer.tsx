import React, { useState } from 'react';
import {
  Sparkles,
  Sliders,
  Copy,
  Trash2,
  ArrowDown,
  ArrowUp,
  Info,
} from 'lucide-react';
import { VisualConfig, CrossFilterState } from './types';
import { ChartRenderer } from './ChartRenderer';
import { RawRow } from '../../types';

interface VisualContainerProps {
  config: VisualConfig;
  rows: RawRow[];
  isDesignMode: boolean;
  theme?: string;
  activeCrossFilter: CrossFilterState | null;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string, metricCol?: string) => void;
  onOpenExplain: (config: VisualConfig) => void;
  onConfigureVisual: (config: VisualConfig) => void;
  onResizeWidth: (visualId: string, newWidth: 1 | 2 | 3 | 4) => void;
  onMoveVisual: (visualId: string, direction: 'up' | 'down') => void;
  onDuplicateVisual: (visualId: string) => void;
  onDeleteVisual: (visualId: string) => void;
}

export const VisualContainer: React.FC<VisualContainerProps> = ({
  config,
  rows,
  isDesignMode,
  theme = 'aura-light',
  activeCrossFilter,
  onSelectDataPoint,
  onDrillThrough,
  onOpenExplain,
  onConfigureVisual,
  onResizeWidth,
  onMoveVisual,
  onDuplicateVisual,
  onDeleteVisual,
}) => {
  const [showRationale, setShowRationale] = useState(false);

  const widthClasses = {
    1: 'col-span-1',
    2: 'col-span-1 lg:col-span-2',
    3: 'col-span-1 lg:col-span-3',
    4: 'col-span-1 lg:col-span-4',
  }[config.width || 2];

  const isCrossFilterSource = activeCrossFilter?.sourceVisualId === config.id;
  const isDark = theme === 'executive-navy' || theme === 'midnight-modern';
  const cardSurface = isDark
    ? isCrossFilterSource
      ? 'bg-[#0f172a] text-white border-2 border-violet-400 shadow-md'
      : 'bg-[#1e293b] text-white border-[#334155] hover:border-slate-500'
    : theme === 'minimal-contrast'
    ? isCrossFilterSource
      ? 'bg-white text-black border-2 border-black shadow-md'
      : 'bg-white text-black border border-black/40 hover:border-black'
    : isCrossFilterSource
    ? 'bg-white text-slate-900 border-2 border-violet-600 shadow-sm'
    : 'bg-white text-slate-900 border-[#e4e4ec] hover:border-slate-300';
  const dividerClass = isDark ? 'border-slate-700' : 'border-slate-100';
  const mutedText = isDark ? 'text-slate-400' : 'text-slate-500';
  const strongText = isDark ? 'text-white' : 'text-slate-900';

  return (
    <div
      className={`border rounded-2xl transition-all p-5 flex flex-col justify-between ${widthClasses} ${cardSurface}`}
    >
      {/* Top Header of Card */}
      <div className={`flex items-start justify-between gap-2 mb-3 pb-3 border-b ${dividerClass}`}>
        <div className="min-w-0">
          <div className="flex items-center space-x-2">
            <h3 className={`text-base font-bold tracking-tight leading-snug truncate ${strongText}`}>
              {config.title}
            </h3>
            {isCrossFilterSource && (
              <span className="text-[10px] font-semibold text-violet-600 shrink-0">Active slice</span>
            )}
          </div>
          {config.subtitle && (
            <p className={`text-xs mt-0.5 line-clamp-1 ${mutedText}`}>{config.subtitle}</p>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowRationale((prev) => !prev)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showRationale
                ? 'bg-violet-50 text-violet-700'
                : 'opacity-70 hover:opacity-100 hover:bg-slate-100/70'
            }`}
            title="Why this visual?"
          >
            <Info className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onOpenExplain(config)}
            className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:text-violet-600 hover:bg-violet-50 transition-colors cursor-pointer"
            title="Show calculation evidence"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {isDesignMode && (
            <>
              <button
                type="button"
                onClick={() => onConfigureVisual(config)}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-slate-100/70 transition-colors cursor-pointer"
                title="Configure visual metrics and styling"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextWidth = ((config.width % 4) + 1) as 1 | 2 | 3 | 4;
                  onResizeWidth(config.id, nextWidth);
                }}
                className="px-1.5 py-1 rounded-lg opacity-70 hover:opacity-100 hover:bg-slate-100/70 transition-colors cursor-pointer text-[10px] font-semibold tabular-nums"
                title={`Current width: ${config.width}/4. Click to cycle width.`}
              >
                {config.width}/4
              </button>

              <button
                type="button"
                onClick={() => onMoveVisual(config.id, 'up')}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-slate-100/70 transition-colors cursor-pointer"
                title="Move visual up"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onMoveVisual(config.id, 'down')}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-slate-100/70 transition-colors cursor-pointer"
                title="Move visual down"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onDuplicateVisual(config.id)}
                className="p-1.5 rounded-lg opacity-70 hover:opacity-100 hover:bg-slate-100/70 transition-colors cursor-pointer"
                title="Duplicate visual"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => onDeleteVisual(config.id)}
                className="p-1.5 rounded-lg text-rose-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                title="Remove visual"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

      {showRationale && (
        <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-1">
          <div className="font-semibold text-slate-800">Why this visual?</div>
          <p>
            {config.rationale ||
              `Visualizes ${config.aggregation}(${config.metricCol === '__RECORD_COUNT__' ? 'records' : config.metricCol}) across ${config.dimensionCol}.`}
          </p>
        </div>
      )}

      {/* Chart Canvas */}
      <div className="flex-1 w-full min-h-[260px] pt-1">
        <ChartRenderer
          config={config}
          rows={rows}
          theme={theme}
          activeCrossFilter={activeCrossFilter}
          onSelectDataPoint={onSelectDataPoint}
          onDrillThrough={onDrillThrough}
        />
      </div>

      {/* Card Footer */}
      <div
        className={`mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] ${dividerClass} ${mutedText}`}
      >
        <div className="flex items-center space-x-1.5 truncate">
          <span className={`font-semibold ${strongText}`}>{config.dimensionCol}</span>
          <span>&times;</span>
          <span className={`font-semibold ${strongText}`}>
            {config.metricCol === '__RECORD_COUNT__' ? 'Record Count' : config.metricCol}
          </span>
          <span>({config.aggregation})</span>
        </div>
        <span className="capitalize">{config.type.replace('-', ' ')}</span>
      </div>
    </div>
  );
};
