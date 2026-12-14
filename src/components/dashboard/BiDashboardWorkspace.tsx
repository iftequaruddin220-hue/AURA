import React, { useEffect, useMemo, useState } from 'react';
import { DatasetState } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { deleteJson, getJson, patchJson, postJson } from '../../lib/apiClient';

import {
  DashboardDefinition,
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
import { buildDatasetSemanticProfile, parseNumericOrNull } from '../../lib/dashboard/semanticProfile';
import { buildDashboardFacts } from '../../lib/dashboard/dashboardFactEngine';
import {
  type DashboardPresetId,
  type DashboardSpec,
  buildDeterministicDashboardSpec,
  dashboardSpecToDefinition,
} from '../../lib/dashboard/spec';
import { ErrorBoundary } from '../ErrorBoundary';

import { DashboardHeader } from './DashboardHeader';
import { DashboardSpecRenderer } from './DashboardSpecRenderer';
import { DashboardCanvas } from './DashboardCanvas';
import { FilterBar } from './FilterBar';
import { PresentationModeView } from './PresentationModeView';
import { DrillThroughModal } from './DrillThroughModal';
import { ExplainVisualModal } from './ExplainVisualModal';
import { PropertiesPanel } from './PropertiesPanel';
import { AddVisualModal } from './AddVisualModal';
import { CreateDashboardModal } from './CreateDashboardModal';
import { AiGenerationModal } from './AiGenerationModal';
import { VersionHistoryModal } from './VersionHistoryModal';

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

function mapServerStatusToUi(status?: string): DashboardDefinition['status'] {
  if (status === 'PUBLISHED') return 'Published';
  if (status === 'SAVED') return 'Saved';
  return 'Draft';
}

function createDefaultDashboards(dataset: DatasetState) {
  const profile = buildDatasetSemanticProfile(dataset);
  const factBundle = buildDashboardFacts(dataset.cleanedRows, profile);
  const executiveSpec = buildDeterministicDashboardSpec(dataset, 'EXECUTIVE_BENTO', {
    profile,
    factBundle,
  });
  const executive = dashboardSpecToDefinition(executiveSpec, dataset, profile);
  const operations = generateAutoDashboard(dataset, 'Operations');
  return ensureUniqueDashboardIds([executive, operations]);
}

export const BiDashboardWorkspace: React.FC<BiDashboardWorkspaceProps> = ({
  dataset,
  datasets = [dataset],
  onSelectDataset,
  onNavigateTab,
}) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const datasetKey = dataset.id || dataset.filename;
  const storageKey = `aura_bi_dashboards_v4_${activeWorkspaceId || 'local'}_${datasetKey}`;

  const [dashboards, setDashboards] = useState<DashboardDefinition[]>(() =>
    createDefaultDashboards(dataset)
  );
  const [persistedServerIds, setPersistedServerIds] = useState<Set<string>>(() => new Set());
  const [activeDashboardId, setActiveDashboardId] = useState<string>(() => dashboards[0]?.id || '');
  const [workspaceView, setWorkspaceView] = useState<DashboardWorkspaceView>('WORKSPACE_HOME');
  const [activePreset, setActivePreset] = useState<DashboardPresetId>('EXECUTIVE_BENTO');
  const [plannedSpec, setPlannedSpec] = useState<DashboardSpec | null>(null);
  const [isDesignMode, setIsDesignMode] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [theme, setTheme] = useState<DashboardTheme>('aura-light');
  const [activeCrossFilter, setActiveCrossFilter] = useState<CrossFilterState | null>(null);
  const [drillThroughData, setDrillThroughData] = useState<DrillThroughData | null>(null);
  const [explainingVisual, setExplainingVisual] = useState<VisualConfig | null>(null);
  const [configuringVisual, setConfiguringVisual] = useState<VisualConfig | null>(null);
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
    setPlannedSpec(null);
    setPersistenceError(null);

    const loadDashboards = async () => {
      if (isAuthenticated && activeWorkspaceId) {
        try {
          const token = await getIdToken();
          if (!token) {
            if (mounted) {
              setPersistenceError(
                'Authentication token unavailable. Could not load workspace dashboards from PostgreSQL.'
              );
            }
            return;
          }
          const resp = await getJson<{
            dashboards: {
              id: string;
              status?: string;
              version?: number;
              definitionJson: DashboardDefinition;
            }[];
          }>(
            `/api/v1/dashboards?workspaceId=${encodeURIComponent(activeWorkspaceId)}&datasetKey=${encodeURIComponent(datasetKey)}`,
            { token }
          );

          const serverIds = new Set<string>();
          const remoteDefs = (resp.dashboards || [])
            .map((row) => {
              if (!row.definitionJson || !Array.isArray(row.definitionJson.visuals)) return null;
              serverIds.add(row.id);
              return {
                ...row.definitionJson,
                id: row.id,
                status: mapServerStatusToUi(row.status),
                version: row.version || row.definitionJson.version || 1,
              } as DashboardDefinition;
            })
            .filter((d): d is DashboardDefinition => Boolean(d));

          if (mounted) {
            setPersistenceError(null);
            setPersistedServerIds(serverIds);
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

  // Unified Filter Engine (shared across Overview, Editor, Presentation & all 5 presets)
  const { rows: filteredRows, dateFilterNotice } = useMemo(() => {
    if (!currentDashboard) {
      return { rows: dataset.cleanedRows, dateFilterNotice: null };
    }
    return filterDashboardRows(
      dataset.cleanedRows,
      currentDashboard.filters || [],
      activeCrossFilter
    );
  }, [dataset.cleanedRows, currentDashboard, activeCrossFilter]);

  // Single Semantic Profile & Verified Fact Bundle shared across all views
  const semanticProfile = useMemo(() => buildDatasetSemanticProfile(dataset), [dataset]);

  const activeFilterDescription = useMemo(() => {
    const parts: string[] = [];
    if (activeCrossFilter) {
      parts.push(`${activeCrossFilter.dimensionCol} = "${activeCrossFilter.value}"`);
    }
    for (const f of currentDashboard?.filters || []) {
      if (f.selectedValues.length > 0) {
        parts.push(`${f.label}: ${f.selectedValues.join(', ')}`);
      }
      if (f.dateRange?.start || f.dateRange?.end) {
        parts.push(`${f.label}: ${f.dateRange.start || '...'} to ${f.dateRange.end || '...'}`);
      } else if (f.datePreset && f.datePreset !== 'ALL') {
        parts.push(`${f.label}: ${f.datePreset}`);
      }
      if (f.numericRange?.min !== undefined || f.numericRange?.max !== undefined) {
        parts.push(`${f.label}: ${f.numericRange.min ?? '-∞'}..${f.numericRange.max ?? '+∞'}`);
      }
    }
    return parts.length > 0 ? parts.join(' · ') : 'All records';
  }, [activeCrossFilter, currentDashboard?.filters]);

  const activeFactBundle = useMemo(
    () =>
      buildDashboardFacts(filteredRows, semanticProfile, {
        filterSummary: activeFilterDescription,
        totalRowCount: dataset.cleanedRows.length,
      }),
    [filteredRows, semanticProfile, activeFilterDescription, dataset.cleanedRows.length]
  );

  const activeSpec = useMemo<DashboardSpec>(() => {
    if (plannedSpec && plannedSpec.preset === activePreset) {
      return plannedSpec;
    }
    return buildDeterministicDashboardSpec(dataset, activePreset, {
      profile: semanticProfile,
      factBundle: activeFactBundle,
    });
  }, [plannedSpec, dataset, activePreset, semanticProfile, activeFactBundle]);

  // Convert the preset currently previewed in Overview into the editable dashboard
  // before entering Editor, Presentation, or saving from Overview.
  const materializeActivePreset = (): DashboardDefinition | null => {
    if (!currentDashboard) return null;

    const generatedDashboard = dashboardSpecToDefinition(activeSpec, dataset, semanticProfile);
    const existingFilters = currentDashboard.filters || [];
    const filters = generatedDashboard.filters.map((filter) => {
      const existing = existingFilters.find((candidate) => candidate.column === filter.column);
      if (!existing) return filter;
      return {
        ...filter,
        selectedValues: existing.selectedValues || [],
        datePreset: existing.datePreset || filter.datePreset || 'ALL',
        dateRange: existing.dateRange,
        numericRange: existing.numericRange,
      };
    });

    const nextDashboard: DashboardDefinition = {
      ...currentDashboard,
      ...generatedDashboard,
      id: currentDashboard.id,
      owner: currentDashboard.owner,
      status: 'Draft',
      version: currentDashboard.version || 1,
      theme,
      filters,
      isFavorite: currentDashboard.isFavorite,
      versions: currentDashboard.versions || [],
      updatedAt: new Date().toISOString(),
    };

    setDashboards((previous) =>
      previous.map((dashboard) => (dashboard.id === currentDashboard.id ? nextDashboard : dashboard))
    );
    return nextDashboard;
  };

  const handleSetWorkspaceView = (view: DashboardWorkspaceView) => {
    if (view !== 'WORKSPACE_HOME' && workspaceView === 'WORKSPACE_HOME') {
      materializeActivePreset();
    }
    setWorkspaceView(view);
  };

  const handleSelectPreset = (preset: DashboardPresetId) => {
    setActivePreset(preset);
    if (plannedSpec && plannedSpec.preset !== preset) {
      setPlannedSpec(null);
    }
  };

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
                filter.id === filterId
                  ? { ...filter, datePreset: preset, dateRange: undefined }
                  : filter
              ),
            }
          : dashboard
      )
    );
  };

  const handleUpdateDateRange = (
    filterId: string,
    range: { start: string; end: string } | undefined
  ) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              filters: dashboard.filters.map((filter) =>
                filter.id === filterId
                  ? { ...filter, dateRange: range, datePreset: range ? 'ALL' : filter.datePreset }
                  : filter
              ),
            }
          : dashboard
      )
    );
  };

  const handleUpdateNumericRange = (
    filterId: string,
    range: { min?: number; max?: number } | undefined
  ) => {
    if (!currentDashboard) return;
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              filters: dashboard.filters.map((filter) =>
                filter.id === filterId ? { ...filter, numericRange: range } : filter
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
                dateRange: undefined,
                numericRange: undefined,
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
          const v = parseNumericOrNull(row[resolvedMetric]);
          return v !== null ? total + v : total;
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

  const handleSaveDashboard = async (targetStatus: 'SAVED' | 'PUBLISHED' = 'SAVED') => {
    if (!currentDashboard || isSaving) return;
    const dashboardToSave =
      workspaceView === 'WORKSPACE_HOME'
        ? materializeActivePreset() || currentDashboard
        : currentDashboard;
    setIsSaving(true);
    setPersistenceError(null);

    const versionSnapshot: DashboardVersion = {
      id: `version-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      versionNumber: (dashboardToSave.version || 1) + 1,
      versionName:
        targetStatus === 'PUBLISHED'
          ? `Published ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
          : `Saved ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
      timestamp: new Date().toISOString(),
      definition: JSON.parse(JSON.stringify(dashboardToSave)),
      description: `${targetStatus === 'PUBLISHED' ? 'Published' : 'Saved'} ${dashboardToSave.visuals.length} visuals`,
    };

    const draftPayload: DashboardDefinition = {
      ...dashboardToSave,
      theme,
      preset: activePreset,
      versions: [versionSnapshot, ...(dashboardToSave.versions || [])].slice(0, 20),
      updatedAt: new Date().toISOString(),
    };

    if (isAuthenticated && activeWorkspaceId) {
      try {
        const token = await getIdToken();
        if (!token) {
          throw new Error('Authentication token unavailable.');
        }

        const alreadyOnServer = persistedServerIds.has(dashboardToSave.id);
        const resp = alreadyOnServer
          ? await patchJson<{ dashboard: { id: string; status: string; version: number } }>(
              `/api/v1/dashboards/${encodeURIComponent(dashboardToSave.id)}`,
              {
                name: draftPayload.name,
                status: targetStatus,
                expectedVersion: dashboardToSave.version || 1,
                versionComment: versionSnapshot.description,
                definitionJson: draftPayload,
              },
              { token }
            )
          : await postJson<{ dashboard: { id: string; status: string; version: number } }>(
              '/api/v1/dashboards',
              {
                id: draftPayload.id,
                workspaceId: activeWorkspaceId,
                datasetKey,
                name: draftPayload.name,
                status: targetStatus,
                versionComment: versionSnapshot.description,
                definitionJson: draftPayload,
              },
              { token }
            );

        const ackStatus = mapServerStatusToUi(resp.dashboard.status);
        const ackVersion = resp.dashboard.version || 1;

        setPersistedServerIds((prev) => new Set(prev).add(resp.dashboard.id));
        setDashboards((previous) =>
          previous.map((dashboard) =>
            dashboard.id === dashboardToSave.id
              ? {
                  ...draftPayload,
                  id: resp.dashboard.id,
                  status: ackStatus,
                  version: ackVersion,
                }
              : dashboard
          )
        );
      } catch (err) {
        setPersistenceError(
          err instanceof Error
            ? `Could not save dashboard to workspace database: ${err.message}`
            : 'Could not save dashboard to workspace database.'
        );
      } finally {
        setIsSaving(false);
      }
      return;
    }

    // Signed out: keep honest local Draft status in browser IndexedDB
    setDashboards((previous) =>
      previous.map((dashboard) =>
        dashboard.id === dashboardToSave.id
          ? {
              ...draftPayload,
              status: 'Draft',
            }
          : dashboard
      )
    );
    setIsSaving(false);
  };

  const handleOpenVersionHistory = async () => {
    setIsVersionHistoryOpen(true);
    if (!currentDashboard || !isAuthenticated || !persistedServerIds.has(currentDashboard.id)) return;
    try {
      const token = await getIdToken();
      if (!token) return;
      const resp = await getJson<{
        versions: {
          id: string;
          versionNumber: number;
          comment: string;
          savedByUid: string;
          definitionJson: DashboardDefinition;
          createdAt: string;
        }[];
      }>(`/api/v1/dashboards/${encodeURIComponent(currentDashboard.id)}/versions`, { token });

      if (Array.isArray(resp.versions) && resp.versions.length > 0) {
        const mapped: DashboardVersion[] = resp.versions.map((v) => ({
          id: v.id,
          versionId: v.id,
          versionNumber: v.versionNumber,
          versionName: `v${v.versionNumber}`,
          comment: v.comment,
          description: v.comment,
          savedBy: v.savedByUid,
          timestamp: v.createdAt,
          definition: v.definitionJson,
          visualCount: v.definitionJson?.visuals?.length,
        }));
        setDashboards((prev) =>
          prev.map((d) => (d.id === currentDashboard.id ? { ...d, versions: mapped } : d))
        );
      }
    } catch {
      // Keep local versions if server version fetch fails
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
              version: dashboard.version,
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
      const definition =
        workspaceView === 'WORKSPACE_HOME'
          ? materializeActivePreset() || currentDashboard
          : currentDashboard;
      const content = JSON.stringify({ spec: activeSpec, definition }, null, 2);
      triggerBlobDownload(content, `${safeBaseName}_DashboardSpec.json`, 'application/json;charset=utf-8;');
      return;
    }

    if (format === 'csv') {
      if (filteredRows.length === 0) return;
      const csv = buildSanitizedCsv(filteredRows);
      triggerBlobDownload(csv, `${safeBaseName}_Data.csv`, 'text/csv;charset=utf-8;');
    }
  };

  const handleDeleteDashboard = async (dashboardId: string) => {
    if (dashboards.length <= 1) return;

    if (isAuthenticated && persistedServerIds.has(dashboardId)) {
      try {
        const token = await getIdToken();
        if (token) {
          await deleteJson(`/api/v1/dashboards/${encodeURIComponent(dashboardId)}`, { token });
          setPersistedServerIds((prev) => {
            const next = new Set(prev);
            next.delete(dashboardId);
            return next;
          });
        }
      } catch (err) {
        setPersistenceError(
          err instanceof Error ? `Failed to delete dashboard: ${err.message}` : 'Failed to delete dashboard.'
        );
        return;
      }
    }

    const remaining = dashboards.filter((dashboard) => dashboard.id !== dashboardId);
    setDashboards(remaining);
    setActiveDashboardId(remaining[0]?.id || '');
  };

  const handleCreateDashboard = (dashboard: DashboardDefinition, spec?: DashboardSpec) => {
    setDashboards((previous) => [dashboard, ...previous]);
    setActiveDashboardId(dashboard.id);
    setActivePreset(
      spec?.preset ||
        dashboard.preset ||
        (dashboard.type === 'Operations'
          ? 'OPERATIONS_MONITOR'
          : dashboard.type === 'Finance'
          ? 'FINANCE_REVIEW'
          : 'EXECUTIVE_BENTO')
    );
    if (spec) {
      setPlannedSpec(spec);
      setWorkspaceView('WORKSPACE_HOME');
    } else {
      setPlannedSpec(null);
      setWorkspaceView('CANVAS');
    }
  };

  if (!currentDashboard) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold text-slate-900">Preparing dashboard workspace</h2>
          <p className="mt-2 text-sm text-slate-500">No dashboard is available yet.</p>
        </div>
      </div>
    );
  }

  const rootThemeClass =
    theme === 'executive-navy' && workspaceView === 'CANVAS'
      ? 'bg-[#0b1120] p-4 rounded-2xl'
      : theme === 'midnight-modern' && workspaceView === 'CANVAS'
      ? 'bg-[#09090b] p-4 rounded-2xl'
      : '';

  return (
    <div className={`bi-dashboard-root transition-colors ${rootThemeClass}`}>
      {persistenceError && (
        <div
          role="alert"
          className="mb-4 p-3.5 rounded-2xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs flex items-center justify-between gap-3"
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
        dashboards={dashboards}
        datasets={datasets}
        currentDataset={dataset}
        workspaceView={workspaceView}
        isDesignMode={isDesignMode}
        isSaving={isSaving}
        theme={theme}
        hasActiveCrossFilter={Boolean(activeCrossFilter)}
        onSelectDashboard={(id) => {
          const selected = dashboards.find((dashboard) => dashboard.id === id);
          if (!selected) return;
          setActiveDashboardId(id);
          setActivePreset(
            selected.preset ||
              (selected.type === 'Operations'
                ? 'OPERATIONS_MONITOR'
                : selected.type === 'Finance'
                ? 'FINANCE_REVIEW'
                : 'EXECUTIVE_BENTO')
          );
          setPlannedSpec(null);
          setActiveCrossFilter(null);
        }}
        onSelectDataset={onSelectDataset}
        onSetWorkspaceView={handleSetWorkspaceView}
        onToggleDesignMode={() => setIsDesignMode((previous) => !previous)}
        onChangeTheme={setTheme}
        onOpenCreateModal={() => setIsCreateModalOpen(true)}
        onOpenAiBuilderModal={() => setIsAiBuilderModalOpen(true)}
        onOpenAddVisual={() => setIsAddVisualOpen(true)}
        onOpenVersionHistory={() => void handleOpenVersionHistory()}
        onOpenAskAura={() => onNavigateTab?.('ask')}
        onSaveDashboard={(status) => void handleSaveDashboard(status)}
        onDeleteDashboard={(id) => void handleDeleteDashboard(id)}
        onExportReport={handleExportReport}
        onNavigateTab={onNavigateTab}
      />

      {/* VIEW 1: OVERVIEW — Unified AURA Soft Bento & 5 Presets sharing the live filter state */}
      {workspaceView === 'WORKSPACE_HOME' && (
        <ErrorBoundary fallbackTitle="Dashboard overview could not be displayed">
          <FilterBar
            filters={currentDashboard.filters}
            activeCrossFilter={activeCrossFilter}
            deduplicatedRows={dataset.cleanedRows}
            filteredRowCount={filteredRows.length}
            totalRowCount={dataset.cleanedRows.length}
            onUpdateFilter={handleUpdateFilter}
            onUpdateDatePreset={handleUpdateDatePreset}
            onUpdateDateRange={handleUpdateDateRange}
            onUpdateNumericRange={handleUpdateNumericRange}
            onClearCrossFilter={() => setActiveCrossFilter(null)}
            onResetAllFilters={handleResetAllFilters}
          />
          <DashboardSpecRenderer
            dataset={dataset}
            filteredRows={filteredRows}
            profile={semanticProfile}
            factBundle={activeFactBundle}
            spec={activeSpec}
            activePreset={activePreset}
            activeCrossFilter={activeCrossFilter}
            onSelectPreset={handleSelectPreset}
            onSelectDataPoint={handleSelectDataPoint}
            onDrillThrough={handleDrillThrough}
            onOpenExplain={(visual) => setExplainingVisual(visual)}
            onOpenEditor={() => {
              setIsDesignMode(true);
              handleSetWorkspaceView('CANVAS');
            }}
            onOpenAiPlanner={() => setIsAiBuilderModalOpen(true)}
          />
        </ErrorBoundary>
      )}

      {/* VIEW 2: EDITOR — Interactive Visual Builder with Properties Panel & Layout Controls */}
      {workspaceView === 'CANVAS' && (
        <ErrorBoundary fallbackTitle="Dashboard editor could not be displayed">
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
            onUpdateDateRange={handleUpdateDateRange}
            onUpdateNumericRange={handleUpdateNumericRange}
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

      {/* VIEW 3: PRESENTATION — Clean Print/PDF Executive View */}
      {workspaceView === 'PRESENTATION' && (
        <ErrorBoundary fallbackTitle="Presentation could not be displayed">
          <PresentationModeView
            dashboard={{ ...currentDashboard, theme }}
            rows={filteredRows}
            onExit={() => setWorkspaceView('WORKSPACE_HOME')}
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
        onCreate={(d) => handleCreateDashboard(d)}
      />
      <AiGenerationModal
        isOpen={isAiBuilderModalOpen}
        dataset={dataset}
        onClose={() => setIsAiBuilderModalOpen(false)}
        onComplete={(d, spec) => handleCreateDashboard(d, spec)}
      />
      <VersionHistoryModal
        isOpen={isVersionHistoryOpen}
        versions={currentDashboard.versions || []}
        onClose={() => setIsVersionHistoryOpen(false)}
        onRestore={handleRestoreVersion}
      />
    </div>
  );
};
