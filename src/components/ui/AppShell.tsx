import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  PanelLeft,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ActiveTab, DatasetState, PrimaryNavTab } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from './Button';

export interface NavItemConfig {
  id: PrimaryNavTab;
  label: string;
  group: 'Workspace' | 'Analytics' | 'Platform';
  icon: React.ComponentType<{ className?: string }>;
  requiresDataset?: boolean;
}

export const AURA_NAV_ITEMS: NavItemConfig[] = [
  // Workspace
  { id: 'overview', label: 'Overview', group: 'Workspace', icon: Activity, requiresDataset: true },
  { id: 'data', label: 'Data Explorer', group: 'Workspace', icon: FileSpreadsheet, requiresDataset: true },
  { id: 'dashboard', label: 'Dashboard Studio', group: 'Workspace', icon: LayoutDashboard, requiresDataset: true },
  { id: 'copilot', label: 'AURA Copilot', group: 'Workspace', icon: Sparkles, requiresDataset: true },
  // Analytics
  { id: 'analysis-lab', label: 'Analysis Lab', group: 'Analytics', icon: FlaskConical, requiresDataset: true },
  { id: 'trust-center', label: 'Data Trust Center', group: 'Analytics', icon: ShieldCheck, requiresDataset: true },
  { id: 'modeling', label: 'Data Modeling', group: 'Analytics', icon: Layers, requiresDataset: true },
  // Platform
  { id: 'sources', label: 'Data Sources', group: 'Platform', icon: Database, requiresDataset: false },
  { id: 'administration', label: 'Workspace Administration', group: 'Platform', icon: Building2, requiresDataset: false },
];

const NAV_GROUPS: NavItemConfig['group'][] = ['Workspace', 'Analytics', 'Platform'];

