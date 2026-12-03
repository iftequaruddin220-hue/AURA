import React from 'react';
import {
  LayoutDashboard,
  Play,
  Edit3,
  CheckCircle,
  ShieldCheck,
  Save,
  Download,
  Share2,
  Sliders,
  History,
  Sparkles,
  Plus,
  Compass,
  Palette,
  Eye,
  HelpCircle,
  FileSpreadsheet,
  AlertTriangle,
} from 'lucide-react';
import {
  DashboardDefinition,
  DashboardTheme,
  DashboardWorkspaceView,
} from './types';
import { DatasetState } from '../../types';

interface DashboardHeaderProps {
  currentDashboard: DashboardDefinition;
  datasets?: DatasetState[];
  currentDataset: DatasetState;
  workspaceView: DashboardWorkspaceView;
  isDesignMode: boolean;
  theme: DashboardTheme;
  hasActiveCrossFilter: boolean;
  onSelectDataset?: (filename: string) => void;
  onSetWorkspaceView: (view: DashboardWorkspaceView) => void;
  onToggleDesignMode: () => void;
  onChangeTheme: (theme: DashboardTheme) => void;
  onOpenCreateModal: () => void;
  onOpenAiBuilderModal: () => void;
  onOpenAddVisual: () => void;
  onOpenVersionHistory: () => void;
  onOpenAskAura: () => void;
  onSaveDashboard: () => void;
  onExportReport: (format: 'csv' | 'json' | 'print') => void;
  onNavigateTab?: (tab: any) => void;
}

