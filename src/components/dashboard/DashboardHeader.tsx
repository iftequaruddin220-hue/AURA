import React from 'react';
import {
  LayoutDashboard,
  Play,
  Edit3,
  Save,
  Download,
  History,
  Sparkles,
  Plus,
  Palette,
  Sliders,
  FileSpreadsheet,
  AlertTriangle,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import {
  DashboardDefinition,
  DashboardTheme,
  DashboardWorkspaceView,
} from './types';
import { DatasetState } from '../../types';

interface DashboardHeaderProps {
  currentDashboard: DashboardDefinition;
  dashboards?: DashboardDefinition[];
  datasets?: DatasetState[];
  currentDataset: DatasetState;
  workspaceView: DashboardWorkspaceView;
  isDesignMode: boolean;
  isSaving?: boolean;
  theme: DashboardTheme;
  hasActiveCrossFilter: boolean;
  onSelectDashboard?: (dashboardId: string) => void;
  onSelectDataset?: (filename: string) => void;
  onSetWorkspaceView: (view: DashboardWorkspaceView) => void;
  onToggleDesignMode: () => void;
  onChangeTheme: (theme: DashboardTheme) => void;
  onOpenCreateModal: () => void;
  onOpenAiBuilderModal: () => void;
  onOpenAddVisual: () => void;
  onOpenVersionHistory: () => void;
  onOpenAskAura: () => void;
  onSaveDashboard: (targetStatus?: 'SAVED' | 'PUBLISHED') => void;
  onDeleteDashboard?: (dashboardId: string) => void;
  onExportReport: (format: 'csv' | 'json' | 'print') => void;
  onNavigateTab?: (tab: any) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  currentDashboard,
  dashboards = [],
  datasets,
  currentDataset,
  workspaceView,
  isDesignMode,
  isSaving = false,
  theme,
  onSelectDashboard,
  onSelectDataset,
  onSetWorkspaceView,
  onToggleDesignMode,
  onChangeTheme,
  onOpenAiBuilderModal,
  onOpenAddVisual,
  onOpenVersionHistory,
  onOpenAskAura,
  onSaveDashboard,
  onDeleteDashboard,
  onExportReport,
  onNavigateTab,
}) => {
  const criticalIssueCount = currentDataset.qualityReport?.criticalIssues || 0;
  const warningCount = currentDataset.qualityReport?.warnings || 0;

  const statusLabel =
    currentDashboard.status === 'Published'
      ? `Published · v${currentDashboard.version || 1}`
      : currentDashboard.status === 'Saved'
      ? `Saved · v${currentDashboard.version || 1}`
      : 'Local draft';

  return (
    <header
      className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 mb-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]"
      style={{ fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" }}
    >
      {/* Top Row: Title, Status, Primary 3-View Switcher, Ask & AI Planner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight truncate">
              {currentDashboard.name}
            </h1>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${
                currentDashboard.status === 'Published'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : currentDashboard.status === 'Saved'
                  ? 'border-violet-200 bg-violet-50 text-violet-800'
                  : 'border-slate-200 bg-slate-50 text-slate-600'
              }`}
            >
              {statusLabel}
            </span>

            {criticalIssueCount > 0 && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('quality')}
                className="text-[11px] font-semibold text-rose-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                title="Inspect Data Quality Center"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{criticalIssueCount} quality issues</span>
              </button>
            )}
            {criticalIssueCount === 0 && warningCount > 0 && onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('quality')}
                className="text-[11px] font-medium text-amber-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                title="Inspect Data Quality Center"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>{warningCount} warnings</span>
              </button>
            )}
          </div>

          <p className="text-xs text-slate-500 mt-1 max-w-2xl truncate">
            {currentDashboard.description}
          </p>
        </div>

        {/* Primary 3-View Workspace Switcher + Ask + AI Planner */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center border border-slate-200 rounded-xl p-1 bg-slate-50">
            <button
              type="button"
              onClick={() => onSetWorkspaceView('WORKSPACE_HOME')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
                workspaceView === 'WORKSPACE_HOME'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={() => onSetWorkspaceView('CANVAS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
                workspaceView === 'CANVAS'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Editor</span>
            </button>
            <button
              type="button"
              onClick={() => onSetWorkspaceView('PRESENTATION')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
                workspaceView === 'PRESENTATION'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Presentation</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenAskAura}
            className="px-3 py-2 rounded-xl bg-white text-slate-800 text-xs font-semibold border border-slate-200 flex items-center space-x-1.5 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-600" />
            <span>Ask AURA</span>
          </button>

          <button
            type="button"
            onClick={onOpenAiBuilderModal}
            className="px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold flex items-center space-x-1.5 hover:bg-violet-700 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Planner</span>
          </button>
        </div>
      </div>

      {/* Bottom Utility Toolbar */}
      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {dashboards.length > 1 && onSelectDashboard && (
            <div className="flex items-center space-x-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs">
              <span className="text-slate-500 font-medium">Dashboard:</span>
              <select
                aria-label="Switch dashboard"
                value={currentDashboard.id}
                onChange={(e) => onSelectDashboard(e.target.value)}
                className="bg-transparent text-slate-900 outline-none cursor-pointer font-semibold max-w-[180px]"
              >
                {dashboards.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {datasets && datasets.length > 1 && onSelectDataset && (
            <div className="flex items-center space-x-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs">
              <FileSpreadsheet className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label="Select dataset"
                value={currentDataset.filename}
                onChange={(e) => onSelectDataset(e.target.value)}
                className="bg-transparent text-slate-900 outline-none cursor-pointer font-semibold"
              >
                {datasets.map((d) => (
                  <option key={d.filename} value={d.filename}>
                    {d.filename} ({d.cleanedRows.length.toLocaleString()} rows)
                  </option>
                ))}
              </select>
            </div>
          )}

          {workspaceView === 'CANVAS' && (
            <>
              <button
                type="button"
                onClick={onToggleDesignMode}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 transition-colors cursor-pointer ${
                  isDesignMode
                    ? 'bg-violet-50 border-violet-300 text-violet-900'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>{isDesignMode ? 'Editing Layout' : 'Edit Layout'}</span>
              </button>

              {isDesignMode && (
                <button
                  type="button"
                  onClick={onOpenAddVisual}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold flex items-center space-x-1 hover:bg-black transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Visual</span>
                </button>
              )}

              <div className="flex items-center space-x-1.5 bg-slate-50 px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs">
                <Palette className="w-3.5 h-3.5 text-slate-500" />
                <select
                  aria-label="Select theme"
                  value={theme}
                  onChange={(e) => onChangeTheme(e.target.value as DashboardTheme)}
                  className="bg-transparent text-slate-800 outline-none cursor-pointer font-semibold"
                >
                  <option value="aura-light">Soft Bento Light</option>
                  <option value="executive-navy">Executive Navy</option>
                  <option value="midnight-modern">Modern Midnight</option>
                  <option value="minimal-contrast">Minimal Contrast</option>
                </select>
              </div>
            </>
          )}
        </div>

        {/* Persistence, Publish, Versions, Delete, Export */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSaveDashboard('SAVED')}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-800 hover:bg-slate-50 flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5 text-emerald-600" />
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>

          <button
            type="button"
            disabled={isSaving}
            onClick={() => onSaveDashboard('PUBLISHED')}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 flex items-center space-x-1.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Publish</span>
          </button>

          <button
            type="button"
            onClick={onOpenVersionHistory}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center space-x-1.5 transition-colors cursor-pointer tabular-nums"
            title="View revision history"
          >
            <History className="w-3.5 h-3.5" />
            <span>v{currentDashboard.version || currentDashboard.versions?.length || 1}</span>
          </button>

          {onDeleteDashboard && dashboards.length > 1 && (
            <button
              type="button"
              onClick={() => onDeleteDashboard(currentDashboard.id)}
              className="p-1.5 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Delete current dashboard"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Export Menu */}
          <div className="relative group">
            <button
              type="button"
              className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export</span>
            </button>
            <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-slate-200 rounded-xl shadow-lg py-1 hidden group-hover:block z-50">
              <button
                type="button"
                onClick={() => onExportReport('csv')}
                className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 text-slate-700 block cursor-pointer"
              >
                Export Data (CSV)
              </button>
              <button
                type="button"
                onClick={() => onExportReport('json')}
                className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 text-slate-700 block cursor-pointer"
              >
                Export Spec (JSON)
              </button>
              <button
                type="button"
                onClick={() => onExportReport('print')}
                className="w-full text-left px-3 py-1.5 text-xs hover:bg-slate-50 text-slate-700 block cursor-pointer"
              >
                Print / Save PDF
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
