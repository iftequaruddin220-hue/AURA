import React, { useMemo, useState } from 'react';
import { Filter, RotateCcw, X, Calendar, Search, ChevronDown, SlidersHorizontal } from 'lucide-react';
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
  onUpdateDateRange?: (filterId: string, range: { start: string; end: string } | undefined) => void;
  onUpdateNumericRange?: (
    filterId: string,
    range: { min?: number; max?: number } | undefined
  ) => void;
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
  onUpdateDateRange,
  onUpdateNumericRange,
  onClearCrossFilter,
  onResetAllFilters,
}) => {
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);
  const [searchTerms, setSearchTerms] = useState<Record<string, string>>({});

  // Cache distinct values per column for the active dataset
  const distinctByColumn = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const filter of filters) {
      if (filter.type !== 'dimension') continue;
      if (map.has(filter.column)) continue;
      const vals = new Set<string>();
      for (const r of deduplicatedRows) {
        const v = String(r[filter.column] !== undefined && r[filter.column] !== null ? r[filter.column] : '').trim();
        if (v) vals.add(v);
      }
      map.set(filter.column, Array.from(vals).sort((a, b) => a.localeCompare(b)));
    }
    return map;
  }, [filters, deduplicatedRows]);

  const hasAnyFilterActive =
    Boolean(activeCrossFilter) ||
    filters.some(
      (f) =>
        f.selectedValues.length > 0 ||
        (f.datePreset && f.datePreset !== 'ALL') ||
        Boolean(f.dateRange?.start || f.dateRange?.end) ||
        f.numericRange?.min !== undefined ||
        f.numericRange?.max !== undefined
    );

  const toggleMultiValue = (filter: DashboardFilter, val: string) => {
    const exists = filter.selectedValues.includes(val);
    const next = exists
      ? filter.selectedValues.filter((v) => v !== val)
      : [...filter.selectedValues, val];
    onUpdateFilter(filter.id, next);
  };

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 mb-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        {/* Left Section: Filter summary & active cross-filter */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center space-x-1.5 text-xs font-semibold text-slate-900">
            <Filter className="w-3.5 h-3.5 text-violet-600" />
            <span>Filters</span>
          </div>

          <span className="text-xs text-slate-500 tabular-nums">
            {filteredRowCount.toLocaleString()} of {totalRowCount.toLocaleString()} records
          </span>

          {activeCrossFilter && (
            <div className="flex items-center space-x-1.5 bg-slate-900 text-white px-2.5 py-1 rounded-lg text-xs">
              <span className="text-violet-300 font-semibold">Slice:</span>
              <span>
                {activeCrossFilter.dimensionCol} = &ldquo;{activeCrossFilter.value}&rdquo;
              </span>
              <button
                type="button"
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
        <div className="flex flex-wrap items-center gap-2">
          {filters.map((filter, idx) => {
            if (filter.type === 'date') {
              const isCustom = Boolean(filter.dateRange?.start || filter.dateRange?.end);
              return (
                <div
                  key={`${filter.id || 'date'}-${idx}`}
                  className="flex flex-wrap items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                >
                  <Calendar className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-slate-500 font-medium">{filter.label}:</span>
                  <select
                    aria-label={`Filter by ${filter.label}`}
                    value={isCustom ? 'CUSTOM' : filter.datePreset || 'ALL'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'CUSTOM') {
                        onUpdateDatePreset(filter.id, 'ALL');
                        onUpdateDateRange?.(filter.id, {
                          start: filter.dateRange?.start || '',
                          end: filter.dateRange?.end || '',
                        });
                      } else {
                        onUpdateDateRange?.(filter.id, undefined);
                        onUpdateDatePreset(filter.id, val);
                      }
                    }}
                    className="bg-transparent text-slate-900 outline-none cursor-pointer font-semibold"
                  >
                    <option value="ALL">All Time</option>
                    <option value="LAST_30">Last 30 Days</option>
                    <option value="LAST_90">Last 90 Days</option>
                    <option value="Q1">Q1</option>
                    <option value="Q2">Q2</option>
                    <option value="H1">H1</option>
                    <option value="H2">H2</option>
                    {onUpdateDateRange && <option value="CUSTOM">Custom Range</option>}
                  </select>

                  {onUpdateDateRange && (isCustom || openPopoverId === filter.id) && (
                    <div className="flex items-center gap-1 pl-1 border-l border-slate-200">
                      <input
                        type="date"
                        aria-label={`${filter.label} start date`}
                        value={filter.dateRange?.start || ''}
                        onChange={(e) =>
                          onUpdateDateRange(filter.id, {
                            start: e.target.value,
                            end: filter.dateRange?.end || '',
                          })
                        }
                        className="bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[11px] text-slate-800"
                      />
                      <span className="text-slate-400">to</span>
                      <input
                        type="date"
                        aria-label={`${filter.label} end date`}
                        value={filter.dateRange?.end || ''}
                        onChange={(e) =>
                          onUpdateDateRange(filter.id, {
                            start: filter.dateRange?.start || '',
                            end: e.target.value,
                          })
                        }
                        className="bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[11px] text-slate-800"
                      />
                    </div>
                  )}
                </div>
              );
            }

            if (filter.type === 'numeric' && onUpdateNumericRange) {
              return (
                <div
                  key={`${filter.id || 'num'}-${idx}`}
                  className="flex items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                  <span className="text-slate-500 font-medium">{filter.label}:</span>
                  <input
                    type="number"
                    aria-label={`${filter.label} minimum`}
                    placeholder="Min"
                    value={filter.numericRange?.min ?? ''}
                    onChange={(e) => {
                      const min = e.target.value === '' ? undefined : Number(e.target.value);
                      const max = filter.numericRange?.max;
                      onUpdateNumericRange(
                        filter.id,
                        min === undefined && max === undefined ? undefined : { min, max }
                      );
                    }}
                    className="w-16 bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums text-slate-800 outline-none"
                  />
                  <span className="text-slate-400">–</span>
                  <input
                    type="number"
                    aria-label={`${filter.label} maximum`}
                    placeholder="Max"
                    value={filter.numericRange?.max ?? ''}
                    onChange={(e) => {
                      const max = e.target.value === '' ? undefined : Number(e.target.value);
                      const min = filter.numericRange?.min;
                      onUpdateNumericRange(
                        filter.id,
                        min === undefined && max === undefined ? undefined : { min, max }
                      );
                    }}
                    className="w-16 bg-white border border-slate-200 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums text-slate-800 outline-none"
                  />
                </div>
              );
            }

            const options = distinctByColumn.get(filter.column) || [];
            if (options.length === 0) return null;

            const isOpen = openPopoverId === filter.id;
            const searchQuery = (searchTerms[filter.id] || '').trim().toLowerCase();
            const visibleOptions = searchQuery
              ? options.filter((opt) => opt.toLowerCase().includes(searchQuery))
              : options;

            const buttonLabel =
              filter.selectedValues.length === 0
                ? 'All'
                : filter.selectedValues.length === 1
                ? filter.selectedValues[0]
                : `${filter.selectedValues.length} selected`;

            return (
              <div key={`${filter.id || 'filter'}-${idx}`} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPopoverId(isOpen ? null : filter.id)}
                  aria-expanded={isOpen}
                  aria-label={`Filter by ${filter.label}`}
                  className={`flex items-center space-x-1.5 px-2.5 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                    filter.selectedValues.length > 0
                      ? 'bg-violet-50 border-violet-300 text-violet-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300'
                  }`}
                >
                  <span className="text-slate-500 font-medium">{filter.label}:</span>
                  <span className="font-semibold max-w-[120px] truncate">{buttonLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {isOpen && (
                  <div className="absolute right-0 mt-1.5 w-60 bg-white border border-slate-200 rounded-xl shadow-xl z-40 p-2 space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-slate-700">
                        {filter.label} ({options.length})
                      </span>
                      <div className="flex items-center gap-2">
                        {filter.selectedValues.length > 0 && (
                          <button
                            type="button"
                            onClick={() => onUpdateFilter(filter.id, [])}
                            className="text-[11px] font-medium text-violet-600 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setOpenPopoverId(null)}
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {options.length > 8 && (
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-2" />
                        <input
                          type="text"
                          value={searchTerms[filter.id] || ''}
                          onChange={(e) =>
                            setSearchTerms((prev) => ({ ...prev, [filter.id]: e.target.value }))
                          }
                          placeholder={`Search ${filter.label}...`}
                          className="w-full pl-7 pr-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-lg outline-none focus:border-violet-400"
                        />
                      </div>
                    )}

                    <div className="max-h-48 overflow-y-auto space-y-0.5">
                      {visibleOptions.slice(0, 120).map((opt) => {
                        const checked = filter.selectedValues.includes(opt);
                        return (
                          <label
                            key={opt}
                            className="flex items-center space-x-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 cursor-pointer text-xs text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMultiValue(filter, opt)}
                              className="accent-violet-600"
                            />
                            <span className="truncate">{opt}</span>
                          </label>
                        );
                      })}
                      {visibleOptions.length === 0 && (
                        <div className="text-[11px] text-slate-400 px-2 py-2">No matching values</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {hasAnyFilterActive && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="px-2.5 py-1.5 border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-xl text-xs font-semibold flex items-center space-x-1 transition-colors cursor-pointer"
              title="Reset all filters and cross-filters"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
