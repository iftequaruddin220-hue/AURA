import React from 'react';
import { Filter, RotateCcw, X, Calendar, Search } from 'lucide-react';
import { DashboardFilter, CrossFilterState } from './types';
import { RawRow } from '../../types';

interface FilterBarProps {
  filters: DashboardFilter[];
  activeCrossFilter: CrossFilterState | null;
  deduplicatedRows: RawRow[];
  filteredRowCount: number;
  totalRowCount: number;
  onUpdateFilter: (filterId: string, selectedValues: string[]) => void;
  onUpdateDatePreset: (filterId: string, preset: string) => void;
  onClearCrossFilter: () => void;
  onResetAllFilters: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  activeCrossFilter,
  deduplicatedRows,
  filteredRowCount,
  totalRowCount,
  onUpdateFilter,
  onUpdateDatePreset,
  onClearCrossFilter,
  onResetAllFilters,
}) => {
  // Get distinct values for a given dimension column
  const getDistinctValues = (column: string): string[] => {
    const vals = new Set<string>();
    for (const r of deduplicatedRows) {
      const v = String(r[column] !== undefined && r[column] !== null ? r[column] : '').trim();
      if (v) vals.add(v);
    }
    return Array.from(vals).sort();
  };

  const hasAnyFilterActive =
    Boolean(activeCrossFilter) ||
    filters.some((f) => f.selectedValues.length > 0 || (f.datePreset && f.datePreset !== 'ALL'));

  return (
    <div className="bg-white border border-[#e2e1de] p-3 sm:p-4 mb-6 shadow-xs">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Left Section: Active Slicers Label & Counts */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center space-x-1.5 text-xs font-mono-space font-bold text-[#1a1a1a]">
            <Filter className="w-3.5 h-3.5 text-[#1a1a1a]" />
            <span>Interactive Filters</span>
          </div>

          <span className="text-[11px] font-mono-space text-[#1a1a1a]/60">
            ({filteredRowCount.toLocaleString()} of {totalRowCount.toLocaleString()} records active)
          </span>

          {/* Active Cross Filter Indicator */}
          {activeCrossFilter && (
            <div className="flex items-center space-x-1.5 bg-[#1a1a1a] text-white px-2.5 py-1 text-xs font-mono-space animate-in fade-in">
              <span className="text-amber-300 font-bold">Cross-Filtered:</span>
              <span>
                {activeCrossFilter.dimensionCol} = "{activeCrossFilter.value}"
              </span>
              <button
                onClick={onClearCrossFilter}
                className="ml-1 hover:text-rose-300 transition-colors cursor-pointer"
                title="Clear cross-filter"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Right Section: Filter Controls & Reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          {filters.map((filter, idx) => {
            if (filter.type === 'date') {
              return (
                <div
                  key={`${filter.id || 'date'}-${idx}`}
                  className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1.5 border border-[#1a1a1a] text-xs font-mono-space"
                >
                  <Calendar className="w-3 h-3 text-[#1a1a1a]/50" />
                  <span className="text-[#1a1a1a]/50 uppercase">{filter.label}:</span>
                  <select
                    aria-label={`Filter by ${filter.label}`}
                    value={filter.datePreset || 'ALL'}
                    onChange={(e) => onUpdateDatePreset(filter.id, e.target.value)}
                    className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold"
                  >
                    <option value="ALL">All Time</option>
                    <option value="LAST_30">Last 30 Days</option>
                    <option value="LAST_90">Last 90 Days</option>
                    <option value="Q1">Q1 Performance</option>
                    <option value="Q2">Q2 Performance</option>
                    <option value="H1">First Half (H1)</option>
                    <option value="H2">Second Half (H2)</option>
                  </select>
                </div>
              );
            }

            const options = getDistinctValues(filter.column);
            if (options.length === 0) return null;

            const selectedVal = filter.selectedValues[0] || 'ALL';

            return (
              <div
                key={`${filter.id || 'filter'}-${idx}`}
                className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1.5 border border-[#1a1a1a] text-xs font-mono-space"
              >
                <span className="text-[#1a1a1a]/50 uppercase">{filter.label}:</span>
                <select
                  aria-label={`Filter by ${filter.label}`}
                  value={selectedVal}
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateFilter(filter.id, val === 'ALL' ? [] : [val]);
                  }}
                  className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold"
                >
                  <option value="ALL">All {filter.label}s</option>
                  {options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}

          {/* Reset Filters */}
          {hasAnyFilterActive && (
            <button
              onClick={onResetAllFilters}
              className="px-2.5 py-1.5 border border-rose-700 text-rose-700 bg-rose-50/50 hover:bg-rose-100 text-xs font-mono-space font-bold flex items-center space-x-1 transition-colors cursor-pointer"
              title="Reset all filters and cross-filters"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
