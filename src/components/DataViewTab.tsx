import React, { useState } from 'react';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Database,
  Layers,
  Trash2,
} from 'lucide-react';
import { DatasetState, ColumnProfile } from '../types';

interface DataViewTabProps {
  dataset: DatasetState;
  onDeleteDuplicates?: (mode: 'exact' | 'primaryKey', keyColumn?: string) => void;
}

export const DataViewTab: React.FC<DataViewTabProps> = ({ dataset, onDeleteDuplicates }) => {
  const [dataViewMode, setDataViewMode] = useState<'cleaned' | 'raw'>('cleaned');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedColumn, setSelectedColumn] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 20;

  const activeRows = dataViewMode === 'cleaned' ? dataset.cleanedRows : dataset.rawRows;
  const columns = dataset.columnProfiles.map((p) => p.name);

  // Filter rows by search query
  const filteredRows = React.useMemo(() => {
    if (!searchQuery.trim()) return activeRows;
    const q = searchQuery.toLowerCase();
    return activeRows.filter((row) =>
      Object.values(row).some((val) => String(val).toLowerCase().includes(q))
    );
  }, [activeRows, searchQuery]);

  const totalPages = Math.ceil(filteredRows.length / pageSize) || 1;
  const paginatedRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const activeProfile = dataset.columnProfiles.find((p) => p.name === selectedColumn) || dataset.columnProfiles[0];

  return (
    <div className="space-y-6 pb-12">
      {/* Top Controls Bar */}
      <div className="bg-white border border-[#e2e1de] p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        {/* Layer Toggle */}
        <div className="flex items-center space-x-2">
          <button
            onClick={() => {
              setDataViewMode('cleaned');
              setCurrentPage(1);
            }}
            className={dataViewMode === 'cleaned' ? 'btn-black' : 'btn-outline'}
          >
            <Database className="w-3.5 h-3.5" />
            <span>Cleaned ({dataset.cleanedRows.length})</span>
          </button>

          <button
            onClick={() => {
              setDataViewMode('raw');
              setCurrentPage(1);
            }}
            className={dataViewMode === 'raw' ? 'btn-black' : 'btn-outline'}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Raw Input ({dataset.rawRows.length})</span>
          </button>

          {onDeleteDuplicates && dataset.qualityReport.duplicateRowCount > 0 && (
            <button
              onClick={() => onDeleteDuplicates('exact')}
              className="btn-outline !py-1.5 !px-3 text-xs flex items-center space-x-1.5 border-rose-300 text-rose-800 bg-rose-50/50 hover:bg-rose-100/70 cursor-pointer"
              title="Delete duplicate records from dataset"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-600" />
              <span>Delete Duplicate Rows ({dataset.qualityReport.duplicateRowCount})</span>
            </button>
          )}

          {onDeleteDuplicates && dataset.qualityReport.duplicateIdsCount > 0 && (
            <button
              onClick={() => onDeleteDuplicates('primaryKey')}
              className="btn-outline !py-1.5 !px-3 text-xs flex items-center space-x-1.5 border-amber-300 text-amber-800 bg-amber-50/50 hover:bg-amber-100/70 cursor-pointer"
              title="Deduplicate primary key collisions"
            >
              <Layers className="w-3.5 h-3.5 text-amber-600" />
              <span>Deduplicate Keys ({dataset.qualityReport.duplicateIdsCount})</span>
            </button>
          )}
        </div>

        {/* Search Bar */}
        <div className="flex-1 max-w-md relative">
          <Search className="w-4 h-4 text-[#1a1a1a]/40 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Filter records across all columns..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setCurrentPage(1);
            }}
            className="w-full bg-[#f8f7f4] border border-[#1a1a1a] pl-9 pr-4 py-1.5 text-xs text-[#1a1a1a] placeholder-[#1a1a1a]/40 font-mono-space focus:outline-none focus:bg-white"
          />
        </div>

        {/* Pagination Summary */}
        <div className="flex items-center justify-between sm:justify-end space-x-4 meta text-[#1a1a1a]/70">
          <span>
            Page {currentPage} / {totalPages} ({filteredRows.length.toLocaleString()} rows)
          </span>
          <div className="flex items-center space-x-1">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="p-1.5 border border-[#1a1a1a] bg-white disabled:opacity-30 hover:bg-[#e6e4e0] text-[#1a1a1a]"
              title="Previous Page"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="p-1.5 border border-[#1a1a1a] bg-white disabled:opacity-30 hover:bg-[#e6e4e0] text-[#1a1a1a]"
              title="Next Page"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Column Profiling Engine Strip */}
      <div className="bg-white border border-[#e2e1de] p-5">
        <div className="flex items-center justify-between mb-3 border-b border-[#e2e1de] pb-2.5">
          <div className="flex items-center space-x-3">
            <span className="meta text-[#1a1a1a] font-bold">
              Column Profiling Engine
            </span>
            <span className="meta text-[#1a1a1a]/50 lowercase">
              &bull; click any column to inspect distribution &amp; stats
            </span>
          </div>
          {activeProfile && (
            <span className="meta text-[#248a3d] font-bold">
              Active: {activeProfile.name}
            </span>
          )}
        </div>

        {/* Horizontal Column Cards */}
        <div className="flex items-center space-x-2.5 overflow-x-auto pb-2 no-scrollbar">
          {dataset.columnProfiles.map((p) => {
            const isSelected = activeProfile?.name === p.name;
            return (
              <button
                key={p.name}
                onClick={() => setSelectedColumn(p.name)}
                className={`shrink-0 p-3 border text-left transition-all w-52 ${
                  isSelected
                    ? 'bg-[#1a1a1a] border-[#1a1a1a] text-white shadow-sm'
                    : 'bg-[#f8f7f4] border-[#e2e1de] text-[#1a1a1a] hover:border-[#1a1a1a]'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold truncate max-w-[120px] font-mono-space" title={p.name}>
                    {p.name}
                  </span>
                  <span
                    className={`text-[9px] px-1.5 py-0.5 font-mono-space uppercase font-bold border ${
                      isSelected
                        ? 'border-white/30 text-white'
                        : 'border-[#1a1a1a]/30 text-[#1a1a1a]'
                    }`}
                  >
                    {p.inferredType}
                  </span>
                </div>
                <div className="flex items-center justify-between meta opacity-70">
                  <span>Nulls: {p.nullPercentage}%</span>
                  <span>{p.semanticCategory}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Column Statistical Moment Card */}
        {activeProfile && (
          <div className="mt-4 pt-4 border-t border-[#e2e1de] grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
              <span className="meta text-[#1a1a1a]/50 block mb-1">Semantic Role</span>
              <span className="text-xs font-semibold text-[#1a1a1a] font-mono-space">
                {activeProfile.semanticCategory}
              </span>
            </div>
            <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
              <span className="meta text-[#1a1a1a]/50 block mb-1">Distinct Values</span>
              <span className="text-xs font-semibold text-[#1a1a1a] font-mono-space">
                {activeProfile.uniqueCount} ({activeProfile.cardinality})
              </span>
            </div>
            <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
              <span className="meta text-[#1a1a1a]/50 block mb-1">Null / Missing</span>
              <span className="text-xs font-semibold text-[#1a1a1a] font-mono-space">
                {activeProfile.nullCount} ({activeProfile.nullPercentage}%)
              </span>
            </div>
            {activeProfile.stats.mean !== undefined && (
              <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
                <span className="meta text-[#1a1a1a]/50 block mb-1">Mean &plusmn; Std Dev</span>
                <span className="text-xs font-semibold text-[#1a1a1a] font-mono-space">
                  {activeProfile.stats.mean} &plusmn; {activeProfile.stats.stdDev}
                </span>
              </div>
            )}
            {activeProfile.stats.min !== undefined && (
              <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
                <span className="meta text-[#1a1a1a]/50 block mb-1">Min &rarr; Max Range</span>
                <span className="text-xs font-semibold text-[#1a1a1a] font-mono-space">
                  {activeProfile.stats.min} &rarr; {activeProfile.stats.max}
                </span>
              </div>
            )}
            <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de]">
              <span className="meta text-[#1a1a1a]/50 block mb-1">Primary Key Status</span>
              <span
                className={`text-xs font-semibold font-mono-space ${
                  activeProfile.isPrimaryKeyCandidate ? 'text-[#248a3d]' : 'text-[#1a1a1a]/60'
                }`}
              >
                {activeProfile.isPrimaryKeyCandidate ? 'Unique ID Candidate' : 'Standard Field'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Primary Data Grid */}
      <div className="bg-white border border-[#1a1a1a] overflow-hidden">
        <div className="overflow-x-auto max-h-[580px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#f1efe9] border-b-2 border-[#1a1a1a] z-10">
              <tr>
                <th className="py-3 px-3 font-mono-space font-bold text-[#1a1a1a] w-12 text-center border-r border-[#e2e1de]">
                  #
                </th>
                {columns.map((col) => {
                  const profile = dataset.columnProfiles.find((p) => p.name === col);
                  return (
                    <th
                      key={col}
                      className="py-3 px-3 font-mono-space font-semibold text-[#1a1a1a] border-r border-[#e2e1de] whitespace-nowrap"
                    >
                      <div className="flex items-center space-x-2">
                        <span>{col}</span>
                        <span className="text-[9px] px-1.5 py-0.5 border border-[#1a1a1a]/30 text-[#1a1a1a]/70 font-mono-space uppercase">
                          {profile?.inferredType || 'text'}
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e2e1de]">
              {paginatedRows.map((row, rowIdx) => {
                const absoluteIdx = (currentPage - 1) * pageSize + rowIdx + 1;
                return (
                  <tr
                    key={rowIdx}
                    className="hover:bg-[#f8f7f4] transition-colors"
                  >
                    <td className="py-2.5 px-3 text-[#1a1a1a]/40 text-center font-mono-space border-r border-[#e2e1de]">
                      {absoluteIdx}
                    </td>
                    {columns.map((col) => {
                      const val = row[col];
                      const isNull = val === null || val === undefined || String(val).trim() === '';
                      return (
                        <td
                          key={col}
                          className={`py-2.5 px-3 border-r border-[#e2e1de] whitespace-nowrap truncate max-w-xs font-mono-space text-xs ${
                            isNull ? 'text-amber-700 italic' : 'text-[#1a1a1a]'
                          }`}
                        >
                          {isNull ? 'null' : String(val)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