export const DashboardHeader: React.FC<DashboardHeaderProps> = ({
  currentDashboard,
  datasets,
  currentDataset,
  workspaceView,
  isDesignMode,
  theme,
  hasActiveCrossFilter,
  onSelectDataset,
  onSetWorkspaceView,
  onToggleDesignMode,
  onChangeTheme,
  onOpenCreateModal,
  onOpenAiBuilderModal,
  onOpenAddVisual,
  onOpenVersionHistory,
  onOpenAskAura,
  onSaveDashboard,
  onExportReport,
  onNavigateTab,
}) => {
  const criticalIssueCount = currentDataset.qualityReport?.criticalIssues || 0;
  const warningCount = currentDataset.qualityReport?.warnings || 0;

  return (
    <header className="bg-white border border-[#e2e1de] p-4 sm:p-6 mb-6 shadow-xs">
      {/* Top Meta Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="meta text-[#248a3d] font-bold">[ AURA Analytics Workspace ]</span>
            <span className="tag border-[#1a1a1a]/20 text-[#1a1a1a] bg-[#f8f7f4] text-[10px]">
              {currentDashboard.type} Cockpit
            </span>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 text-[10px] flex items-center space-x-1">
              <ShieldCheck className="w-3 h-3" />
              <span>Deterministic Semantic Layer</span>
            </span>

            {/* Data Trust & Quality Indicator */}
            <button
              onClick={() => onNavigateTab && onNavigateTab('quality')}
              title="Inspect Data Quality Center"
              className={`text-[10px] font-mono-space px-2 py-0.5 border flex items-center space-x-1.5 transition-colors cursor-pointer ${
                criticalIssueCount > 0
                  ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                  : warningCount > 0
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
              }`}
            >
              {criticalIssueCount > 0 ? <AlertTriangle className="w-3 h-3 text-rose-600" /> : warningCount > 0 ? <AlertTriangle className="w-3 h-3 text-amber-600" /> : <ShieldCheck className="w-3 h-3 text-emerald-700" />}
              <span>{criticalIssueCount} critical · {warningCount} warnings · {currentDataset.cleanedRows.length.toLocaleString()} rows</span>
            </button>
          </div>

          <div className="flex items-center space-x-3">
            <h1 className="font-serif-cormorant text-2xl sm:text-3xl font-normal text-[#1a1a1a] tracking-tight">
              {currentDashboard.name}
            </h1>
            <span
              className={`text-[10px] font-mono-space uppercase font-bold px-2 py-0.5 border ${
                'border-[#1a1a1a]/30 text-[#1a1a1a]/70 bg-gray-50'
              }`}
            >
              {currentDashboard.status === 'Draft' ? 'Local draft' : 'Saved locally'}
            </span>
          </div>
          <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1 max-w-2xl">
            {currentDashboard.description}
          </p>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Workspace Switcher */}
          <div className="flex items-center border border-[#1a1a1a] p-0.5 bg-[#f8f7f4]">
            <button
              onClick={() => onSetWorkspaceView('WORKSPACE_HOME')}
              className={`px-3 py-1 text-xs font-mono-space font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                workspaceView === 'WORKSPACE_HOME'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Workspace</span>
            </button>
            <button
              onClick={() => onSetWorkspaceView('CANVAS')}
              className={`px-3 py-1 text-xs font-mono-space font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                workspaceView === 'CANVAS'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Canvas</span>
            </button>
            <button
              onClick={() => onSetWorkspaceView('PRESENTATION')}
              className={`px-3 py-1 text-xs font-mono-space font-bold transition-all cursor-pointer flex items-center space-x-1 ${
                workspaceView === 'PRESENTATION'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <Play className="w-3.5 h-3.5 text-amber-400" />
              <span>Executive Mode</span>
            </button>
          </div>

          {/* Ask AURA Button */}
          <button
            onClick={onOpenAskAura}
            className="px-3 py-1.5 bg-[#f8f7f4] text-[#1a1a1a] font-mono-space text-xs font-bold border border-[#1a1a1a] flex items-center space-x-1.5 hover:bg-[#eae8e3] transition-colors cursor-pointer"
            title="Ask contextual questions about this dashboard"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#248a3d]" />
            <span>Ask AURA</span>
          </button>

          {/* Build with AURA */}
          <button
            onClick={onOpenAiBuilderModal}
            className="px-3 py-1.5 bg-[#1a1a1a] text-white font-mono-space text-xs font-bold border border-[#1a1a1a] flex items-center space-x-1.5 hover:bg-black transition-colors cursor-pointer"
            title="Autonomously synthesize an executive dashboard"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            <span>Build with AURA</span>
          </button>
        </div>
      </div>

      {/* Bottom Sub-Toolbar (Visible in Canvas Mode) */}
      {workspaceView !== 'WORKSPACE_HOME' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#e2e1de]/60">
          <div className="flex flex-wrap items-center gap-3">
            {/* Dataset Selector if multiple datasets exist */}
            {datasets && datasets.length > 1 && (
              <div className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1 border border-[#1a1a1a] text-xs font-mono-space">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#1a1a1a]/60" />
                <span className="text-[#1a1a1a]/50 uppercase">Dataset:</span>
                <select
                  aria-label="Select dataset"
                  value={currentDataset.filename}
                  onChange={(e) => onSelectDataset && onSelectDataset(e.target.value)}
                  className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold"
                >
                  {datasets.map((d) => (
                    <option key={d.filename} value={d.filename}>
                      {d.filename} ({d.cleanedRows.length.toLocaleString()} rows)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Design / Edit Mode Toggle */}
            <button
              onClick={onToggleDesignMode}
              className={`px-3 py-1 text-xs font-mono-space font-bold border flex items-center space-x-1.5 transition-colors cursor-pointer ${
                isDesignMode
                  ? 'bg-amber-100 border-amber-800 text-amber-900 shadow-xs'
                  : 'bg-[#f8f7f4] border-[#1a1a1a] text-[#1a1a1a] hover:bg-[#eae8e3]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{isDesignMode ? 'Editing Layout' : 'Visual Design Mode'}</span>
            </button>

            {/* Add Visual Button */}
            {isDesignMode && (
              <button
                onClick={onOpenAddVisual}
                className="px-3 py-1 bg-[#1a1a1a] text-white font-mono-space text-xs font-bold border border-[#1a1a1a] flex items-center space-x-1 hover:bg-black transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Visual</span>
              </button>
            )}

            {/* Theme Switcher */}
            <div className="flex items-center space-x-1 bg-[#f8f7f4] px-2 py-1 border border-[#1a1a1a] text-xs font-mono-space">
              <Palette className="w-3.5 h-3.5 text-[#1a1a1a]/60" />
              <span className="text-[#1a1a1a]/50 uppercase">Theme:</span>
              <select
                aria-label="Select theme"
                value={theme}
                onChange={(e) => onChangeTheme(e.target.value as DashboardTheme)}
                className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold"
              >
                <option value="aura-light">AURA Editorial Light</option>
                <option value="executive-navy">Executive Navy</option>
                <option value="midnight-modern">Modern Midnight</option>
                <option value="minimal-contrast">Minimal High-Contrast</option>
              </select>
            </div>
          </div>

          {/* Right Tools: Save, Version History, Export */}
          <div className="flex items-center space-x-2">
            <button
              onClick={onSaveDashboard}
              className="px-2.5 py-1 text-xs font-mono-space font-bold border border-[#1a1a1a] bg-white text-[#1a1a1a] hover:bg-[#f8f7f4] flex items-center space-x-1 transition-colors cursor-pointer"
              title="Save changes to local storage"
            >
              <Save className="w-3.5 h-3.5 text-[#248a3d]" />
              <span>Save</span>
            </button>

            <button
              onClick={onOpenVersionHistory}
              className="px-2.5 py-1 text-xs font-mono-space font-bold border border-[#1a1a1a] bg-white text-[#1a1a1a] hover:bg-[#f8f7f4] flex items-center space-x-1 transition-colors cursor-pointer"
              title="View and restore dashboard snapshot versions"
            >
              <History className="w-3.5 h-3.5" />
              <span>v{currentDashboard.versions?.length || 1}</span>
            </button>

            {/* Export Menu */}
            <div className="relative group">
              <button
                className="px-2.5 py-1 text-xs font-mono-space font-bold border border-[#1a1a1a] bg-white text-[#1a1a1a] hover:bg-[#f8f7f4] flex items-center space-x-1 transition-colors cursor-pointer"
                title="Export executive dashboard"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export</span>
              </button>
              <div className="absolute right-0 top-full mt-1 w-44 bg-white border border-[#1a1a1a] shadow-lg py-1 hidden group-hover:block z-50">
                <button
                  onClick={() => onExportReport('csv')}
                  className="w-full text-left px-3 py-1.5 text-xs font-mono-space hover:bg-[#f8f7f4] text-[#1a1a1a] block cursor-pointer"
                >
                  Export Data (CSV)
                </button>
                <button
                  onClick={() => onExportReport('json')}
                  className="w-full text-left px-3 py-1.5 text-xs font-mono-space hover:bg-[#f8f7f4] text-[#1a1a1a] block cursor-pointer"
                >
                  Export Config (JSON)
                </button>
                <button
                  onClick={() => onExportReport('print')}
                  className="w-full text-left px-3 py-1.5 text-xs font-mono-space hover:bg-[#f8f7f4] text-[#1a1a1a] block cursor-pointer"
                >
                  Print / Save as PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
