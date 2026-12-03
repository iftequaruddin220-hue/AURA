import React, { useState } from 'react';
import {
  LayoutDashboard,
  Plus,
  Sparkles,
  Search,
  Eye,
  Play,
  Copy,
  Trash2,
  Calendar,
  FileSpreadsheet,
  CheckCircle,
  Database,
  BarChart2,
  Sliders,
} from 'lucide-react';
import { DashboardDefinition, DashboardType } from './types';
import { DatasetState } from '../../types';

interface DashboardHomeViewProps {
  dashboards: DashboardDefinition[];
  currentDataset: DatasetState;
  onOpenDashboard: (dashboardId: string, mode?: 'canvas' | 'presentation') => void;
  onOpenCreateModal: () => void;
  onOpenAiBuilderModal: () => void;
  onDuplicateDashboard: (dashboardId: string) => void;
  onDeleteDashboard: (dashboardId: string) => void;
}

export const DashboardHomeView: React.FC<DashboardHomeViewProps> = ({
  dashboards,
  currentDataset,
  onOpenDashboard,
  onOpenCreateModal,
  onOpenAiBuilderModal,
  onDuplicateDashboard,
  onDeleteDashboard,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');

  const filteredDashboards = dashboards.filter((d) => {
    const matchesSearch =
      d.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      d.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = selectedTypeFilter === 'ALL' || d.type === selectedTypeFilter;
    return matchesSearch && matchesType;
  });

  const types: string[] = ['ALL', 'Executive', 'Sales', 'Finance', 'Operations', 'Marketing', 'Customer Analytics'];

  return (
    <div className="space-y-6">
      {/* Workspace Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <span className="meta text-[#248a3d] font-bold">[ AURA Analytics Workspace ]</span>
            <span className="text-[10px] font-mono-space px-2 py-0.5 border border-[#1a1a1a]/20 bg-[#f8f7f4] text-[#1a1a1a]">
              Active Source: {currentDataset.filename} ({currentDataset.cleanedRows.length.toLocaleString()} rows)
            </span>
          </div>
          <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a]">
            Executive Dashboard Cockpits
          </h2>
          <p className="text-xs font-mono-space text-[#1a1a1a]/60 mt-1 max-w-2xl">
            Build and review dashboards from the active dataset. KPI calculations are deterministic; generated narratives and inferred labels still need review.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onOpenCreateModal}
            className="px-4 py-2 border border-[#1a1a1a] bg-white text-[#1a1a1a] text-xs font-mono-space font-bold hover:bg-[#f8f7f4] flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Dashboard</span>
          </button>

          <button
            onClick={onOpenAiBuilderModal}
            className="px-4 py-2 bg-[#1a1a1a] text-white text-xs font-mono-space font-bold hover:bg-black flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Build with AURA</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white border border-[#e2e1de] p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
        {/* Search */}
        <div className="relative w-full sm:w-80">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#1a1a1a]/40" />
          <input
            type="text"
            placeholder="Search cockpit definitions..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-[#f8f7f4] border border-[#e2e1de] text-xs font-mono-space outline-none focus:border-[#1a1a1a]"
          />
        </div>

        {/* Type Chips */}
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto overflow-x-auto">
          {types.map((t) => (
            <button
              key={t}
              onClick={() => setSelectedTypeFilter(t)}
              className={`px-2.5 py-1 text-[11px] font-mono-space transition-colors cursor-pointer ${
                selectedTypeFilter === t
                  ? 'bg-[#1a1a1a] text-white font-bold'
                  : 'bg-[#f8f7f4] border border-[#e2e1de] text-[#1a1a1a]/70 hover:border-[#1a1a1a]'
              }`}
            >
              {t === 'ALL' ? 'All Cockpits' : t}
            </button>
          ))}
        </div>
      </div>

      {/* Dashboard Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filteredDashboards.map((dash, idx) => {
          const localStatus = dash.status === 'Draft' ? 'Local draft' : 'Saved locally';

          return (
            <div
              key={`${dash.id || 'dash'}-${idx}`}
              className="bg-white border border-[#e2e1de] hover:border-[#1a1a1a] p-5 shadow-xs transition-all flex flex-col justify-between group"
            >
              <div>
                {/* Header Meta */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-mono-space px-2 py-0.5 border border-[#1a1a1a]/20 bg-[#f8f7f4] font-bold text-[#1a1a1a]">
                    {dash.type} Cockpit
                  </span>

                  <span
                    className={`text-[9px] font-mono-space uppercase font-bold px-2 py-0.5 border ${
                      'border-[#1a1a1a]/20 text-[#1a1a1a]/60 bg-gray-50'
                    }`}
                  >
                    {localStatus}
                  </span>
                </div>

                {/* Title & Description */}
                <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] tracking-tight group-hover:text-black">
                  {dash.name}
                </h3>
                <p className="text-xs font-mono-space text-[#1a1a1a]/60 mt-1.5 line-clamp-2 leading-relaxed">
                  {dash.description}
                </p>

                {/* Metrics Breakdown Chips */}
                <div className="mt-4 pt-3 border-t border-[#e2e1de]/60 flex flex-wrap gap-1">
                  {dash.kpiMetrics.map((k) => (
                    <span
                      key={k}
                      className="text-[10px] font-mono-space px-1.5 py-0.5 bg-[#f8f7f4] text-[#1a1a1a]/80 border border-[#e2e1de]"
                    >
                      {k}
                    </span>
                  ))}
                </div>
              </div>

              {/* Card Footer Details & Actions */}
              <div className="mt-6 pt-3 border-t border-[#e2e1de] flex items-center justify-between text-xs font-mono-space">
                <div className="text-[10px] text-[#1a1a1a]/50">
                  <span>{dash.visuals.length} Visuals</span> &bull;{' '}
                  <span>{dash.filters.length} Filters</span>
                </div>

                <div className="flex items-center space-x-1">
                  {/* Duplicate */}
                  <button
                    onClick={() => onDuplicateDashboard(dash.id)}
                    className="p-1.5 text-[#1a1a1a]/50 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                    title="Duplicate dashboard"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>

                  {/* Delete (if more than 1) */}
                  {dashboards.length > 1 && (
                    <button
                      onClick={() => onDeleteDashboard(dash.id)}
                      className="p-1.5 text-rose-600/60 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                      title="Delete dashboard"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {/* Presentation Mode */}
                  <button
                    onClick={() => onOpenDashboard(dash.id, 'presentation')}
                    className="p-1.5 text-[#1a1a1a]/70 hover:text-[#1a1a1a] hover:bg-[#f8f7f4] transition-colors cursor-pointer"
                    title="Executive Presentation View"
                  >
                    <Play className="w-3.5 h-3.5 text-amber-500" />
                  </button>

                  {/* Open Canvas */}
                  <button
                    onClick={() => onOpenDashboard(dash.id, 'canvas')}
                    className="px-3 py-1 bg-[#1a1a1a] text-white text-xs font-bold hover:bg-black transition-colors cursor-pointer flex items-center space-x-1"
                  >
                    <Eye className="w-3 h-3" />
                    <span>Open</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Semantic Metrics Catalog Preview */}
      <div className="bg-white border border-[#e2e1de] p-6 shadow-xs">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#e2e1de]">
          <div className="flex items-center space-x-2">
            <Database className="w-4 h-4 text-[#248a3d]" />
            <h3 className="font-serif-cormorant text-xl font-normal text-[#1a1a1a]">
              Active Semantic Metrics Catalog
            </h3>
          </div>
          <span className="text-xs font-mono-space text-[#1a1a1a]/50">
            {currentDataset.filename} &bull; {currentDataset.cleanedRows.length.toLocaleString()} clean rows
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {currentDataset.columnProfiles
            .filter((p) => p.semanticCategory === 'MEASURE' || p.inferredType === 'number')
            .slice(0, 8)
            .map((col) => (
              <div key={col.name} className="p-3 bg-[#f8f7f4] border border-[#e2e1de] font-mono-space text-xs">
                <div className="text-[10px] text-[#1a1a1a]/50 uppercase tracking-wider font-bold">
                  {col.semanticCategory}
                </div>
                <div className="font-bold text-[#1a1a1a] truncate mt-0.5">{col.name}</div>
                <div className="text-[10px] text-[#1a1a1a]/60 mt-1 flex justify-between">
                  <span>Unique: {col.uniqueCount}</span>
                  <span>Missing: {col.nullPercentage}%</span>
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
};
