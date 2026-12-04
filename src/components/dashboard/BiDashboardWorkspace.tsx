import React, { useEffect, useMemo, useState } from 'react';
import { DatasetState, RawRow } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { getJson, postJson } from '../../lib/apiClient';

import {
  DashboardDefinition,
  DashboardFilter,
  DashboardWorkspaceView,
  DashboardTheme,
  CrossFilterState,
  DrillThroughData,
  VisualConfig,
  DashboardVersion,
} from './types';

import {
  generateAutoDashboard,
  getDisplayMetricName,
  isRecordCountMetric,
  normalizeFilterToken,
  filterDashboardRows,
  buildSanitizedCsv,
} from '../../lib/dashboardVisualEngine';

export { normalizeFilterToken, filterDashboardRows, buildSanitizedCsv };

import {
  saveStateAsync,
  loadStateAsync,
} from '../../lib/storageEngine';

import { formatDateKey, parseDateDeterministic } from '../../lib/calendarEngine';
import { ErrorBoundary } from '../ErrorBoundary';

import { DashboardHeader } from './DashboardHeader';
import { DashboardHomeView } from './DashboardHomeView';
import { DashboardCanvas } from './DashboardCanvas';
import { PresentationModeView } from './PresentationModeView';
import { DrillThroughModal } from './DrillThroughModal';
import { ExplainVisualModal } from './ExplainVisualModal';
import { PropertiesPanel } from './PropertiesPanel';
import { AddVisualModal } from './AddVisualModal';
import { CreateDashboardModal } from './CreateDashboardModal';
import { AiGenerationModal } from './AiGenerationModal';
import { VersionHistoryModal } from './VersionHistoryModal';
import { AskAuraDrawer } from './AskAuraDrawer';

interface BiDashboardWorkspaceProps {
  dataset: DatasetState;
  datasets?: DatasetState[];
  onSelectDataset?: (filename: string) => void;
  onNavigateTab?: (tab: any) => void;
}

