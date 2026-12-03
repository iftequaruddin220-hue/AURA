import React, { useEffect, useMemo, useState } from 'react';
import { DatasetState, RawRow } from '../../types';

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
  generateDeterministicInsights,
} from '../../lib/dashboardVisualEngine';

import {
  saveStateAsync,
  loadStateAsync,
} from '../../lib/storageEngine';

import { parseDateDeterministic } from '../../lib/calendarEngine';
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

/**
 * Ensures dashboard IDs remain unique.
 *
 * This is intentionally deterministic for normal existing IDs.
 * Only missing/duplicate IDs receive a generated ID.
 */
function ensureUniqueDashboardIds(
  list: DashboardDefinition[]
): DashboardDefinition[] {
  const seen = new Set<string>();

  return list.map((dashboard, index) => {
    let id = dashboard.id;

    if (!id || seen.has(id)) {
      id = `dashboard-${index + 1}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
    }

    seen.add(id);

    return id === dashboard.id
      ? dashboard
      : {
          ...dashboard,
          id,
        };
  });
}

/**
 * Creates the default analyst dashboard suite.
 *
 * Important:
 * We continue using the existing dashboard generation engine.
 * We are NOT replacing it with mock dashboards.
 */
function createDefaultDashboards(dataset: DatasetState) {
  const executive = generateAutoDashboard(dataset, 'Executive');
  const sales = generateAutoDashboard(dataset, 'Sales');
  const operations = generateAutoDashboard(dataset, 'Operations');

  return ensureUniqueDashboardIds([
    executive,
    sales,
    operations,
  ]);
}

export const BiDashboardWorkspace: React.FC<
  BiDashboardWorkspaceProps
> = ({
  dataset,
  datasets = [dataset],
  onSelectDataset,
  onNavigateTab,
}) => {
  const storageKey = `aura_bi_dashboards_v2_${dataset.filename}`;

  /**
   * ---------------------------------------------------------
   * DASHBOARDS
   * ---------------------------------------------------------
   */

  const [dashboards, setDashboards] = useState<
    DashboardDefinition[]
  >(() => {
    try {
      const saved = localStorage.getItem(storageKey);

      if (saved) {
        const parsed = JSON.parse(saved);

        if (Array.isArray(parsed) && parsed.length > 0) {
          return ensureUniqueDashboardIds(parsed);
        }
      }
    } catch (error) {
      console.error(
        'AURA: failed to load saved dashboards',
        error
      );
    }

    return createDefaultDashboards(dataset);
  });

  const [activeDashboardId, setActiveDashboardId] =
    useState<string>(() => dashboards[0]?.id || '');

  /**
   * ---------------------------------------------------------
   * WORKSPACE STATE
   * ---------------------------------------------------------
   *
   * CANVAS is intentionally the default.
   *
   * The user should land directly inside their analysis,
   * not inside a technical configuration screen.
   */
  const [workspaceView, setWorkspaceView] =
    useState<DashboardWorkspaceView>('CANVAS');

  const [isDesignMode, setIsDesignMode] =
    useState(false);

  const [theme, setTheme] =
    useState<DashboardTheme>('aura-light');

  /**
   * ---------------------------------------------------------
   * ANALYTICAL INTERACTION STATE
   * ---------------------------------------------------------
   */

  const [activeCrossFilter, setActiveCrossFilter] =
    useState<CrossFilterState | null>(null);

  const [drillThroughData, setDrillThroughData] =
    useState<DrillThroughData | null>(null);

  /**
   * ---------------------------------------------------------
   * ANALYST ACTIONS
   * ---------------------------------------------------------
   */

  const [explainingVisual, setExplainingVisual] =
    useState<VisualConfig | null>(null);

  const [configuringVisual, setConfiguringVisual] =
    useState<VisualConfig | null>(null);

  const [isAskAuraOpen, setIsAskAuraOpen] =
    useState(false);

  const [isCreateModalOpen, setIsCreateModalOpen] =
    useState(false);

  const [isAiBuilderModalOpen, setIsAiBuilderModalOpen] =
    useState(false);

  const [isAddVisualOpen, setIsAddVisualOpen] =
    useState(false);

  const [isVersionHistoryOpen, setIsVersionHistoryOpen] =
    useState(false);

  /**
   * ---------------------------------------------------------
   * CURRENT DASHBOARD
   * ---------------------------------------------------------
   */

  const currentDashboard = useMemo(() => {
    return (
      dashboards.find(
        dashboard => dashboard.id === activeDashboardId
      ) || dashboards[0]
    );
  }, [dashboards, activeDashboardId]);

  /**
   * ---------------------------------------------------------
   * PERSISTENCE
   * ---------------------------------------------------------
   */

  useEffect(() => {
    try {
      void saveStateAsync(storageKey, dashboards);
    } catch (error) {
      console.error(
        'AURA: failed to persist dashboards',
        error
      );
    }
  }, [dashboards, storageKey]);

  /**
   * ---------------------------------------------------------
   * DATASET CHANGE
   * ---------------------------------------------------------
   */

  useEffect(() => {
    let mounted = true;

    const loadDashboards = async () => {
      try {
        const saved =
          await loadStateAsync<DashboardDefinition[]>(
            storageKey
          );

        if (
          mounted &&
          Array.isArray(saved) &&
          saved.length > 0
        ) {
          const sanitized =
            ensureUniqueDashboardIds(saved);

          setDashboards(sanitized);

          setActiveDashboardId(previousId => {
            return sanitized.some(
              dashboard => dashboard.id === previousId
            )
              ? previousId
              : sanitized[0].id;
          });

          return;
        }
      } catch (error) {
        console.warn(
          'AURA: saved dashboard state unavailable; generating fresh analysis',
          error
        );
      }

      if (mounted) {
        const generated =
          createDefaultDashboards(dataset);

        setDashboards(generated);
        setActiveDashboardId(generated[0]?.id || '');
      }
    };

    void loadDashboards();

    return () => {
      mounted = false;
    };
  }, [dataset.filename, storageKey]);

  /**
   * ---------------------------------------------------------
   * FILTER ENGINE
   * ---------------------------------------------------------
   */

  const filteredRows = useMemo(() => {
    if (!currentDashboard) {
      return dataset.cleanedRows;
    }

    let rows = dataset.cleanedRows;

    for (const filter of currentDashboard.filters || []) {
      if (
        filter.type === 'dimension' &&
        filter.selectedValues?.length > 0
      ) {
        const selectedValues = new Set(
          filter.selectedValues.map(value =>
            String(value).toLowerCase()
          )
        );

        rows = rows.filter(row => {
          const value = String(
            row[filter.column] ?? ''
          ).toLowerCase();

          return selectedValues.has(value);
        });
      }

      if (
        filter.type === 'date' &&
        filter.datePreset &&
        filter.datePreset !== 'ALL'
      ) {
        const dateRows = rows
          .map(row => ({
            row,
            date: parseDateDeterministic(
              row[filter.column]
            ),
          }))
          .filter(
            (
              item
            ): item is {
              row: RawRow;
              date: Date;
            } => item.date !== null
          )
          .sort(
            (a, b) =>
              a.date.getTime() - b.date.getTime()
          );

        if (dateRows.length === 0) {
          continue;
        }

        const latest =
          dateRows[dateRows.length - 1].date;

        const latestTime = latest.getTime();

        switch (filter.datePreset) {
          case 'LAST_30': {
            const cutoff =
              latestTime -
              30 * 24 * 60 * 60 * 1000;

            rows = dateRows
              .filter(
                item =>
                  item.date.getTime() >= cutoff
              )
              .map(item => item.row);

            break;
          }

          case 'LAST_90': {
            const cutoff =
              latestTime -
              90 * 24 * 60 * 60 * 1000;

            rows = dateRows
              .filter(
                item =>
                  item.date.getTime() >= cutoff
              )
              .map(item => item.row);

            break;
          }

          case 'Q1':
            rows = dateRows
              .filter(
                item =>
                  item.date.getUTCMonth() <= 2
              )
              .map(item => item.row);
            break;

          case 'Q2':
            rows = dateRows
              .filter(
                item =>
                  item.date.getUTCMonth() >= 3 &&
                  item.date.getUTCMonth() <= 5
              )
              .map(item => item.row);
            break;

          case 'H1':
            rows = dateRows
              .filter(
                item =>
                  item.date.getUTCMonth() <= 5
              )
              .map(item => item.row);
            break;

          case 'H2':
            rows = dateRows
              .filter(
                item =>
                  item.date.getUTCMonth() >= 6
              )
              .map(item => item.row);
            break;

          default:
            break;
        }
      }
    }

    /**
     * Cross-filtering remains intact.
     *
     * This is an important analyst capability:
     * clicking a visual should affect the rest of
     * the analysis.
     */
    if (activeCrossFilter) {
      const dimension =
        activeCrossFilter.dimensionCol;

      const target =
        String(
          activeCrossFilter.value
        ).toLowerCase();

      rows = rows.filter(row =>
        String(
          row[dimension] ?? ''
        ).toLowerCase() === target
      );
    }

    return rows;
  }, [
    dataset.cleanedRows,
    currentDashboard,
    activeCrossFilter,
  ]);

  /**
   * ---------------------------------------------------------
   * FILTER ACTIONS
   * ---------------------------------------------------------
   */

  const handleUpdateFilter = (
    filterId: string,
    selectedValues: string[]
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        return {
          ...dashboard,
          filters: dashboard.filters.map(
            filter =>
              filter.id === filterId
                ? {
                    ...filter,
                    selectedValues,
                  }
                : filter
          ),
        };
      })
    );
  };

  const handleUpdateDatePreset = (
    filterId: string,
    preset: string
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        return {
          ...dashboard,
          filters: dashboard.filters.map(
            filter =>
              filter.id === filterId
                ? {
                    ...filter,
                    datePreset:
                      preset as any,
                  }
                : filter
          ),
        };
      })
    );
  };

  const handleResetAllFilters = () => {
    if (!currentDashboard) return;

    setActiveCrossFilter(null);

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        return {
          ...dashboard,
          filters: dashboard.filters.map(
            filter => ({
              ...filter,
              selectedValues: [],
              datePreset: 'ALL',
            })
          ),
        };
      })
    );
  };

  /**
   * ---------------------------------------------------------
   * CROSS FILTERING
   * ---------------------------------------------------------
   */

  const handleSelectDataPoint = (
    dimensionCol: string,
    value: string,
    sourceVisualId: string
  ) => {
    if (
      activeCrossFilter &&
      activeCrossFilter.dimensionCol ===
        dimensionCol &&
      activeCrossFilter.value === value
    ) {
      setActiveCrossFilter(null);
      return;
    }

    setActiveCrossFilter({
      dimensionCol,
      value,
      sourceVisualId,
    });
  };

  /**
   * ---------------------------------------------------------
   * DRILL THROUGH
   * ---------------------------------------------------------
   */

  const handleDrillThrough = (
    dimensionCol: string,
    value: string
  ) => {
    if (!currentDashboard) return;

    const matchingRecords =
      dataset.cleanedRows.filter(
        row =>
          String(
            row[dimensionCol] ?? ''
          ).toLowerCase() ===
          value.toLowerCase()
      );

    const metricColumn =
      currentDashboard.kpiMetrics?.[0];

    const aggregatedValue =
      metricColumn
        ? matchingRecords.reduce(
            (total, row) =>
              total +
              (Number(row[metricColumn]) || 0),
            0
          )
        : 0;

    setDrillThroughData({
      isOpen: true,
      dimensionCol,
      dimensionValue: value,
      records: matchingRecords,
      totalRecords: matchingRecords.length,
      aggregatedValue,
      metricLabel:
        metricColumn || 'Value',
    });
  };

  /**
   * ---------------------------------------------------------
   * VISUAL MANAGEMENT
   * ---------------------------------------------------------
   */

  const handleResizeWidth = (
    visualId: string,
    width: 1 | 2 | 3 | 4
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals: dashboard.visuals.map(
                visual =>
                  visual.id === visualId
                    ? {
                        ...visual,
                        width,
                      }
                    : visual
              ),
            }
          : dashboard
      )
    );
  };

  const handleMoveVisual = (
    visualId: string,
    direction: 'up' | 'down'
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        const visuals = [
          ...dashboard.visuals,
        ];

        const index = visuals.findIndex(
          visual => visual.id === visualId
        );

        if (index === -1) {
          return dashboard;
        }

        const targetIndex =
          direction === 'up'
            ? index - 1
            : index + 1;

        if (
          targetIndex < 0 ||
          targetIndex >= visuals.length
        ) {
          return dashboard;
        }

        [
          visuals[index],
          visuals[targetIndex],
        ] = [
          visuals[targetIndex],
          visuals[index],
        ];

        return {
          ...dashboard,
          visuals,
        };
      })
    );
  };

  const handleDuplicateVisual = (
    visualId: string
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        const original =
          dashboard.visuals.find(
            visual =>
              visual.id === visualId
          );

        if (!original) {
          return dashboard;
        }

        const copy: VisualConfig = {
          ...original,
          id: `visual-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 7)}`,
          title: `${original.title} (Copy)`,
        };

        return {
          ...dashboard,
          visuals: [
            ...dashboard.visuals,
            copy,
          ],
        };
      })
    );
  };

  const handleDeleteVisual = (
    visualId: string
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals:
                dashboard.visuals.filter(
                  visual =>
                    visual.id !== visualId
                ),
            }
          : dashboard
      )
    );
  };

  const handleAddVisual = (
    visual: VisualConfig
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals: [
                ...dashboard.visuals,
                visual,
              ],
            }
          : dashboard
      )
    );
  };

  const handleUpdateConfiguredVisual = (
    updated: VisualConfig
  ) => {
    if (!currentDashboard) return;

    setDashboards(previous =>
      previous.map(dashboard =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              visuals:
                dashboard.visuals.map(
                  visual =>
                    visual.id === updated.id
                      ? updated
                      : visual
                ),
            }
          : dashboard
      )
    );

    setConfiguringVisual(updated);
  };

  /**
   * ---------------------------------------------------------
   * VERSIONING
   * ---------------------------------------------------------
   */

  const handleSaveDashboard = () => {
    if (!currentDashboard) return;

    const versionSnapshot: DashboardVersion =
      {
        id: `version-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 7)}`,

        versionName: `Snapshot ${new Date().toLocaleTimeString(
          [],
          {
            hour: '2-digit',
            minute: '2-digit',
          }
        )}`,

        timestamp:
          new Date().toISOString(),

        definition:
          JSON.parse(
            JSON.stringify(
              currentDashboard
            )
          ),

        description:
          `Saved ${currentDashboard.visuals.length} visuals and ${currentDashboard.filters.length} filters`,
      };

    setDashboards(previous =>
      previous.map(dashboard => {
        if (
          dashboard.id !==
          currentDashboard.id
        ) {
          return dashboard;
        }

        return {
          ...dashboard,
          versions: [
            versionSnapshot,
            ...(dashboard.versions || []),
          ].slice(0, 10),
          status: 'Draft',
          updatedAt:
            new Date().toISOString(),
        };
      })
    );
  };

  const handleRestoreVersion = (
    version: DashboardVersion
  ) => {
    if (
      !currentDashboard ||
      !version.definition
    ) {
      return;
    }

    setDashboards(previous =>
      previous.map(dashboard =>
        dashboard.id === currentDashboard.id
          ? {
              ...dashboard,
              ...version.definition,
              id: dashboard.id,
              versions:
                dashboard.versions,
            }
          : dashboard
      )
    );
  };

  /**
   * ---------------------------------------------------------
   * EXPORT
   * ---------------------------------------------------------
   */

  const handleExportReport = (
    format: 'csv' | 'json' | 'print'
  ) => {
    if (!currentDashboard) return;

    if (format === 'print') {
      window.print();
      return;
    }

    if (format === 'json') {
      const content =
        JSON.stringify(
          currentDashboard,
          null,
          2
        );

      const uri =
        'data:application/json;charset=utf-8,' +
        encodeURIComponent(content);

      const link =
        document.createElement('a');

      link.href = uri;

      link.download =
        `${currentDashboard.name.replace(
          /\s+/g,
          '_'
        )}_Dashboard.json`;

      document.body.appendChild(link);
      link.click();
      link.remove();

      return;
    }

    if (format === 'csv') {
      if (filteredRows.length === 0) {
        return;
      }

      const headers =
        Object.keys(filteredRows[0]);

      const csvRows =
        filteredRows.map(row =>
          headers
            .map(header =>
              `"${String(
                row[header] ?? ''
              ).replace(/"/g, '""')}"`
            )
            .join(',')
        );

      const csv =
        [
          headers.join(','),
          ...csvRows,
        ].join('\n');

      const uri =
        'data:text/csv;charset=utf-8,' +
        encodeURIComponent(csv);

      const link =
        document.createElement('a');

      link.href = uri;

      link.download =
        `${currentDashboard.name.replace(
          /\s+/g,
          '_'
        )}_Data.csv`;

      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  };

  /**
   * ---------------------------------------------------------
   * DASHBOARD MANAGEMENT
   * ---------------------------------------------------------
   */

  const handleDuplicateDashboard = (
    dashboardId: string
  ) => {
    const original =
      dashboards.find(
        dashboard =>
          dashboard.id === dashboardId
      );

    if (!original) return;

    const copy: DashboardDefinition = {
      ...JSON.parse(
        JSON.stringify(original)
      ),

      id: `dashboard-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`,

      name: `${original.name} (Copy)`,

      status: 'Draft',

      updatedAt:
        new Date().toISOString(),
    };

    setDashboards(previous => [
      copy,
      ...previous,
    ]);

    setActiveDashboardId(copy.id);
    setWorkspaceView('CANVAS');
  };

  const handleDeleteDashboard = (
    dashboardId: string
  ) => {
    if (dashboards.length <= 1) {
      return;
    }

    const remaining =
      dashboards.filter(
        dashboard =>
          dashboard.id !== dashboardId
      );

    setDashboards(remaining);

    setActiveDashboardId(
      remaining[0]?.id || ''
    );

    setWorkspaceView('CANVAS');
  };

  const handleCreateDashboard = (
    dashboard: DashboardDefinition
  ) => {
    setDashboards(previous => [
      dashboard,
      ...previous,
    ]);

    setActiveDashboardId(
      dashboard.id
    );

    setWorkspaceView('CANVAS');
  };

  /**
   * ---------------------------------------------------------
   * SAFETY
   * ---------------------------------------------------------
   */

  if (!currentDashboard) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="text-center">
          <h2 className="text-lg font-semibold">
            AURA is preparing your analysis
          </h2>

          <p className="mt-2 text-sm text-muted-foreground">
            No dashboard is available yet.
          </p>
        </div>
      </div>
    );
  }

  /**
   * ---------------------------------------------------------
   * UI
   * ---------------------------------------------------------
   */

  return (
    <div
      className={`bi-dashboard-root ${
        theme === 'executive-navy'
          ? 'bg-[#0f172a]/5'
          : ''
      }`}
    >
      {/* 
        IMPORTANT:
        Keep the existing DashboardHeader because it
        contains working dashboard controls.

        The product-level navigation should be simplified
        outside this component rather than destroying the
        dashboard functionality here.
      */}
      <DashboardHeader
        currentDashboard={
          currentDashboard
        }
        datasets={datasets}
        currentDataset={dataset}
        workspaceView={workspaceView}
        isDesignMode={isDesignMode}
        theme={theme}
        hasActiveCrossFilter={Boolean(
          activeCrossFilter
        )}
        onSelectDataset={
          onSelectDataset
        }
        onSetWorkspaceView={
          setWorkspaceView
        }
        onToggleDesignMode={() =>
          setIsDesignMode(
            previous => !previous
          )
        }
        onChangeTheme={setTheme}
        onOpenCreateModal={() =>
          setIsCreateModalOpen(true)
        }
        onOpenAiBuilderModal={() =>
          setIsAiBuilderModalOpen(true)
        }
        onOpenAddVisual={() =>
          setIsAddVisualOpen(true)
        }
        onOpenVersionHistory={() =>
          setIsVersionHistoryOpen(true)
        }
        onOpenAskAura={() =>
          setIsAskAuraOpen(true)
        }
        onSaveDashboard={
          handleSaveDashboard
        }
        onExportReport={
          handleExportReport
        }
        onNavigateTab={
          onNavigateTab
        }
      />

      {/* Dashboard home */}
      {workspaceView ===
        'WORKSPACE_HOME' && (
        <DashboardHomeView
          dashboards={dashboards}
          currentDataset={dataset}
          onOpenDashboard={(
            id,
            mode
          ) => {
            setActiveDashboardId(id);

            setWorkspaceView(
              mode === 'presentation'
                ? 'PRESENTATION'
                : 'CANVAS'
            );
          }}
          onOpenCreateModal={() =>
            setIsCreateModalOpen(true)
          }
          onOpenAiBuilderModal={() =>
            setIsAiBuilderModalOpen(true)
          }
          onDuplicateDashboard={
            handleDuplicateDashboard
          }
          onDeleteDashboard={
            handleDeleteDashboard
          }
        />
      )}

      {/* Main analytical canvas */}
      {workspaceView === 'CANVAS' && (
        <ErrorBoundary
          fallbackTitle="Dashboard could not be displayed"
        >
          <DashboardCanvas
            dashboard={
              currentDashboard
            }
            rows={filteredRows}
            totalRowCount={
              dataset.cleanedRows
                .length
            }
            filteredRowCount={
              filteredRows.length
            }
            isDesignMode={
              isDesignMode
            }
            theme={theme}
            activeCrossFilter={
              activeCrossFilter
            }
            onUpdateFilter={
              handleUpdateFilter
            }
            onUpdateDatePreset={
              handleUpdateDatePreset
            }
            onClearCrossFilter={() =>
              setActiveCrossFilter(
                null
              )
            }
            onResetAllFilters={
              handleResetAllFilters
            }
            onSelectDataPoint={
              handleSelectDataPoint
            }
            onDrillThrough={
              handleDrillThrough
            }
            onOpenExplain={visual =>
              setExplainingVisual(
                visual
              )
            }
            onConfigureVisual={visual =>
              setConfiguringVisual(
                visual
              )
            }
            onResizeWidth={
              handleResizeWidth
            }
            onMoveVisual={
              handleMoveVisual
            }
            onDuplicateVisual={
              handleDuplicateVisual
            }
            onDeleteVisual={
              handleDeleteVisual
            }
            onOpenAddVisual={() =>
              setIsAddVisualOpen(
                true
              )
            }
          />
        </ErrorBoundary>
      )}

      {/* Presentation */}
      {workspaceView ===
        'PRESENTATION' && (
        <ErrorBoundary
          fallbackTitle="Presentation could not be displayed"
        >
          <PresentationModeView
            dashboard={
              currentDashboard
            }
            rows={filteredRows}
            onExit={() =>
              setWorkspaceView(
                'CANVAS'
              )
            }
            activeCrossFilter={
              activeCrossFilter
            }
            onSelectDataPoint={
              handleSelectDataPoint
            }
            onDrillThrough={
              handleDrillThrough
            }
          />
        </ErrorBoundary>
      )}

      {/* Drill-through */}
      <DrillThroughModal
        data={drillThroughData}
        onClose={() =>
          setDrillThroughData(null)
        }
      />

      {/* Explain */}
      <ExplainVisualModal
        config={explainingVisual}
        rows={filteredRows}
        onClose={() =>
          setExplainingVisual(null)
        }
      />

      {/* Visual properties */}
      <PropertiesPanel
        config={configuringVisual}
        dataset={dataset}
        onClose={() =>
          setConfiguringVisual(null)
        }
        onUpdateConfig={
          handleUpdateConfiguredVisual
        }
      />

      {/* Add visual */}
      <AddVisualModal
        isOpen={isAddVisualOpen}
        dataset={dataset}
        onClose={() =>
          setIsAddVisualOpen(false)
        }
        onAddVisual={
          handleAddVisual
        }
      />

      {/* Create dashboard */}
      <CreateDashboardModal
        isOpen={
          isCreateModalOpen
        }
        datasets={datasets}
        currentDataset={dataset}
        onClose={() =>
          setIsCreateModalOpen(false)
        }
        onCreate={
          handleCreateDashboard
        }
      />

      {/* AI dashboard generation */}
      <AiGenerationModal
        isOpen={
          isAiBuilderModalOpen
        }
        dataset={dataset}
        onClose={() =>
          setIsAiBuilderModalOpen(
            false
          )
        }
        onComplete={
          handleCreateDashboard
        }
      />

      {/* Version history */}
      <VersionHistoryModal
        isOpen={
          isVersionHistoryOpen
        }
        versions={
          currentDashboard.versions ||
          []
        }
        onClose={() =>
          setIsVersionHistoryOpen(
            false
          )
        }
        onRestore={
          handleRestoreVersion
        }
      />

      {/* Ask AURA */}
      <AskAuraDrawer
        isOpen={
          isAskAuraOpen
        }
        onClose={() =>
          setIsAskAuraOpen(false)
        }
        dashboard={
          currentDashboard
        }
        rows={filteredRows}
        activeCrossFilter={
          activeCrossFilter
        }
      />
    </div>
  );
};
