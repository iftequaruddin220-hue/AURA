import React from 'react';
import { Plus } from 'lucide-react';
import { DashboardDefinition, VisualConfig, CrossFilterState, DashboardTheme } from './types';
import { FilterBar } from './FilterBar';
import { KpiCardGrid } from './KpiCardGrid';
import { AiInsightsPanel } from './AiInsightsPanel';
import { VisualContainer } from './VisualContainer';
import { RawRow } from '../../types';

interface DashboardCanvasProps {
  dashboard: DashboardDefinition;
  rows: RawRow[];
  totalRowCount: number;
  filteredRowCount: number;
  isDesignMode: boolean;
  theme: DashboardTheme;
  activeCrossFilter: CrossFilterState | null;
  onUpdateFilter: (filterId: string, selectedValues: string[]) => void;
  onUpdateDatePreset: (filterId: string, preset: string) => void;
  onClearCrossFilter: () => void;
  onResetAllFilters: () => void;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string) => void;
  onOpenExplain: (config: VisualConfig) => void;
  onConfigureVisual: (config: VisualConfig) => void;
  onResizeWidth: (visualId: string, newWidth: 1 | 2 | 3 | 4) => void;
  onMoveVisual: (visualId: string, direction: 'up' | 'down') => void;
  onDuplicateVisual: (visualId: string) => void;
  onDeleteVisual: (visualId: string) => void;
  onOpenAddVisual: () => void;
}

export const DashboardCanvas: React.FC<DashboardCanvasProps> = ({
  dashboard,
  rows,
  totalRowCount,
  filteredRowCount,
  isDesignMode,
  theme,
  activeCrossFilter,
  onUpdateFilter,
  onUpdateDatePreset,
  onClearCrossFilter,
  onResetAllFilters,
  onSelectDataPoint,
  onDrillThrough,
  onOpenExplain,
  onConfigureVisual,
  onResizeWidth,
  onMoveVisual,
  onDuplicateVisual,
  onDeleteVisual,
  onOpenAddVisual,
}) => {
  return (
    <div className="space-y-6">
      {/* 1. Global Slicers & Cross-Filter Bar */}
      <FilterBar
        filters={dashboard.filters}
        activeCrossFilter={activeCrossFilter}
        deduplicatedRows={rows}
        filteredRowCount={filteredRowCount}
        totalRowCount={totalRowCount}
        onUpdateFilter={onUpdateFilter}
        onUpdateDatePreset={onUpdateDatePreset}
        onClearCrossFilter={onClearCrossFilter}
        onResetAllFilters={onResetAllFilters}
      />

      {/* 2. Top-Level Strategic KPI Scorecards */}
      <KpiCardGrid
        kpiMetrics={dashboard.kpiMetrics}
        rows={rows}
        dateCol={dashboard.dateCol}
        theme={theme}
      />

      {/* 3. Autonomous Executive Insights Panel */}
      <AiInsightsPanel insights={dashboard.insights || []} />

      {/* 4. Responsive 4-Column Bento Visual Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {dashboard.visuals.map((visual, idx) => (
          <VisualContainer
            key={`${visual.id || 'vis'}-${idx}`}
            config={visual}
            rows={rows}
            isDesignMode={isDesignMode}
            activeCrossFilter={activeCrossFilter}
            onSelectDataPoint={onSelectDataPoint}
            onDrillThrough={onDrillThrough}
            onOpenExplain={onOpenExplain}
            onConfigureVisual={onConfigureVisual}
            onResizeWidth={onResizeWidth}
            onMoveVisual={onMoveVisual}
            onDuplicateVisual={onDuplicateVisual}
            onDeleteVisual={onDeleteVisual}
          />
        ))}
      </div>

      {/* Add Visual Button at bottom of grid in Design Mode */}
      {isDesignMode && (
        <div className="flex justify-center pt-4">
          <button
            onClick={onOpenAddVisual}
            className="px-6 py-3 border-2 border-dashed border-[#1a1a1a]/40 hover:border-[#1a1a1a] bg-white text-[#1a1a1a] font-mono-space text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>Add Visualization to Bento Layout</span>
          </button>
        </div>
      )}
    </div>
  );
};
