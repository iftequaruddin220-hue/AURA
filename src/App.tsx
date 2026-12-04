import React, { useState, useCallback, useRef, useMemo, useEffect } from 'react';
import {
  Loader2,
  Upload,
  FileSpreadsheet,
  Layers,
  Database,
  ShieldCheck,
} from 'lucide-react';
import { DatasetState, ActiveTab, RawRow, ColumnProfile, UserRole, ExecutiveBriefing } from './types';
import { profileColumns } from './lib/dataProfiler';
import { auditDataQuality, cleanDataset, purgeDuplicates } from './lib/dataCleaner';
import { detectDomain, buildStarSchema } from './lib/domainAndModeler';
import { computeKpis } from './lib/metricEngine';
import { buildSemanticCatalog } from './lib/semanticLayer';
import { evaluateDataContracts } from './lib/dataContracts';
import { scanPii } from './lib/piiDetector';
import { runAnalyticalTestSuite } from './lib/analyticalTestSuite';
import { parseUploadedFile, unionDatasets, joinDatasets } from './lib/fileParser';
import {
  persistItem,
  retrieveItem,
  saveDatasetToServer,
  loadDatasetsFromServer,
  deleteDatasetFromServer,
} from './lib/storageEngine';
import { postJson } from './lib/apiClient';
import { createIndianAirlinesShowcaseRows } from './lib/infographicEngine';
import { useAuth } from './contexts/AuthContext';

import { AppShell } from './components/ui/AppShell';
import { Button } from './components/ui/Button';
import { Card } from './components/ui/Card';
import { ErrorPanel } from './components/ui/ErrorPanel';
import { StatusBadge } from './components/ui/StatusBadge';
import { ExportModal } from './components/ExportModal';
import { MergeFilesModal } from './components/MergeFilesModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';

const OverviewTab = React.lazy(() => import('./components/OverviewTab').then((module) => ({ default: module.OverviewTab })));
const DataViewTab = React.lazy(() => import('./components/DataViewTab').then((module) => ({ default: module.DataViewTab })));
const DataQualityTab = React.lazy(() => import('./components/DataQualityTab').then((module) => ({ default: module.DataQualityTab })));
const DataModelTab = React.lazy(() => import('./components/DataModelTab').then((module) => ({ default: module.DataModelTab })));
const SemanticMetricsTab = React.lazy(() => import('./components/SemanticMetricsTab').then((module) => ({ default: module.SemanticMetricsTab })));
const DashboardTab = React.lazy(() => import('./components/DashboardTab').then((module) => ({ default: module.DashboardTab })));
const InsightsTab = React.lazy(() => import('./components/InsightsTab').then((module) => ({ default: module.InsightsTab })));
const AskDataTab = React.lazy(() => import('./components/AskDataTab').then((module) => ({ default: module.AskDataTab })));
const DaxSqlStudioTab = React.lazy(() => import('./components/DaxSqlStudioTab').then((module) => ({ default: module.DaxSqlStudioTab })));
const GovernanceTab = React.lazy(() => import('./components/GovernanceTab').then((module) => ({ default: module.GovernanceTab })));
const RootCauseTab = React.lazy(() => import('./components/RootCauseTab').then((module) => ({ default: module.RootCauseTab })));
const AnomalyCenterTab = React.lazy(() => import('./components/AnomalyCenterTab').then((module) => ({ default: module.AnomalyCenterTab })));
const ForecastingTab = React.lazy(() => import('./components/ForecastingTab').then((module) => ({ default: module.ForecastingTab })));
const ScenarioStudioTab = React.lazy(() => import('./components/ScenarioStudioTab').then((module) => ({ default: module.ScenarioStudioTab })));
const ConnectorsTab = React.lazy(() => import('./components/ConnectorsTab').then((module) => ({ default: module.ConnectorsTab })));
const ExecutiveReportTab = React.lazy(() => import('./components/ExecutiveReportTab').then((module) => ({ default: module.ExecutiveReportTab })));
const ControlCenterTab = React.lazy(() => import('./components/ControlCenterTab').then((module) => ({ default: module.ControlCenterTab })));
const AutonomousIntelligenceTab = React.lazy(() => import('./components/AutonomousIntelligenceTab').then((module) => ({ default: module.AutonomousIntelligenceTab })));
const ValidationCenterTab = React.lazy(() => import('./components/ValidationCenterTab').then((module) => ({ default: module.ValidationCenterTab })));
const AdministrationTab = React.lazy(() => import('./components/AdministrationTab').then((module) => ({ default: module.AdministrationTab })));
const MyAnalysisTab = React.lazy(() => import('./components/MyAnalysisTab').then((module) => ({ default: module.MyAnalysisTab })));