function ensureUniqueDashboardIds(list: DashboardDefinition[]): DashboardDefinition[] {
  const seen = new Set<string>();
  return list.map((dashboard, index) => {
    let id = dashboard.id;
    if (!id || seen.has(id)) {
      id = `dashboard-${index + 1}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    }
    seen.add(id);
    return id === dashboard.id ? dashboard : { ...dashboard, id };
  });
}

function createDefaultDashboards(dataset: DatasetState) {
  const executive = generateAutoDashboard(dataset, 'Executive');
  const sales = generateAutoDashboard(dataset, 'Sales');
  const operations = generateAutoDashboard(dataset, 'Operations');
  return ensureUniqueDashboardIds([executive, sales, operations]);
}

export const BiDashboardWorkspace: React.FC<BiDashboardWorkspaceProps> = ({
  dataset,
  datasets = [dataset],
  onSelectDataset,
  onNavigateTab,
}) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const datasetKey = dataset.id || dataset.filename;
  const storageKey = `aura_bi_dashboards_v3_${activeWorkspaceId || 'local'}_${datasetKey}`;

  const [dashboards, setDashboards] = useState<DashboardDefinition[]>(() =>
    createDefaultDashboards(dataset)
  );
  const [activeDashboardId, setActiveDashboardId] = useState<string>(() => dashboards[0]?.id || '');
  const [workspaceView, setWorkspaceView] = useState<DashboardWorkspaceView>('CANVAS');
  const [isDesignMode, setIsDesignMode] = useState(false);
  const [theme, setTheme] = useState<DashboardTheme>('aura-light');
  const [activeCrossFilter, setActiveCrossFilter] = useState<CrossFilterState | null>(null);
  const [drillThroughData, setDrillThroughData] = useState<DrillThroughData | null>(null);
  const [explainingVisual, setExplainingVisual] = useState<VisualConfig | null>(null);
  const [configuringVisual, setConfiguringVisual] = useState<VisualConfig | null>(null);
  const [isAskAuraOpen, setIsAskAuraOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isAiBuilderModalOpen, setIsAiBuilderModalOpen] = useState(false);
  const [isAddVisualOpen, setIsAddVisualOpen] = useState(false);
  const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
  const [persistenceError, setPersistenceError] = useState<string | null>(null);

  const currentDashboard = useMemo(() => {
    return dashboards.find((dashboard) => dashboard.id === activeDashboardId) || dashboards[0];
  }, [dashboards, activeDashboardId]);

  // Single persistence authority: only persist locally to IndexedDB when signed out.
  useEffect(() => {
    if (isAuthenticated) return;
    try {
      void saveStateAsync(storageKey, dashboards);
    } catch (error) {
      console.error('AURA: failed to persist local dashboards', error);
    }
  }, [dashboards, storageKey, isAuthenticated]);

  // Load saved dashboards from PostgreSQL (authoritative when signed in) or IndexedDB (when signed out).
  useEffect(() => {
    let mounted = true;
    setActiveCrossFilter(null);
    setPersistenceError(null);

    const loadDashboards = async () => {
      if (isAuthenticated && activeWorkspaceId) {
        try {
          const token = await getIdToken();
          if (!token) {
            if (mounted) {
              setPersistenceError('Authentication token unavailable. Could not load workspace dashboards from PostgreSQL.');
            }
            return;
          }
          const resp = await getJson<{ dashboards: { definitionJson: DashboardDefinition }[] }>(
            `/api/v1/dashboards?workspaceId=${encodeURIComponent(activeWorkspaceId)}&datasetKey=${encodeURIComponent(datasetKey)}`,
            { token }
          );
          const remoteDefs = (resp.dashboards || [])
            .map((row) => row.definitionJson)
            .filter((d): d is DashboardDefinition => Boolean(d && d.id && Array.isArray(d.visuals)));

          if (mounted) {
            setPersistenceError(null);
            if (remoteDefs.length > 0) {
              const sanitized = ensureUniqueDashboardIds(remoteDefs);
              setDashboards(sanitized);
              setActiveDashboardId((prev) =>
                sanitized.some((d) => d.id === prev) ? prev : sanitized[0].id
              );
            } else {
              const generated = createDefaultDashboards(dataset);
              setDashboards(generated);
              setActiveDashboardId(generated[0]?.id || '');
            }
          }
        } catch (err) {
          // Never silently fall back to browser-local IndexedDB when authenticated.
          if (mounted) {
            setPersistenceError(
              err instanceof Error
                ? `Workspace database load failed: ${err.message}. Showing unsaved default dashboards until server connectivity is restored.`
                : 'Workspace database load failed. Showing unsaved default dashboards.'
            );
            const generated = createDefaultDashboards(dataset);
            setDashboards(generated);
            setActiveDashboardId(generated[0]?.id || '');
          }
        }
        return;
      }

      try {
        const saved = await loadStateAsync<DashboardDefinition[]>(storageKey);
        if (mounted && Array.isArray(saved) && saved.length > 0) {
          const sanitized = ensureUniqueDashboardIds(saved);
          setDashboards(sanitized);
          setActiveDashboardId((prev) =>
            sanitized.some((d) => d.id === prev) ? prev : sanitized[0].id
          );
          return;
        }
      } catch (error) {
        console.warn('AURA: saved dashboard state unavailable; generating fresh analysis', error);
      }

      if (mounted) {
        const generated = createDefaultDashboards(dataset);
        setDashboards(generated);
        setActiveDashboardId(generated[0]?.id || '');
      }
    };

    void loadDashboards();

    return () => {
      mounted = false;
    };
  }, [datasetKey, storageKey, isAuthenticated, activeWorkspaceId, getIdToken]);

  // Filter Engine (normalized whitespace, explicit invalid-date notice, cross-filtering)
  const { rows: filteredRows, dateFilterNotice } = useMemo(() => {
    if (!currentDashboard) {
      return { rows: dataset.cleanedRows, dateFilterNotice: null };
    }
    return filterDashboardRows(dataset.cleanedRows, currentDashboard.filters || [], activeCrossFilter);
  }, [dataset.cleanedRows, currentDashboard, activeCrossFilter]);

  const handleUpdateFilter = (filterId: string, selectedValues: string[]) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              filters: dashboard.filters.map((filter) =>
                filter.id === filterId ? { ...filter, selectedValues } : filter
              ),
            }
          : dashboard
      )
    );
  };

  const handleUpdateDatePreset = (filterId: string, preset: string) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              filters: dashboard.filters.map((filter) =>
                filter.id === filterId ? { ...filter, datePreset: preset as any } : filter
              ),
            }
          : dashboard
      )
    );
  };

  const handleResetAllFilters = () => {
    if (!currentDashboard) return;
    setActiveCrossFilter(null);
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              filters: dashboard.filters.map((filter) => ({
                ...filter,
                selectedValues: [],
                datePreset: 'ALL',
              })),
            }
          : dashboard
      )
    );
  };

  const handleSelectDataPoint = (dimensionCol: string, value: string, sourceVisualId: string) => {
    const normalizedIncoming = normalizeFilterToken(value);
    if (
      activeCrossFilter &&
      normalizeFilterToken(activeCrossFilter.dimensionCol) === normalizeFilterToken(dimensionCol) &&
      normalizeFilterToken(activeCrossFilter.value) === normalizedIncoming
    ) {
      setActiveCrossFilter(null);
      return;
    }

    setActiveCrossFilter({
      dimensionCol,
      value: String(value).trim(),
      sourceVisualId,
    });
  };

  // Drill-through respects active filters (filteredRows) and uses clicked visual's metric
  const handleDrillThrough = (dimensionCol: string, value: string, metricCol?: string) => {
    if (!currentDashboard) return;
    const normalizedTarget = normalizeFilterToken(value);
    const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(String(value).trim()) ? String(value).trim() : null;

    const matchingRecords = filteredRows.filter((row) => {
      if (normalizeFilterToken(row[dimensionCol]) === normalizedTarget) return true;
      if (targetDate) {
        const parsed = parseDateDeterministic(row[dimensionCol]);
        if (parsed && formatDateKey(parsed) === targetDate) return true;
      }
      return false;
    });

    const resolvedMetric = metricCol || currentDashboard.kpiMetrics?.[0] || '__RECORD_COUNT__';
    const isCount = isRecordCountMetric(resolvedMetric, matchingRecords[0]);
    const aggregatedValue = isCount
      ? matchingRecords.length
      : matchingRecords.reduce((total, row) => {
          const v = Number(row[resolvedMetric]);
          return total + (Number.isFinite(v) ? v : 0);
        }, 0);

    setDrillThroughData({
      isOpen: true,
      dimensionCol,
      dimensionValue: String(value).trim(),
      metricCol: resolvedMetric,
      records: matchingRecords,
      totalRecords: matchingRecords.length,
      aggregatedValue,
      metricLabel: getDisplayMetricName(resolvedMetric),
    });
  };

  const handleResizeWidth = (visualId: string, width: 1 | 2 | 3 | 4) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals: dashboard.visuals.map((visual) =>
                visual.id === visualId ? { ...visual, width } : visual
              ),
            }
          : dashboard
      )
    );
  };

  const handleMoveVisual = (visualId: string, direction: 'up' | 'down') => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) => {
        if (dashboard.id !== currentDashboard.id) return dashboard;
        const visuals = [...dashboard.visuals];
        const index = visuals.findIndex((visual) => visual.id === visualId);
        if (index === -1) return dashboard;
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= visuals.length) return dashboard;
        [visuals[index], visuals[targetIndex]] = [visuals[targetIndex], visuals[index]];
        return { ...dashboard, visuals };
      })
    );
  };

  const handleDuplicateVisual = (visualId: string) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) => {
        if (dashboard.id !== currentDashboard.id) return dashboard;
        const original = dashboard.visuals.find((visual) => visual.id === visualId);
        if (!original) return dashboard;
        const copy: VisualConfig = {
          ...original,
          id: `visual-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: `${original.title} (Copy)`,
        };
        return { ...dashboard, visuals: [...dashboard.visuals, copy] };
      })
    );
  };

  const handleDeleteVisual = (visualId: string) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals: dashboard.visuals.filter((visual) => visual.id !== visualId),
            }
          : dashboard
      )
    );
  };

  const handleAddVisual = (visual: VisualConfig) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? { ...dashboard, visuals: [...dashboard.visuals, visual] }
          : dashboard
      )
    );
  };

  const handleUpdateConfiguredVisual = (updated: VisualConfig) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals: dashboard.visuals.map((visual) => (visual.id === updated.id ? updated : visual)),
            }
          : dashboard
      )
    );
    setConfiguringVisual(updated);
  };

  const handleSaveDashboard = async () => {
    if (!currentDashboard) return;

    const versionSnapshot: DashboardVersion = {
      id: `version-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      versionName: `Snapshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      timestamp: new Date().toISOString(),
      definition: JSON.parse(JSON.stringify(currentDashboard)),
      description: `Saved ${currentDashboard.visuals.length} visuals and ${currentDashboard.filters.length} filters`,
    };

    const updatedDashboard: DashboardDefinition = {
      ...currentDashboard,
      theme,
      versions: [versionSnapshot, ...(currentDashboard.versions || [])].slice(0, 10),
      status: 'Draft',
      updatedAt: new Date().toISOString(),
    };

    setDashboards((previous) =>
      previous.map((dashboard) => (dashboard.id === currentDashboard.id ? updatedDashboard : dashboard))
    );

    if (isAuthenticated && activeWorkspaceId) {
      setPersistenceError(null);
      try {
        const token = await getIdToken();
        if (!token) {
          throw new Error('Authentication token unavailable.');
        }
        await postJson(
          '/api/v1/dashboards',
          {
            id: updatedDashboard.id,
            workspaceId: activeWorkspaceId,
            datasetKey,
            name: updatedDashboard.name,
            definitionJson: updatedDashboard,
          },
          { token }
        );
      } catch (err) {
        setPersistenceError(
          err instanceof Error
            ? `Failed to save dashboard to workspace database: ${err.message}`
            : 'Failed to save dashboard to workspace database.'
        );
      }
    }
  };

  const handleRestoreVersion = (version: DashboardVersion) => {
    if (!currentDashboard || !version.definition) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              ...version.definition,
              id: dashboard.id,
              versions: dashboard.versions,
            }
          : dashboard
      )
    );
  };

  const triggerBlobDownload = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportReport = (format: 'csv' | 'json' | 'print') => {
    if (!currentDashboard) return;

    if (format === 'print') {
      window.print();
      return;
    }

    const safeBaseName = currentDashboard.name.replace(/\s+/g, '_');

    if (format === 'json') {
      const content = JSON.stringify(currentDashboard, null, 2);
      triggerBlobDownload(content, `${safeBaseName}_Dashboard.json`, 'application/json;charset=utf-8;');
      return;
    }

    if (format === 'csv') {
      if (filteredRows.length === 0) return;
      const csv = buildSanitizedCsv(filteredRows);
      triggerBlobDownload(csv, `${safeBaseName}_Data.csv`, 'text/csv;charset=utf-8;');
    }
  };

  const handleDuplicateDashboard = (dashboardId: string) => {
    const original = dashboards.find((dashboard) => dashboard.id === dashboardId);
    if (!original) return;
    const copy: DashboardDefinition = {
      ...JSON.parse(JSON.stringify(original)),
      id: `dashboard-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${original.name} (Copy)`,
      status: 'Draft',
      updatedAt: new Date().toISOString(),
    };
    setDashboards((previous) => [copy, ...previous]);
    setActiveDashboardId(copy.id);
    setWorkspaceView('CANVAS');
  };

  const handleDeleteDashboard = (dashboardId: string) => {
    if (dashboards.length <= 1) return;
    const remaining = dashboards.filter((dashboard) => dashboard.id !== dashboardId);
    setDashboards(remaining);
    setActiveDashboardId(remaining[0]?.id || '');
    setWorkspaceView('CANVAS');
  };

  const handleCreateDashboard = (dashboard: DashboardDefinition) => {
    setDashboards((previous) => [dashboard, ...previous]);
    setActiveDashboardId(dashboard.id);
    setWorkspaceView('CANVAS');
  };

  if (!currentDashboard) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold">AURA is preparing your analysis</h2>
          <p className="mt-2 text-sm text-muted-foreground">No dashboard is available yet.</p>
        </div>
      </div>
    );
  }

  const rootThemeClass =
    theme === 'executive-navy'
      ? 'bg-[#0b1120] p-4 rounded-xs'
      : theme === 'midnight-modern'
      ? 'bg-[#09090b] p-4 rounded-xs'
      : theme === 'minimal-contrast'
      ? 'bg-white'
      : '';

  return (
    <div className={`bi-dashboard-root transition-colors ${rootThemeClass}`}>
      {persistenceError && (
        <div
          role="alert"
          className="mb-4 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center justify-between gap-3"
        >
          <span>{persistenceError}</span>
          <button
            type="button"
            onClick={() => setPersistenceError(null)}
            className="font-semibold underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}
      <DashboardHeader
        currentDashboard={currentDashboard}
        datasets={datasets}
        currentDataset={dataset}
        workspaceView={workspaceView}
        isDesignMode={isDesignMode}
        theme={theme}
        hasActiveCrossFilter={Boolean(activeCrossFilter)}
        onSelectDataset={onSelectDataset}
        onSetWorkspaceView={setWorkspaceView}
        onToggleDesignMode={() => setIsDesignMode((previous) => !previous)}
        onChangeTheme={setTheme}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onOpenAiBuilderModal={() => setIsAiBuilderModalOpen(true)}
        onOpenAddVisual={() => setIsAddVisualOpen(true)}
        onOpenVersionHistory={() => setIsVersionHistoryOpen(true)}
        onOpenAskAura={() => setIsAskAuraOpen(true)}
        onSaveDashboard={handleSaveDashboard}
        onExportReport={handleExportReport}
        onNavigateTab={onNavigateTab}
      />

      {workspaceView === 'WORKSPACE_HOME' && (
        <DashboardHomeView
          dashboards={dashboards}
          currentDataset={dataset}
          onOpenDashboard={(id, mode) => {
            setActiveDashboardId(id);
            setWorkspaceView(mode === 'presentation' ? 'PRESENTATION' : 'CANVAS');
          }}
          onOpenCreateModal={() => setIsCreateModalOpen(true)}
          onOpenAiBuilderModal={() => setIsAiBuilderModalOpen(true)}
          onDuplicateDashboard={handleDuplicateDashboard}
          onDeleteDashboard={handleDeleteDashboard}
        />
      )}

      {workspaceView === 'CANVAS' && (
        <ErrorBoundary fallbackTitle="Dashboard could not be displayed">
          <DashboardCanvas
            dashboard={currentDashboard}
            rows={filteredRows}
            allRows={dataset.cleanedRows}
            dateFilterNotice={dateFilterNotice}
            totalRowCount={dataset.cleanedRows.length}
            filteredRowCount={filteredRows.length}
            isDesignMode={isDesignMode}
            theme={theme}
            activeCrossFilter={activeCrossFilter}
            onUpdateFilter={handleUpdateFilter}
            onUpdateDatePreset={handleUpdateDatePreset}
            onClearCrossFilter={() => setActiveCrossFilter(null)}
            onResetAllFilters={handleResetAllFilters}
            onSelectDataPoint={handleSelectDataPoint}
            onDrillThrough={handleDrillThrough}
            onOpenExplain={(visual) => setExplainingVisual(visual)}
            onConfigureVisual={(visual) => setConfiguringVisual(visual)}
            onResizeWidth={handleResizeWidth}
            onMoveVisual={handleMoveVisual}
            onDuplicateVisual={handleDuplicateVisual}
            onDeleteVisual={handleDeleteVisual}
            onOpenAddVisual={() => setIsAddVisualOpen(true)}
          />
        </ErrorBoundary>
      )}

      {workspaceView === 'PRESENTATION' && (
        <ErrorBoundary fallbackTitle="Presentation could not be displayed">
          <PresentationModeView
            dashboard={{ ...currentDashboard, theme }}
            rows={filteredRows}
            onExit={() => setWorkspaceView('CANVAS')}
            activeCrossFilter={activeCrossFilter}
            onSelectDataPoint={handleSelectDataPoint}
            onDrillThrough={handleDrillThrough}
          />
        </ErrorBoundary>
      )}

      <DrillThroughModal data={drillThroughData} onClose={() => setDrillThroughData(null)} />
      <ExplainVisualModal config={explainingVisual} rows={filteredRows} onClose={() => setExplainingVisual(null)} />
      <PropertiesPanel
        config={configuringVisual}
        dataset={dataset}
        onClose={() => setConfiguringVisual(null)}
        onUpdateConfig={handleUpdateConfiguredVisual}
      />
      <AddVisualModal
        isOpen={isAddVisualOpen}
        dataset={dataset}
        onClose={() => setIsAddVisualOpen(false)}
        onAddVisual={handleAddVisual}
      />
      <CreateDashboardModal
        isOpen={isCreateModalOpen}
        datasets={datasets}
        currentDataset={dataset}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={handleCreateDashboard}
      />
      <AiGenerationModal
        isOpen={isAiBuilderModalOpen}
        dataset={dataset}
        onClose={() => setIsAiBuilderModalOpen(false)}
        onComplete={handleCreateDashboard}
      />
      <VersionHistoryModal
        isOpen={isVersionHistoryOpen}
        versions={currentDashboard.versions || []}
        onClose={() => setIsVersionHistoryOpen(false)}
        onRestore={handleRestoreVersion}
      />
      <AskAuraDrawer
        isOpen={isAskAuraOpen}
        onClose={() => setIsAskAuraOpen(false)}
        dashboard={currentDashboard}
        rows={filteredRows}
        activeCrossFilter={activeCrossFilter}
      />
    </div>
  );
};