export interface AppShellProps {
  activeTab: PrimaryNavTab;
  onSelectTab: (tab: ActiveTab) => void;
  datasets: DatasetState[];
  activeDatasetIndex: number;
  onSelectDataset: (index: number) => void;
  onUploadClick: () => void;
  onExportCsv?: () => void;
  onMergeClick?: () => void;
  onDeleteDataset?: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeTab,
  onSelectTab,
  datasets,
  activeDatasetIndex,
  onSelectDataset,
  onUploadClick,
  onExportCsv,
  onMergeClick,
  onDeleteDataset,
  children,
}) => {
  const {
    profile,
    activeRole,
    workspaces,
    activeWorkspaceId,
    setActiveWorkspaceId,
    isAuthenticated,
    signInWithGoogle,
    signOutUser,
  } = useAuth();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');

  const activeDataset = datasets[activeDatasetIndex] ?? null;
  const activeNav = useMemo(
    () => AURA_NAV_ITEMS.find((item) => item.id === activeTab) || AURA_NAV_ITEMS[0],
    [activeTab]
  );

  // Global Cmd/Ctrl+K quick navigation shortcut
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setCommandOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const filteredCommandItems = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    return AURA_NAV_ITEMS.filter((item) => {
      if (item.requiresDataset && !activeDataset) return false;
      if (!q) return true;
      return item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q);
    });
  }, [commandQuery, activeDataset]);

  const handleNavClick = (item: NavItemConfig) => {
    if (item.requiresDataset && !activeDataset) return;
    onSelectTab(item.id);
    setMobileOpen(false);
  };

  const renderSidebarContent = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#101828] text-[#D0D5DD] select-none">
      {/* Brand header */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-[#1F2937] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center text-white font-bold text-sm shrink-0">
            A
          </div>
          {(!collapsed || isMobile) && (
            <div className="min-w-0">
              <div className="text-sm font-bold text-white tracking-tight leading-none">AURA</div>
              <div className="text-[11px] text-[#98A2B3] mt-0.5 truncate">Analytics workspace</div>
            </div>
          )}
        </div>
        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-1.5 rounded-md text-[#98A2B3] hover:text-white hover:bg-[#1D2939]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="p-1.5 rounded-md text-[#98A2B3] hover:text-white hover:bg-[#1D2939]"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Focused 9-Destination Navigation */}
      <nav className="flex-1 overflow-y-auto py-4 px-2.5 space-y-6" aria-label="Primary navigation">
        {NAV_GROUPS.map((groupName) => {
          const items = AURA_NAV_ITEMS.filter((i) => i.group === groupName);
          return (
            <div key={groupName}>
              {(!collapsed || isMobile) && (
                <div className="px-2.5 mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#667085]">
                  {groupName}
                </div>
              )}
              <ul className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const isDisabled = Boolean(item.requiresDataset && !activeDataset);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={isDisabled}
                        onClick={() => handleNavClick(item)}
                        title={collapsed && !isMobile ? item.label : undefined}
                        className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[13px] font-medium transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#2563EB] text-white'
                            : isDisabled
                              ? 'text-[#475467] cursor-not-allowed'
                              : 'text-[#D0D5DD] hover:bg-[#1D2939] hover:text-white'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        {(!collapsed || isMobile) && <span className="truncate">{item.label}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Footer storage mode */}
      <div className="p-3 border-t border-[#1F2937] shrink-0">
        {!collapsed || isMobile ? (
          <div className="rounded-lg bg-[#1D2939]/70 px-3 py-2 text-xs">
            <div className="font-medium text-white truncate">
              {isAuthenticated ? 'Workspace Database' : 'Browser-Local Session'}
            </div>
            <div className="text-[11px] text-[#98A2B3] mt-0.5 truncate">
              {isAuthenticated
                ? `${activeRole || 'Member'} · PostgreSQL synced`
                : 'Sign in to sync across devices'}
            </div>
          </div>
        ) : (
          <div
            className="flex items-center justify-center py-1 text-[#98A2B3]"
            title={isAuthenticated ? 'Workspace Database (PostgreSQL)' : 'Browser-Local Session'}
          >
            <Database className="w-4 h-4" />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F2F2F5] text-[#111827]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 border-r border-[#1F2937] transition-[width] duration-200 sticky top-0 h-screen ${
          collapsed ? 'w-[68px]' : 'w-[248px]'
        }`}
      >
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#101828]/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-xl">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E4E7EC] px-4 lg:px-6 flex items-center justify-between gap-3">
          {/* Left: Mobile menu + Breadcrumb + Workspace/Dataset switchers */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-[#E4E7EC] text-[#344054] hover:bg-[#F9FAFB]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-1.5 text-sm min-w-0">
              <span className="text-[#667085] font-medium truncate whitespace-nowrap">{activeNav.group}</span>
              <span className="text-[#D0D5DD]" aria-hidden="true">/</span>
              <span className="font-semibold text-[#111827] truncate whitespace-nowrap">{activeNav.label}</span>
            </div>

            {isAuthenticated && workspaces.length > 0 && (
              <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-[#E4E7EC]">
                <Building2 className="w-3.5 h-3.5 text-[#667085] shrink-0" />
                <select
                  aria-label="Active workspace"
                  value={activeWorkspaceId || workspaces[0]?.id || ''}
                  onChange={(e) => setActiveWorkspaceId(e.target.value)}
                  className="text-xs font-medium text-[#111827] bg-[#F9FAFB] border border-[#E4E7EC] rounded-lg px-2.5 py-1.5 max-w-[170px] truncate cursor-pointer"
                >
                  {workspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} ({ws.role})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {datasets.length > 0 && (
              <div className="flex items-center gap-1.5 pl-2 sm:pl-3 sm:border-l border-[#E4E7EC] min-w-0">
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#2563EB] shrink-0 hidden sm:block" />
                <select
                  aria-label="Active dataset"
                  value={activeDatasetIndex}
                  onChange={(e) => onSelectDataset(Number(e.target.value))}
                  className="text-xs font-medium text-[#111827] bg-[#F9FAFB] border border-[#E4E7EC] rounded-lg px-2 py-1.5 w-full max-w-[140px] sm:max-w-[220px] truncate cursor-pointer tabular-nums"
                >
                  {datasets.map((ds, idx) => (
                    <option key={ds.id || `${ds.filename}-${idx}`} value={idx}>
                      {ds.filename} ({ds.cleanedRows.length.toLocaleString()} rows)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Right: Search, Dataset Actions, Upload, Account */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden md:inline-flex items-center gap-2 h-8 px-2.5 rounded-lg border border-[#E4E7EC] bg-[#F9FAFB] text-xs text-[#667085] hover:text-[#111827] hover:border-[#D0D5DD] cursor-pointer whitespace-nowrap shrink-0"
              title="Jump to destination (Cmd/Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Jump to...</span>
              <kbd className="font-mono text-[10px] px-1 py-0.5 rounded bg-white border border-[#E4E7EC] text-[#667085]">
                ⌘K
              </kbd>
            </button>

            {activeDataset && (
              <>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onSelectTab('copilot')}
                  iconLeft={<MessageSquare className="w-3.5 h-3.5" />}
                  className="hidden xl:inline-flex whitespace-nowrap shrink-0"
                >
                  AURA Copilot
                </Button>
                {datasets.length >= 2 && onMergeClick && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onMergeClick}
                    iconLeft={<Layers className="w-3.5 h-3.5" />}
                    className="hidden lg:inline-flex whitespace-nowrap shrink-0"
                  >
                    Merge
                  </Button>
                )}
                {onExportCsv && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={onExportCsv}
                    iconLeft={<Download className="w-3.5 h-3.5" />}
                    className="hidden md:inline-flex whitespace-nowrap shrink-0"
                    title="Export cleaned dataset as CSV"
                  >
                    Export
                  </Button>
                )}
                {onDeleteDataset && (
                  <button
                    type="button"
                    onClick={onDeleteDataset}
                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] text-[#667085] hover:text-[#DC2626] hover:border-[#FECACA] hover:bg-[#FEF2F2] cursor-pointer shrink-0"
                    title="Remove active dataset"
                    aria-label="Remove active dataset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            )}

            <Button
              size="sm"
              variant="primary"
              onClick={onUploadClick}
              iconLeft={activeDataset ? <Plus className="w-3.5 h-3.5" /> : <Upload className="w-3.5 h-3.5" />}
              className="whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">{activeDataset ? 'Add Data' : 'Upload Dataset'}</span>
            </Button>

            {isAuthenticated && profile ? (
              <div className="flex items-center gap-1.5 pl-2 border-l border-[#E4E7EC] shrink-0">
                <div className="hidden sm:block text-right leading-tight">
                  <div className="text-xs font-semibold text-[#111827] max-w-[120px] truncate">
                    {profile.displayName || profile.email}
                  </div>
                  <div className="text-[11px] text-[#667085]">{activeRole || profile.role}</div>
                </div>
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#E4E7EC] text-[#475467] hover:bg-[#F9FAFB] hover:text-[#111827] cursor-pointer"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => signInWithGoogle()}
                iconLeft={<LogIn className="w-3.5 h-3.5" />}
                className="whitespace-nowrap shrink-0"
              >
                <span className="hidden sm:inline">Sign In</span>
              </Button>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 w-full max-w-[1520px] mx-auto px-4 lg:px-6 py-5">
          {children}
        </main>
      </div>

      {/* Command Palette Modal (Cmd/Ctrl+K) */}
      {commandOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4">
          <div
            className="fixed inset-0 bg-[#101828]/45"
            onClick={() => setCommandOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Quick navigation"
            className="relative z-10 w-full max-w-lg bg-white border border-[#E4E7EC] rounded-xl shadow-xl overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E4E7EC]">
              <Search className="w-4 h-4 text-[#667085]" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Jump to workspace, analytics lab, or administration..."
                className="flex-1 text-sm text-[#111827] placeholder:text-[#98A2B3] outline-none bg-transparent"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="text-xs text-[#667085] hover:text-[#111827] px-1.5 py-0.5 rounded border border-[#E4E7EC]"
              >
                Esc
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2">
              {filteredCommandItems.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#667085]">
                  No matching destinations available.
                </div>
              ) : (
                filteredCommandItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectTab(item.id);
                        setCommandOpen(false);
                        setCommandQuery('');
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm cursor-pointer ${
                        activeTab === item.id
                          ? 'bg-[#EFF6FF] text-[#1D4ED8] font-semibold'
                          : 'text-[#111827] hover:bg-[#F9FAFB]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="w-4 h-4 text-[#667085]" />
                        {item.label}
                      </span>
                      <span className="text-xs text-[#667085]">{item.group}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export { PanelLeft };
