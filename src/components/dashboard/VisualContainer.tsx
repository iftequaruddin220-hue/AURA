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
  activeCrossFilter: CrossFilterState | null;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string) => void;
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
  // Width class mapping
  const widthClasses = {
    1: 'col-span-1',
    2: 'col-span-1 lg:col-span-2',
    3: 'col-span-1 lg:col-span-3',
    4: 'col-span-1 lg:col-span-4',
  }[config.width || 2];

  const isCrossFilterSource = activeCrossFilter?.sourceVisualId === config.id;

  return (
    <div
      className={`bg-white border transition-all p-4 sm:p-5 flex flex-col justify-between ${widthClasses} ${
        isCrossFilterSource
          ? 'border-2 border-[#1a1a1a] shadow-md ring-1 ring-[#1a1a1a]/10'
          : 'border-[#e2e1de] hover:border-[#1a1a1a]/50 shadow-xs'
      }`}
    >
      {/* Top Header of Card */}
      <div className="flex items-start justify-between gap-2 mb-3 pb-2.5 border-b border-[#e2e1de]">
        <div>
          <div className="flex items-center space-x-2">
            <h3 className="font-serif-cormorant text-lg sm:text-xl font-medium text-[#1a1a1a] tracking-tight leading-snug">
              {config.title}
            </h3>
            {isCrossFilterSource && (
              <span className="text-[9px] font-mono-space font-bold bg-[#1a1a1a] text-white px-1.5 py-0.2">
                FILTER SOURCE
              </span>
            )}
          </div>
          {config.subtitle && (
            <p className="text-[11px] font-mono-space text-[#1a1a1a]/55 mt-0.5 line-clamp-1">
              {config.subtitle}
            </p>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center space-x-1">
          {/* Explain with AURA */}
          <button
            onClick={() => onOpenExplain(config)}
            className="p-1 text-[#1a1a1a]/60 hover:text-[#248a3d] hover:bg-[#248a3d]/10 transition-colors cursor-pointer"
            title="Explain with AURA (Deterministic AI Analysis)"
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          {/* Design Mode controls */}
          {isDesignMode && (
            <>
              {/* Properties Config */}
              <button
                onClick={() => onConfigureVisual(config)}
                className="p-1 text-[#1a1a1a]/60 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                title="Configure visual metrics and styling"
              >
                <Sliders className="w-3.5 h-3.5" />
              </button>

              {/* Resize Width Toggle */}
              <button
                onClick={() => {
                  const nextWidth = ((config.width % 4) + 1) as 1 | 2 | 3 | 4;
                  onResizeWidth(config.id, nextWidth);
                }}
                className="p-1 text-[#1a1a1a]/60 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer font-mono-space text-[10px] font-bold"
                title={`Current width: ${config.width}/4. Click to cycle width.`}
              >
                {config.width}x
              </button>

              {/* Move up */}
              <button
                onClick={() => onMoveVisual(config.id, 'up')}
                className="p-1 text-[#1a1a1a]/60 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                title="Move visual up"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>

              {/* Move down */}
              <button
                onClick={() => onMoveVisual(config.id, 'down')}
                className="p-1 text-[#1a1a1a]/60 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                title="Move visual down"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>

              {/* Duplicate */}
              <button
                onClick={() => onDuplicateVisual(config.id)}
                className="p-1 text-[#1a1a1a]/60 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                title="Duplicate visual"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              {/* Delete */}
              <button
                onClick={() => onDeleteVisual(config.id)}
                className="p-1 text-rose-600/70 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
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
          activeCrossFilter={activeCrossFilter}
          onSelectDataPoint={onSelectDataPoint}
          onDrillThrough={onDrillThrough}
        />
      </div>

      {/* Card Footer: Active Dimension and Metric Badges */}
      <div className="mt-3 pt-2 border-t border-[#e2e1de]/60 flex items-center justify-between text-[10px] font-mono-space text-[#1a1a1a]/50">
        <div className="flex items-center space-x-1.5 truncate">
          <span>Axis:</span>
          <span className="font-bold text-[#1a1a1a]">{config.dimensionCol}</span>
          <span>&bull;</span>
          <span>Metric:</span>
          <span className="font-bold text-[#1a1a1a]">{config.metricCol}</span>
          <span>({config.aggregation})</span>
        </div>
        <span className="capitalize">{config.type.replace('-', ' ')}</span>
      </div>
    </div>
  );
};
