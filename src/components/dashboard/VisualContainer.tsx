import React from 'react';
import {
  Sparkles,
  Sliders,
  Maximize2,
  ChevronDown,
  ChevronUp,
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
      ? 'bg-[#0f172a] text-white border-2 border-sky-400 shadow-md'
      : 'bg-[#1e293b] text-white border-[#334155] hover:border-slate-500 shadow-xs'
    : theme === 'minimal-contrast'
    ? isCrossFilterSource
      ? 'bg-white text-black border-2 border-black shadow-md'
      : 'bg-white text-black border border-black/40 hover:border-black'
    : isCrossFilterSource
    ? 'bg-white text-[#1a1a1a] border-2 border-[#1a1a1a] shadow-md ring-1 ring-[#1a1a1a]/10'
    : 'bg-white text-[#1a1a1a] border-[#e2e1de] hover:border-[#1a1a1a]/50 shadow-xs';
  const dividerClass = isDark ? 'border-slate-700' : 'border-[#e2e1de]';
  const mutedText = isDark ? 'text-slate-400' : 'text-[#1a1a1a]/55';
  const strongText = isDark ? 'text-white' : 'text-[#1a1a1a]';

  return (
    <div
      className={`border transition-all p-4 sm:p-5 flex flex-col justify-between ${widthClasses} ${cardSurface}`}
    >
      {/* Top Header of Card */}
      <div className={`flex items-start justify-between gap-2 mb-3 pb-2.5 border-b ${dividerClass}`}>
        <div>
          <div className="flex items-center space-x-2">
            <h3 className={`font-serif-cormorant text-lg sm:text-xl font-medium tracking-tight leading-snug ${strongText}`}>
              {config.title}
            </h3>
            {isCrossFilterSource && (
              <span className="text-[9px] font-mono-space font-bold bg-[#1a1a1a] text-white px-1.5 py-0.2">
                FILTER SOURCE
              </span>
            )}
          </div>
          {config.subtitle && (
            <p className={`text-[11px] font-mono-space mt-0.5 line-clamp-1 ${mutedText}`}>
              {config.subtitle}
            </p>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-1">
          <button
            onClick={() => onOpenExplain(config)}
            className="p-1 opacity-70 hover:opacity-100 hover:text-[#248a3d] hover:bg-[#248a3d]/10 transition-colors cursor-pointer"
            title="Explain with AURA (Deterministic Analysis)"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {isDesignMode && (
            <>
              <button
                onClick={() => onConfigureVisual(config)}
                className="p-1 opacity-70 hover:opacity-100 transition-colors cursor-pointer"
                title="Configure visual metrics and styling"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => {
                  const nextWidth = ((config.width % 4) + 1) as 1 | 2 | 3 | 4;
                  onResizeWidth(config.id, nextWidth);
                }}
                className="p-1 opacity-70 hover:opacity-100 transition-colors cursor-pointer font-mono-space text-[10px] font-bold"
                title={`Current width: ${config.width}/4. Click to cycle width.`}
              >
                {config.width}x
              </button>

              <button
                onClick={() => onMoveVisual(config.id, 'up')}
                className="p-1 opacity-70 hover:opacity-100 transition-colors cursor-pointer"
                title="Move visual up"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => onMoveVisual(config.id, 'down')}
                className="p-1 opacity-70 hover:opacity-100 transition-colors cursor-pointer"
                title="Move visual down"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => onDuplicateVisual(config.id)}
                className="p-1 opacity-70 hover:opacity-100 transition-colors cursor-pointer"
                title="Duplicate visual"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => onDeleteVisual(config.id)}
                className="p-1 text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 transition-colors cursor-pointer"
                title="Remove visual"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>
      </div>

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
      <div className={`mt-3 pt-2 border-t flex items-center justify-between text-[10px] font-mono-space ${dividerClass} ${mutedText}`}>
        <div className="flex items-center space-x-1.5 truncate">
          <span>Axis:</span>
          <span className={`font-bold ${strongText}`}>{config.dimensionCol}</span>
          <span>&bull;</span>
          <span>Metric:</span>
          <span className={`font-bold ${strongText}`}>
            {config.metricCol === '__RECORD_COUNT__' ? 'Record Count' : config.metricCol}
          </span>
          <span>({config.aggregation})</span>
        </div>
        <span className="capitalize">{config.type.replace('-', ' ')}</span>
      </div>
    </div>
  );
};
