import React from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { DashboardDefinition, VisualConfig, CrossFilterState, DashboardTheme } from './types';
import { FilterBar } from './FilterBar';
import { KpiCardGrid } from './KpiCardGrid';
import { AiInsightsPanel } from './AiInsightsPanel';
import { VisualContainer } from './VisualContainer';
import { RawRow } from '../../types';

interface DashboardCanvasProps {
  dashboard: DashboardDefinition;
  rows: RawRow[];
  allRows?: RawRow[];
  dateFilterNotice?: string | null;
  totalRowCount: number;
  filteredRowCount: number;
  isDesignMode: boolean;
  theme: DashboardTheme;
  activeCrossFilter: CrossFilterState | null;
  onUpdateFilter: (filterId: string, selectedValues: string[]) => void;
  onUpdateDatePreset: (filterId: string, preset: string) => void;
  onUpdateDateRange?: (filterId: string, range: { start: string; end: string } | undefined) => void;
  onUpdateNumericRange?: (
    filterId: string,
    range: { min?: number; max?: number } | undefined
  ) => void;
  onClearCrossFilter: () => void;
  onResetAllFilters: () => void;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string, metricCol?: string) => void;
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
  allRows,
  dateFilterNotice,
  totalRowCount,
  filteredRowCount,
  isDesignMode,
  theme,
  activeCrossFilter,
  onUpdateFilter,
  onUpdateDatePreset,
  onUpdateDateRange,
  onUpdateNumericRange,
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
    <div className="space-y-5">
      {/* 1. Global Slicers & Cross-Filter Bar */}
      <FilterBar
        filters={dashboard.filters}
        activeCrossFilter={activeCrossFilter}
        deduplicatedRows={allRows || rows}
        filteredRowCount={filteredRowCount}
        totalRowCount={totalRowCount}
        onUpdateFilter={onUpdateFilter}
        onUpdateDatePreset={onUpdateDatePreset}
        onUpdateDateRange={onUpdateDateRange}
        onUpdateNumericRange={onUpdateNumericRange}
        onClearCrossFilter={onClearCrossFilter}
        onResetAllFilters={onResetAllFilters}
      />

      {/* Explicit Date-Filter Notice when date column has no parseable dates */}
      {dateFilterNotice && (
        <div
          role="status"
          className="bg-amber-50 border border-amber-300 rounded-2xl px-4 py-3 text-xs text-amber-950 flex items-center justify-between gap-3"
        >
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{dateFilterNotice}</span>
          </div>
          <button
            type="button"
            onClick={onResetAllFilters}
            className="px-3 py-1 rounded-lg border border-amber-700 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer shrink-0"
          >
            Reset Filters
          </button>
        </div>
      )}

      {/* Soft Bento Neutral Surface */}
      <div className="bg-[#f2f2f5] border border-slate-200/80 rounded-[24px] p-5 sm:p-6 space-y-5">
        {/* 2. Top-Level Strategic KPI Scorecards */}
        <KpiCardGrid
          kpiMetrics={dashboard.kpiMetrics}
          rows={rows}
          dateCol={dashboard.dateCol}
          currencySymbol={dashboard.currencySymbol}
          theme={theme}
        />

        {/* 3. Deterministic Executive Insights Panel */}
        <AiInsightsPanel insights={dashboard.insights || []} />

        {/* 4. Responsive 4-Column Bento Visual Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {dashboard.visuals.map((visual, idx) => (
            <VisualContainer
              key={`${visual.id || 'vis'}-${idx}`}
              config={visual}
              rows={rows}
              theme={theme}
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
          <div className="flex justify-center pt-3">
            <button
              type="button"
              onClick={onOpenAddVisual}
              className="px-5 py-2.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-violet-500 bg-white text-slate-800 text-xs font-semibold flex items-center space-x-2 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 text-violet-600" />
              <span>Add Visualization to Bento Layout</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