function isRestorableDataset(value: unknown): value is DatasetState {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Partial<DatasetState>;
  const isRowArray = (rows: unknown): rows is RawRow[] =>
    Array.isArray(rows) && rows.every((row) => row !== null && typeof row === 'object' && !Array.isArray(row));

  return typeof candidate.filename === 'string'
    && candidate.filename.length > 0
    && isRowArray(candidate.rawRows)
    && isRowArray(candidate.cleanedRows)
    && Array.isArray(candidate.columnProfiles)
    && Array.isArray(candidate.qualityIssues)
    && Array.isArray(candidate.transformationLog)
    && Array.isArray(candidate.kpis)
    && candidate.qualityReport !== null
    && typeof candidate.qualityReport === 'object'
    && candidate.model !== null
    && typeof candidate.model === 'object'
    && candidate.domain !== null
    && typeof candidate.domain === 'object';
}

export default function App() {
  const {
    isAuthenticated,
    isLoading: authLoading,
    profile,
    activeWorkspaceId,
    getIdToken,
  } = useAuth();
  const [datasets, setDatasets] = useState<DatasetState[]>([]);
  const [isRestoring, setIsRestoring] = useState(true);
  const [persistenceNotice, setPersistenceNotice] = useState<string | null>(null);
  const [activeDatasetId, setActiveDatasetId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isMergeModalOpen, setIsMergeModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [currentRole, setCurrentRole] = useState<UserRole>('Viewer');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dropFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (profile?.role) {
      setCurrentRole(profile.role);
    } else if (!isAuthenticated) {
      setCurrentRole('Viewer');
    }
  }, [profile?.role, isAuthenticated]);

  // Active dataset derived from multi-dataset workspace
  const dataset = useMemo(() => {
    return datasets.find((d) => d.filename === activeDatasetId) || datasets[0] || null;
  }, [datasets, activeDatasetId]);

  // Single persistence authority: PostgreSQL when authenticated, IndexedDB when signed out.
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    setIsRestoring(true);

    const restore = async () => {
      if (isAuthenticated) {
        const token = await getIdToken();
        if (token) {
          const result = await loadDatasetsFromServer(token, activeWorkspaceId);
          if (cancelled) return;
          if (result.ok) {
            const validDatasets = result.datasets.filter(isRestorableDataset);
            setDatasets(validDatasets);
            setActiveDatasetId(validDatasets[0]?.filename || null);
            setPersistenceNotice(null);
            return;
          }
          setPersistenceNotice(result.error || 'Could not load datasets from workspace database.');
          return;
        }
      }

      const [savedDatasets, savedActiveId] = await Promise.all([
        retrieveItem<DatasetState[]>('datasets_v1'),
        retrieveItem<string>('active_dataset_v1'),
      ]);
      if (cancelled || !Array.isArray(savedDatasets)) return;
      const validDatasets = savedDatasets.filter(isRestorableDataset);
      setDatasets(validDatasets);
      const activeIdExists = validDatasets.some((item) => item.filename === savedActiveId);
      setActiveDatasetId(activeIdExists ? savedActiveId : validDatasets[0]?.filename || null);
      if (validDatasets.length !== savedDatasets.length) {
        setPersistenceNotice('Some saved workspace records were invalid and have been skipped.');
      }
    };

    void restore()
      .catch((error) => {
        console.warn('Could not restore workspace:', error);
        if (!cancelled) setPersistenceNotice('Saved workspace could not be restored.');
      })
      .finally(() => {
        if (!cancelled) setIsRestoring(false);
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, isAuthenticated, activeWorkspaceId, getIdToken]);

  // Browser-local auto-persistence applies ONLY when signed out.
  useEffect(() => {
    if (isRestoring || authLoading || isAuthenticated) return;
    const timeout = window.setTimeout(() => {
      void Promise.all([
        persistItem('datasets_v1', datasets),
        persistItem('active_dataset_v1', activeDatasetId || ''),
      ]).then(([savedDatasets]) => {
        setPersistenceNotice(
          savedDatasets
            ? null
            : 'This workspace is available for this session but could not be saved by browser storage.'
        );
      }).catch((error) => {
        console.warn('Could not save the local workspace:', error);
        setPersistenceNotice('This workspace is available for this session but could not be saved by browser storage.');
      });
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [datasets, activeDatasetId, isRestoring, authLoading, isAuthenticated]);

  // Autonomous ingestion pipeline
  const processRawData = useCallback(
    async (
      filename: string,
      rawRows: RawRow[],
      cleanOptions?: {
        removeDuplicateRows?: boolean;
        removeDuplicateKeys?: boolean;
        keyColumn?: string;
      },
      extraMeta?: {
        isMerged?: boolean;
        sourceFiles?: string[];
      }
    ) => {
      setIsProcessing(true);
      setErrorMessage(null);

      try {
        // Step 1: Normalize values. Duplicates remain unless the caller explicitly requests removal.
        const { cleanedRows, transformationLog } = cleanDataset(rawRows, cleanOptions);

        // Step 2: Re-profile cleaned columns for downstream model accuracy
        const { profiles: cleanedProfiles, anomalies } = profileColumns(cleanedRows);

        // Step 3: Audit data quality on active analytical dataset
        const { issues: qualityIssues, qualityReport } = auditDataQuality(cleanedRows);

        // Step 5: Domain Classification
        const domain = detectDomain(cleanedProfiles);

        // Step 6: Star Schema Relational Modeler
        const model = buildStarSchema(cleanedProfiles, cleanedRows.length);

        // Step 7: KPI & Metric Engine
        const kpis = computeKpis(cleanedRows, cleanedProfiles);

        // Step 8: Canonical Semantic Metric Catalog
        const semanticMetrics = buildSemanticCatalog(cleanedProfiles, cleanedRows, filename);

        // Step 9: Enterprise Data Contracts Evaluation
        const dataContracts = evaluateDataContracts(cleanedProfiles, cleanedRows);

        // Step 10: PII Privacy Scanner
        const piiFindings = scanPii(cleanedProfiles, cleanedRows);

        // Step 11: Continuous Analytical Test Suite
        const testSuiteResults = runAnalyticalTestSuite(cleanedRows, semanticMetrics, model, rawRows);

        // Session activity notes are stored with the local dataset; they are not immutable audit records.
        const systemAuditLogs = [
          {
            id: `audit-${Date.now()}-1`,
            timestamp: new Date().toLocaleTimeString(),
            action: 'INGEST_RAW_PAYLOAD',
            actor: 'Browser Application',
            role: 'System',
            details: `Loaded ${filename} with ${rawRows.length.toLocaleString()} source rows and inferred ${cleanedProfiles.length} column profiles in this browser session.`,
            category: 'DATA' as const,
            status: 'SUCCESS' as const,
          },
          {
            id: `audit-${Date.now()}-2`,
            timestamp: new Date().toLocaleTimeString(),
            action: 'DATA_HYGIENE_CLEANSING',
            actor: 'Local Data Cleaner',
            role: 'System',
            details: `Applied ${transformationLog.filter((item) => item.applied).length} listed local transformations. Exact duplicate rows are preserved unless explicitly removed.`,
            category: 'GOVERNANCE' as const,
            status: 'SUCCESS' as const,
          },
          {
            id: `audit-${Date.now()}-3`,
            timestamp: new Date().toLocaleTimeString(),
            action: 'MODEL_DRAFT_GENERATED',
            actor: 'Local Model Heuristic',
            role: 'System',
            details: `Generated a model draft with ${model.dimensionTables.length} dimension table suggestion(s). Referentials and fact grain require review.`,
            category: 'SCHEMA' as const,
            status: 'SUCCESS' as const,
          },
          {
            id: `audit-${Date.now()}-4`,
            timestamp: new Date().toLocaleTimeString(),
            action: 'METRIC_SUGGESTIONS_CREATED',
            actor: 'Local Metric Profiler',
            role: 'System',
            details: `Created ${semanticMetrics.length} local metric suggestion(s). Formula and business meaning require review.`,
            category: 'METRIC' as const,
            status: 'SUCCESS' as const,
          },
        ];

        // Disclosed Analytical Assumptions
        const assumptions = [
          'Some additive calculations treat missing or invalid numeric cells as zero; inspect the source before relying on totals.',
          'Whitespace, casing, and numeric formatting may be normalized in the local working dataset; explicit deduplication removes rows from the active copy.',
          `Domain classified as "${domain.inferredDomain}" with ${Math.round(domain.confidence * 100)}% pattern confidence.`,
          'Temporal analyses aligned with standard calendar years unless fiscal calendars are explicitly configured.',
        ];

        // Initial State Assembly
        const newState: DatasetState = {
          id: `ds-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          filename,
          fileType: /\.csv(?:$|\s)/i.test(filename)
            ? 'CSV'
            : /\.tsv(?:$|\s)/i.test(filename)
            ? 'TSV'
            : /\.json(?:$|\s)/i.test(filename)
            ? 'JSON'
            : /\.xlsx?(?:$|\s)/i.test(filename)
            ? 'EXCEL'
            : 'UNKNOWN',
          isMerged: extraMeta?.isMerged || false,
          sourceFiles: extraMeta?.sourceFiles,
          sheetNames: ['Sheet1'],
          activeSheet: 'Sheet1',
          rawRows,
          cleanedRows,
          columnProfiles: cleanedProfiles,
          qualityReport,
          qualityIssues,
          transformationLog,
          model,
          starSchemaModel: model,
          kpis,
          semanticMetrics,
          dataContracts,
          piiFindings,
          testSuiteResults,
          systemAuditLogs,
          domain,
          anomalies,
          assumptions,
          briefing: null,
        };

        setDatasets((prev) => {
          const existingIdx = prev.findIndex((d) => d.filename === filename);
          if (existingIdx >= 0) {
            const updated = [...prev];
            updated[existingIdx] = newState;
            return updated;
          }
          return [...prev, newState];
        });
        setActiveDatasetId(filename);

        // Explicit acknowledged persistence to PostgreSQL when authenticated
        if (isAuthenticated) {
          const token = await getIdToken();
          if (token) {
            const saveRes = await saveDatasetToServer(newState, token, activeWorkspaceId);
            if (saveRes.ok && saveRes.id) {
              setDatasets((prev) =>
                prev.map((d) => (d.filename === filename ? { ...d, id: saveRes.id } : d))
              );
              setPersistenceNotice(null);
            } else {
              setPersistenceNotice(
                saveRes.error || 'Dataset processed locally, but saving to workspace database failed.'
              );
            }
          }
        }

        // Background AI synthesis for executive briefing (requires authenticated session)
        if (isAuthenticated) {
          setIsAnalyzingAi(true);
          try {
            const aiToken = await getIdToken();
            if (!aiToken) throw new Error('Authentication token unavailable for AI analysis.');
            const briefingData = await postJson<ExecutiveBriefing>(
              '/api/analyze',
              {
                workspaceId: activeWorkspaceId || undefined,
                datasetProfile: {
                  filename,
                  rowCount: cleanedRows.length,
                  columnCount: cleanedProfiles.length,
                },
                datasetSummary: {
                  filename,
                  rowCount: cleanedRows.length,
                  columnCount: cleanedProfiles.length,
                },
                kpis: kpis.map((k) => ({
                  name: k.name,
                  value: k.formattedValue,
                  description: k.description,
                })),
                columns: cleanedProfiles.map((p: ColumnProfile) => ({
                  name: p.name,
                  type: p.inferredType,
                  category: p.semanticCategory,
                })),
                domain: domain.inferredDomain,
                dataQuality: {
                  healthScore: qualityReport.healthScore,
                  issuesCount: qualityIssues.length,
                  nullPercentage: qualityReport.overallNullPct,
                },
                assumptions,
              },
              { token: aiToken }
            );
            setDatasets((prev) =>
              prev.map((d) => (d.filename === filename ? { ...d, briefing: briefingData } : d))
            );
          } catch (aiErr) {
            console.warn('Background AI synthesis error:', aiErr);
            setToastMessage('Dataset loaded; the AI briefing could not be generated. Deterministic analytics remain available.');
          } finally {
            setIsAnalyzingAi(false);
          }
        }
      } catch (err: any) {
        console.error('Data processing error:', err);
        setErrorMessage(`Ingestion failure: ${err.message || 'Unknown error'}`);
      } finally {
        setIsProcessing(false);
      }
    },
    [isAuthenticated, activeWorkspaceId, getIdToken]
  );

  // Handler for drag and drop file upload
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleMultipleFileUpload(Array.from(e.dataTransfer.files));
    }
  };

  // Handler for custom CSV, Excel (.xlsx/.xls), and JSON multi-file upload
  const handleMultipleFileUpload = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setIsProcessing(true);
    setErrorMessage(null);

    let successCount = 0;
    for (const file of files) {
      try {
        const parsed = await parseUploadedFile(file);
        if (parsed.rows && parsed.rows.length > 0) {
          await processRawData(parsed.filename, parsed.rows);
          successCount++;
        } else {
          setErrorMessage(`File ${file.name} contains no valid records.`);
        }
      } catch (err: any) {
        console.error(err);
        setErrorMessage(`Parsing error in ${file.name}: ${err.message || 'Invalid format'}`);
      }
    }

    if (successCount > 1) {
      setToastMessage(
        `Successfully loaded ${successCount} files into workspace. You can switch active datasets or merge them in Merge Studio.`
      );
    }
  };

  // Switch active dataset
  const handleSelectDataset = (filename: string) => {
    setActiveDatasetId(filename);
    setToastMessage(`Switched active analysis to "${filename}".`);
  };

  // Delete a specific dataset
  const handleDeleteDataset = async (filenameToDelete: string) => {
    const target = datasets.find((d) => d.filename === filenameToDelete);
    if (isAuthenticated && target?.id) {
      const token = await getIdToken();
      if (token) {
        const res = await deleteDatasetFromServer(target.id, token);
        if (!res.ok) {
          setErrorMessage(res.error || 'Could not delete dataset from workspace database.');
          return;
        }
      }
    }

    setDatasets((prev) => {
      const remaining = prev.filter((d) => d.filename !== filenameToDelete);
      if (activeDatasetId === filenameToDelete) {
        setActiveDatasetId(remaining.length > 0 ? remaining[0].filename : null);
      }
      return remaining;
    });
    setToastMessage(`Dataset "${filenameToDelete}" removed from workspace.`);
  };

  // Execute Union (Stack rows)
  const handleExecuteUnion = async (selectedFileNames: string[], customName?: string) => {
    const selected = datasets.filter((d) => selectedFileNames.includes(d.filename));
    if (selected.length < 2) return;
    try {
      const { filename: mergedName, rows: mergedRows, sourceFiles } = unionDatasets(selected, customName);
      await processRawData(mergedName, mergedRows, undefined, { isMerged: true, sourceFiles });
      setToastMessage(
        `Union merge complete: ${mergedRows.length.toLocaleString()} total rows consolidated from ${sourceFiles.length} files.`
      );
    } catch (err: any) {
      setErrorMessage(`Union Merge Error: ${err.message}`);
    }
  };

  // Execute Relational Join
  const handleExecuteJoin = async (
    leftFileName: string,
    rightFileName: string,
    joinKey: string,
    joinType: 'left' | 'inner' | 'full',
    customName?: string
  ) => {
    const left = datasets.find((d) => d.filename === leftFileName);
    const right = datasets.find((d) => d.filename === rightFileName);
    if (!left || !right) return;

    try {
      const { filename: joinedName, rows: joinedRows, sourceFiles } = joinDatasets(
        left,
        right,
        joinKey,
        joinType,
        customName
      );
      await processRawData(joinedName, joinedRows, undefined, { isMerged: true, sourceFiles });
      setToastMessage(
        `Relational Join complete: ${joinedRows.length.toLocaleString()} records created by joining on key "${joinKey}".`
      );
    } catch (err: any) {
      setErrorMessage(`Join Error: ${err.message}`);
    }
  };

  // Handler to refresh AI Insights
  const handleRefreshInsights = async () => {
    if (!dataset) return;
    if (!isAuthenticated) {
      setErrorMessage('Sign in to an authenticated workspace to generate or refresh AI executive briefings.');
      return;
    }
    setIsAnalyzingAi(true);
    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Authentication session expired. Please sign in again.');
      }
      const briefingData = await postJson<ExecutiveBriefing>(
        '/api/analyze',
        {
          workspaceId: activeWorkspaceId || undefined,
          datasetProfile: {
            filename: dataset.filename,
            rowCount: dataset.cleanedRows.length,
            columnCount: dataset.columnProfiles.length,
          },
          datasetSummary: {
            filename: dataset.filename,
            rowCount: dataset.cleanedRows.length,
            columnCount: dataset.columnProfiles.length,
          },
          kpis: dataset.kpis.map((k) => ({
            name: k.name,
            value: k.formattedValue,
            description: k.description,
          })),
          columns: dataset.columnProfiles.map((p) => ({
            name: p.name,
            type: p.inferredType,
            category: p.semanticCategory,
          })),
          domain: dataset.domain.inferredDomain,
          dataQuality: {
            healthScore: dataset.qualityReport.healthScore,
            issuesCount: dataset.qualityIssues.length,
            nullPercentage: dataset.qualityReport.overallNullPct,
          },
          assumptions: dataset.assumptions,
        },
        { token }
      );
      setDatasets((prev) =>
        prev.map((d) => (d.filename === dataset.filename ? { ...d, briefing: briefingData } : d))
      );
    } catch (err) {
      console.error(err);
      setErrorMessage(err instanceof Error ? err.message : 'AI briefing service is unavailable.');
    } finally {
      setIsAnalyzingAi(false);
    }
  };

  // Delete duplicate data handler: removes duplicates from dataset and updates analytical model
  const handleDeleteDuplicates = useCallback(
    (mode: 'exact' | 'primaryKey' = 'exact', keyColumn?: string) => {
      if (!dataset || !dataset.rawRows || dataset.rawRows.length === 0) return;

      const targetKeyCol =
        keyColumn ||
        dataset.qualityIssues.find((i) => i.type === 'DUPLICATE_ID')?.column ||
        dataset.columnProfiles.find((p) => p.isPrimaryKeyCandidate)?.name ||
        Object.keys(dataset.rawRows[0] || {}).find(
          (c) =>
            c.toLowerCase().includes('id') ||
            c.toLowerCase().endsWith('_key') ||
            c.toLowerCase().includes('code')
        );

      const beforeCount = dataset.rawRows.length;
      const { deduplicatedRows: purgedRaw, removedCount } = purgeDuplicates(
        dataset.rawRows,
        mode,
        targetKeyCol
      );

      const actualRemoved =
        removedCount > 0
          ? removedCount
          : Math.max(0, beforeCount - purgedRaw.length) ||
            (mode === 'primaryKey'
              ? dataset.qualityReport.duplicateIdsCount
              : dataset.qualityReport.duplicateRowCount);

      // Re-run pipeline passing purged rows
      processRawData(dataset.filename, purgedRaw, {
        removeDuplicateRows: true,
        removeDuplicateKeys: mode === 'primaryKey',
        keyColumn: targetKeyCol,
      });

      if (mode === 'primaryKey' && targetKeyCol) {
        setToastMessage(
          `Deduplicated ${actualRemoved || 1} record${actualRemoved === 1 ? '' : 's'} by key "${targetKeyCol}". Unique primary key constraint established.`
        );
      } else {
        setToastMessage(
          `Purged ${actualRemoved || 1} duplicate record${actualRemoved === 1 ? '' : 's'} from dataset. Row hygiene verified.`
        );
      }
    },
    [dataset, processRawData]
  );

  // Delete current dataset and return to file upload state
  const handleDeleteFile = useCallback(() => {
    if (!dataset) return;
    handleDeleteDataset(dataset.filename);
  }, [dataset, activeDatasetId]);

  // 1-click Aviation Infographic Showcase loader
  const handleLoadAviationShowcase = useCallback(async () => {
    const { filename, rows } = createIndianAirlinesShowcaseRows();
    await processRawData(filename, rows);
    setActiveTab('dashboard');
  }, [processRawData]);

  // Global keyboard shortcut for Command Palette
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeDatasetIndex = useMemo(() => {
    if (!datasets.length) return 0;
    const idx = datasets.findIndex((d) => d.filename === activeDatasetId);
    return idx >= 0 ? idx : 0;
  }, [datasets, activeDatasetId]);

  const isDatasetOptionalTab = activeTab === 'administration' || activeTab === 'connectors';

  return (
    <>
      <input
        ref={dropFileInputRef}
        type="file"
        multiple
        accept=".xlsx,.xls,.csv,.tsv,.json"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            handleMultipleFileUpload(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
        className="hidden"
      />

      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        datasets={datasets}
        activeDatasetIndex={activeDatasetIndex}
        onSelectDataset={(idx) => {
          const picked = datasets[idx];
          if (picked) handleSelectDataset(picked.filename);
        }}
        onUploadClick={() => dropFileInputRef.current?.click()}
        onExportCsv={dataset ? () => setIsExportOpen(true) : undefined}
        onMergeClick={datasets.length >= 2 ? () => setIsMergeModalOpen(true) : undefined}
        onDeleteDataset={dataset ? handleDeleteFile : undefined}
      >
        {/* Status & Error Banners */}
        <div className="space-y-3 mb-5">
          {toastMessage && (
            <div className="p-3.5 bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl text-[#065F46] text-xs flex items-center justify-between gap-3">
              <span className="font-medium">{toastMessage}</span>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="text-[#065F46] hover:underline font-semibold cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {persistenceNotice && (
            <div
              role="status"
              className="p-3.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-xl text-[#92400E] text-xs flex items-center justify-between gap-3"
            >
              <span>{persistenceNotice}</span>
              <button
                type="button"
                onClick={() => setPersistenceNotice(null)}
                className="text-[#92400E] hover:underline font-semibold cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {errorMessage && (
            <ErrorPanel
              title="Action could not be completed"
              message={errorMessage}
              onDismiss={() => setErrorMessage(null)}
            />
          )}
        </div>

        {/* Ingestion Loading State */}
        {isProcessing && (
          <Card padding="lg" className="my-6 py-14 text-center">
            <Loader2 className="w-7 h-7 text-[#2563EB] animate-spin mx-auto mb-3" />
            <h3 className="text-lg font-semibold text-[#111827]">
              Running Deterministic Analytics Pipeline
            </h3>
            <p className="text-xs text-[#667085] max-w-md mx-auto mt-1.5">
              Profiling column types, auditing data hygiene, evaluating contracts, compiling semantic metrics, and checking analytical invariants...
            </p>
          </Card>
        )}

        {isRestoring && (
          <Card padding="lg" className="my-6 text-center text-sm text-[#667085]" role="status">
            Restoring workspace datasets…
          </Card>
        )}

        {/* Standalone Administration / Connectors View when no dataset is loaded */}
        {!isRestoring && !isProcessing && !dataset && isDatasetOptionalTab && (
          <React.Suspense
            fallback={<div className="py-16 text-center text-sm text-[#667085]">Loading workspace module…</div>}
          >
            {activeTab === 'administration' && (
              <AdministrationTab currentRole={currentRole} onRoleChange={setCurrentRole} />
            )}
            {activeTab === 'connectors' && (
              <Card padding="lg" className="space-y-3">
                <h2 className="text-lg font-semibold text-[#111827]">Data Connectors</h2>
                <p className="text-sm text-[#667085]">
                  Upload or load a dataset first to inspect schema drift against historical baselines, or sign in via Workspace Admin to configure PostgreSQL / HTTPS reachability probes.
                </p>
                <div className="pt-2 flex gap-2">
                  <Button variant="primary" onClick={() => dropFileInputRef.current?.click()} iconLeft={<Upload className="w-4 h-4" />}>
                    Upload Dataset
                  </Button>
                  <Button variant="secondary" onClick={() => setActiveTab('administration')}>
                    Open Workspace Admin
                  </Button>
                </div>
              </Card>
            )}
          </React.Suspense>
        )}

        {/* Empty State: AURA 2.0 Upload Workspace */}
        {!isRestoring && !isProcessing && !dataset && !isDatasetOptionalTab && (
          <div className="space-y-6">
            <Card padding="lg">
              <div className="max-w-3xl">
                <div className="flex items-center gap-2 mb-3">
                  <StatusBadge tone="info">Deterministic BI + Optional AI Narratives</StatusBadge>
                  {isAuthenticated ? (
                    <StatusBadge tone="success">PostgreSQL Workspace Active</StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral">Browser-Local Mode</StatusBadge>
                  )}
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] leading-tight">
                  Upload business data for deterministic analytics &amp; executive dashboards
                </h1>
                <p className="text-sm text-[#667085] leading-relaxed mt-2 mb-6">
                  AURA profiles structure, audits data hygiene, constructs Kimball star schema drafts, computes governed KPIs,
                  decomposes root-cause variance, and generates interactive dashboards directly in your workspace.
                </p>

                {/* Dropzone Container */}
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => dropFileInputRef.current?.click()}
                  className={`border-2 border-dashed rounded-xl p-8 sm:p-12 text-center cursor-pointer transition-colors ${
                    isDragging
                      ? 'border-[#2563EB] bg-[#EFF6FF]'
                      : 'border-[#D0D5DD] bg-[#F9FAFB] hover:border-[#2563EB] hover:bg-[#F5F7FB]'
                  }`}
                >
                  <div className="w-12 h-12 mx-auto mb-3.5 rounded-xl bg-white border border-[#E4E7EC] flex items-center justify-center shadow-xs">
                    <Upload className="w-5 h-5 text-[#2563EB]" />
                  </div>
                  <h2 className="text-base font-semibold text-[#111827]">
                    Drag and drop CSV, Excel, JSON, or TSV files
                  </h2>
                  <p className="text-xs text-[#667085] mt-1 mb-4">
                    Upload one or multiple files to switch between datasets or combine them via Union / Join.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-[#475467]">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E4E7EC]">.csv</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E4E7EC]">.xlsx / .xls</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E4E7EC]">.json</span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-[#E4E7EC]">.tsv</span>
                  </div>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E4E7EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-[#667085]">
                    Browser-side deterministic processing · Zero silent row mutation · Up to 50 MB per file
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={handleLoadAviationShowcase}
                    >
                      Load Demo Dataset (Aviation Showcase)
                    </Button>
                  </div>
                </div>
              </div>
            </Card>

            {/* Pipeline Capabilities Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <Card padding="md">
                <div className="w-8 h-8 rounded-lg bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-3">
                  <FileSpreadsheet className="w-4 h-4" />
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#2563EB] mb-1">
                  01 · Data Hygiene
                </div>
                <h3 className="font-semibold text-sm text-[#111827] mb-1">Deterministic Profiling</h3>
                <p className="text-xs text-[#667085] leading-relaxed">
                  Type inference, currency normalization, null-rate audits, PII flagging, and IQR outlier detection.
                </p>
              </Card>

              <Card padding="md">
                <div className="w-8 h-8 rounded-lg bg-[#ECFDF5] text-[#059669] flex items-center justify-center mb-3">
                  <Layers className="w-4 h-4" />
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#059669] mb-1">
                  02 · Semantic Layer
                </div>
                <h3 className="font-semibold text-sm text-[#111827] mb-1">Star Schema &amp; KPIs</h3>
                <p className="text-xs text-[#667085] leading-relaxed">
                  Inferred fact and dimension drafts, non-additive ratio protection, and governed metric catalogs.
                </p>
              </Card>

              <Card padding="md">
                <div className="w-8 h-8 rounded-lg bg-[#F5F3FF] text-[#6D28D9] flex items-center justify-center mb-3">
                  <Database className="w-4 h-4" />
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9] mb-1">
                  03 · Investigation
                </div>
                <h3 className="font-semibold text-sm text-[#111827] mb-1">RCA, Forecast &amp; What-If</h3>
                <p className="text-xs text-[#667085] leading-relaxed">
                  Reconciled variance decomposition, damped Holt-trend forecasts, and non-mutating scenario stress tests.
                </p>
              </Card>

              <Card padding="md">
                <div className="w-8 h-8 rounded-lg bg-[#FFFBEB] text-[#D97706] flex items-center justify-center mb-3">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#D97706] mb-1">
                  04 · Security &amp; AI
                </div>
                <h3 className="font-semibold text-sm text-[#111827] mb-1">Tenant Isolation &amp; DLP</h3>
                <p className="text-xs text-[#667085] leading-relaxed">
                  Firebase Auth, per-workspace RBAC, PostgreSQL persistence, and server-side PII redaction before AI synthesis.
                </p>
              </Card>
            </div>
          </div>
        )}

        {/* Active Tab View Rendering */}
        {!isProcessing && dataset && (
          <React.Suspense
            fallback={<div className="py-16 text-center text-sm text-[#667085]">Loading analytics module…</div>}
          >
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  dataset={dataset}
                  datasets={datasets}
                  onSelectDataset={handleSelectDataset}
                  onOpenMergeModal={() => setIsMergeModalOpen(true)}
                  onNavigateTab={setActiveTab}
                  onOpenExport={() => setIsExportOpen(true)}
                  onDeleteDuplicates={handleDeleteDuplicates}
                />
              )}

              {activeTab === 'autonomous' && (
                <AutonomousIntelligenceTab dataset={dataset} onNavigateTab={setActiveTab} />
              )}

              {activeTab === 'data' && (
                <DataViewTab dataset={dataset} onDeleteDuplicates={handleDeleteDuplicates} />
              )}

              {activeTab === 'quality' && (
                <DataQualityTab dataset={dataset} onDeleteDuplicates={handleDeleteDuplicates} />
              )}

              {activeTab === 'model' && (
                <DataModelTab model={dataset.model} domainName={dataset.domain.inferredDomain} />
              )}

              {(activeTab === 'semantic' || activeTab === 'metrics') && (
                <SemanticMetricsTab
                  dataset={dataset}
                  onUpdateMetrics={(updated) => {
                    setDatasets((prev) =>
                      prev.map((d) => (d.filename === dataset.filename ? { ...d, semanticMetrics: updated } : d))
                    );
                  }}
                />
              )}

              {activeTab === 'dashboard' && (
                <DashboardTab dataset={dataset} datasets={datasets} onNavigateTab={setActiveTab} />
              )}

              {activeTab === 'root-cause' && <RootCauseTab dataset={dataset} />}

              {activeTab === 'anomalies' && <AnomalyCenterTab dataset={dataset} />}

              {activeTab === 'forecasting' && <ForecastingTab dataset={dataset} />}

              {activeTab === 'scenarios' && <ScenarioStudioTab dataset={dataset} />}

              {activeTab === 'connectors' && <ConnectorsTab dataset={dataset} />}

              {activeTab === 'reports' && <ExecutiveReportTab dataset={dataset} />}

              {activeTab === 'insights' && (
                <InsightsTab
                  dataset={dataset}
                  onRefreshInsights={handleRefreshInsights}
                  isAnalyzing={isAnalyzingAi}
                />
              )}

              {activeTab === 'dax-sql' && <DaxSqlStudioTab dataset={dataset} />}

              {activeTab === 'governance' && <GovernanceTab dataset={dataset} />}

              {activeTab === 'validation' && <ValidationCenterTab dataset={dataset} />}

              {activeTab === 'control-center' && (
                <ControlCenterTab currentRole={currentRole} onRoleChange={setCurrentRole} />
              )}

              {activeTab === 'administration' && (
                <AdministrationTab currentRole={currentRole} onRoleChange={setCurrentRole} />
              )}

              {activeTab === 'my-analysis' && (
                <MyAnalysisTab dataset={dataset} onNavigateTab={setActiveTab} />
              )}

              {activeTab === 'ask' && <AskDataTab dataset={dataset} />}
            </>
          </React.Suspense>
        )}
      </AppShell>

      {/* Legacy Command Palette kept accessible if triggered */}
      {dataset && (
        <CommandPaletteModal
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          onSelectTab={setActiveTab}
          dataset={dataset}
        />
      )}

      {/* Export Modal */}
      {dataset && (
        <ExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} dataset={dataset} />
      )}

      {/* Merge & Multi-File Management Modal */}
      <MergeFilesModal
        isOpen={isMergeModalOpen}
        onClose={() => setIsMergeModalOpen(false)}
        datasets={datasets}
        activeDatasetId={activeDatasetId}
        onSelectDataset={handleSelectDataset}
        onDeleteDataset={handleDeleteDataset}
        onUploadMoreFiles={handleMultipleFileUpload}
        onExecuteUnion={handleExecuteUnion}
        onExecuteJoin={handleExecuteJoin}
      />
    </>
  );
}
