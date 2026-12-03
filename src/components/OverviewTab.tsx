import React from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle, ShieldCheck, Trash2, Layers, GitMerge, ChevronRight, Sparkles } from 'lucide-react';
import { DatasetState, ActiveTab } from '../types';
import { TrendAnalysisWidget } from './TrendAnalysisWidget';

interface OverviewTabProps {
  dataset: DatasetState;
  datasets?: DatasetState[];
  onSelectDataset?: (filename: string) => void;
  onOpenMergeModal?: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenExport: () => void;
  onDeleteDuplicates?: (mode?: 'exact' | 'primaryKey', keyColumn?: string) => void;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  dataset,
  datasets = [],
  onSelectDataset,
  onOpenMergeModal,
  onNavigateTab,
  onOpenExport,
  onDeleteDuplicates,
}) => {
  const {
    filename,
    cleanedRows,
    rawRows,
    qualityReport,
    domain,
    kpis,
    assumptions,
    transformationLog,
  } = dataset;

  const topMetric = kpis[0];
  const issuesCount = dataset.qualityIssues.length;
  const duplicateCount = qualityReport.duplicateRowCount;
  const duplicatesPurgedCount = transformationLog
    .filter((item) => item.applied && (item.id === 'tf-dedup-rows' || item.id === 'tf-dedup-keys'))
    .reduce((total, item) => total + item.rowsAffected, 0);

  return (
    <div className="bg-[#f8f7f4] border border-[#e2e1de] shadow-sm rounded-none">
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_1px_380px]">
        {/* Main Content Area */}
        <div className="p-6 sm:p-10 lg:p-14">
          <div className="meta text-[#248a3d] font-bold mb-5 tracking-widest flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-[#248a3d]" />
            <span>[ Local Data Analysis ]</span>
          </div>

          <h1 className="font-serif-cormorant text-4xl sm:text-5xl lg:text-6xl text-[#1a1a1a] leading-[1.02] tracking-tight mb-7 font-normal">
            Dataset loaded.
            <br />
            Review the analysis.
          </h1>

          <p className="text-base sm:text-lg text-[#1a1a1a]/75 leading-relaxed max-w-2xl mb-8">
            AURA has analyzed{' '}
            <strong className="text-[#1a1a1a] font-semibold px-1.5 py-0.5 bg-[#1a1a1a]/5 border-b border-[#1a1a1a] inline-block tracking-tight font-mono-space text-[0.95em]">
              {filename}
            </strong>
            : inferred a local schema, calculated available metrics, and prepared interactive dataset views. Review inferred mappings and results before using them for decisions.
          </p>

          {/* Multi-Dataset Workspace Quick Toggle & Merge Strip */}
          {datasets.length > 1 && (
            <div className="mb-8 p-4 border-2 border-[#1a1a1a] bg-[#fcfbf9] flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-[#1a1a1a] text-white flex items-center justify-center shrink-0">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <div className="meta text-[#248a3d] font-bold">[ Multi-Dataset Workspace ]</div>
                  <div className="text-xs font-mono-space text-[#1a1a1a] mt-0.5">
                    <strong>{datasets.length} files loaded</strong> &bull; Active:{' '}
                    <span className="font-bold underline">{filename}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center space-x-2 shrink-0">
                <button
                  onClick={onOpenMergeModal}
                  className="btn-black !py-1.5 !px-3 text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <GitMerge className="w-3.5 h-3.5" />
                  <span>Manage / Merge Files</span>
                </button>
              </div>
            </div>
          )}

          {/* Duplicate Data Governance Status & Direct Deletion Action */}
          <div className="mb-10 p-4 border border-[#1a1a1a] bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start sm:items-center space-x-3">
              {duplicateCount > 0 ? (
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
              ) : (
                <CheckCircle2 className="w-5 h-5 text-[#248a3d] shrink-0 mt-0.5 sm:mt-0" />
              )}
              <div>
                <div className="flex items-center space-x-2">
                  <span className="meta font-bold text-[#1a1a1a] uppercase tracking-wider">
                    {duplicateCount > 0 ? '[ Duplicate Rows Detected ]' : '[ Exact Duplicate Scan ]'}
                  </span>
                  {duplicatesPurgedCount > 0 && (
                    <span className="text-[10px] px-2 py-0.2 bg-[#248a3d]/10 text-[#248a3d] font-mono-space font-bold border border-[#248a3d]/30">
                      {duplicatesPurgedCount} duplicates removed by explicit request
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#1a1a1a]/75 font-mono-space mt-1 leading-relaxed">
                  {duplicateCount > 0 ? (
                    <>
                      <strong className="text-[#1a1a1a] font-bold">{duplicateCount}</strong> exact duplicate row(s) were detected in the active dataset.
                      {duplicatesPurgedCount > 0 ? ` ${duplicatesPurgedCount} rows were explicitly removed in the current cleaning run.` : ' They are retained in calculations until you choose to remove them.'}
                    </>
                  ) : (
                    'No exact duplicate rows were found by the local scan of this active dataset.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2 shrink-0">
              {duplicateCount > 0 && (
                <button
                  onClick={() => onDeleteDuplicates?.('exact')}
                  className="btn-black !py-1.5 !px-3 text-xs flex items-center space-x-1.5 cursor-pointer"
                  title="Remove exact duplicate rows from the active dataset after review"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                  <span>Delete Duplicate Rows ({duplicateCount})</span>
                </button>
              )}
              {qualityReport.duplicateIdsCount > 0 && (
                <button
                  onClick={() => onDeleteDuplicates?.('primaryKey')}
                  className="btn-outline !py-1.5 !px-3 text-xs flex items-center space-x-1.5 border-amber-500 text-[#1a1a1a] cursor-pointer"
                  title="Deduplicate primary key collisions"
                >
                  <Layers className="w-3.5 h-3.5 text-amber-600" />
                  <span>Deduplicate Keys ({qualityReport.duplicateIdsCount})</span>
                </button>
              )}
            </div>
          </div>

          {/* Metric Cells List */}
          <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-8 mb-14">
            <div className="border-t border-[#1a1a1a] pt-4">
              <div className="meta text-[#1a1a1a]/60">01 / Working Rows</div>
              <div className="font-mono-space text-3xl sm:text-4xl font-light text-[#1a1a1a] mt-2 mb-1">
                {cleanedRows.length.toLocaleString()}
              </div>
              <div className="meta text-[#1a1a1a]/50 flex items-center justify-between">
                <span>{rawRows.length.toLocaleString()} source rows</span>
                {duplicatesPurgedCount > 0 && <span className="text-[#248a3d] font-bold">-{duplicatesPurgedCount} duplicates</span>}
              </div>
            </div>

            <div className="border-t border-[#1a1a1a] pt-4">
              <div className="meta text-[#1a1a1a]/60">02 / Domain</div>
              <div className="font-serif-cormorant text-2xl sm:text-3xl italic font-semibold text-[#1a1a1a] mt-2 mb-1 truncate" title={domain.inferredDomain}>
                {domain.inferredDomain}
              </div>
              <div className="meta text-[#1a1a1a]/50">
                Heuristic fit {Math.round(domain.confidence * 100)}%
              </div>
            </div>

            <div className="border-t border-[#1a1a1a] pt-4">
              <div className="meta text-[#1a1a1a]/60">03 / Discovery</div>
              <div className="font-mono-space text-3xl sm:text-4xl font-light text-[#1a1a1a] mt-2 mb-1 truncate">
                {topMetric ? topMetric.formattedValue : `${dataset.columnProfiles.length} Cols`}
              </div>
              <div className="meta text-[#1a1a1a]/50 truncate">
                {topMetric ? topMetric.name : 'Dimension Columns'}
              </div>
            </div>

            <div className="border-t border-[#1a1a1a] pt-4">
              <div className="meta text-[#1a1a1a]/60">04 / KPIs</div>
              <div className="font-mono-space text-3xl sm:text-4xl font-light text-[#1a1a1a] mt-2 mb-1">
                {String(kpis.length).padStart(2, '0')}
              </div>
              <div className="meta text-[#1a1a1a]/50">
                Primary Measures
              </div>
            </div>
          </div>

          {/* Automated Period Trend Analysis Widget */}
          <TrendAnalysisWidget dataset={dataset} />

          {/* Bottom Controls / Quality Status */}
          <div className="border-t border-[#e2e1de] pt-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <div className="meta text-[#1a1a1a]/70 flex items-center space-x-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-[#248a3d]" />
                <span>
                  Quality Audit: {qualityReport.healthScore} &bull; {transformationLog.length} Transformations Applied
                </span>
              </div>
              <div className="text-xs text-[#1a1a1a]/50 font-mono-space">
                {issuesCount === 0
                  ? 'Zero blocking anomalies detected'
                  : `${issuesCount} non-blocking issues safely isolated`}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => onNavigateTab('autonomous')}
                className="btn-black flex items-center space-x-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#248a3d]" />
                <span>Autonomous Analysis</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={() => onNavigateTab('ask')}
                className="btn-outline flex items-center space-x-1.5 border-[#1a1a1a]"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#1a1a1a]" />
                <span>Ask AURA</span>
              </button>

              <button
                onClick={() => onNavigateTab('dashboard')}
                className="btn-outline"
              >
                <span>View Dashboard</span>
              </button>

              <button
                onClick={() => onNavigateTab('reports')}
                className="btn-outline"
              >
                <span>Executive Brief</span>
              </button>
            </div>
          </div>
        </div>

        {/* Vertical Divider */}
        <div className="hidden lg:block bg-[#e2e1de]" />

        {/* Right Sidebar: Assumptions & Actions */}
        <div className="bg-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between border-t lg:border-t-0 border-[#e2e1de]">
          <div>
            <div className="meta text-[#1a1a1a] font-bold mb-7 border-b border-[#e2e1de] pb-3">
              Assumptions Register
            </div>

            <div className="flex flex-col space-y-7">
              <div>
                <div className="meta text-[#1a1a1a]/80 mb-1.5 font-bold">
                  01 / Null Handling
                </div>
                <p className="text-xs sm:text-[13px] text-[#1a1a1a]/70 leading-relaxed">
                  Numeric values treated as 0 for additive aggregation; rates and ratios use safe division guards (NULLIF / DIVIDE).
                </p>
              </div>

              <div>
                <div className="meta text-[#1a1a1a]/80 mb-1.5 font-bold">
                  02 / Cleaning Policy
                </div>
                <p className="text-xs sm:text-[13px] text-[#1a1a1a]/70 leading-relaxed">
                  Whitespace trimmed and casing unified into persistent analytical layer; source raw data preserved intact.
                </p>
              </div>

              <div>
                <div className="meta text-[#1a1a1a]/80 mb-1.5 font-bold">
                  03 / Temporal Alignment
                </div>
                <p className="text-xs sm:text-[13px] text-[#1a1a1a]/70 leading-relaxed">
                  Temporal analyses aligned with standard calendar years unless fiscal calendars are explicitly configured.
                </p>
              </div>

              {assumptions[3] && (
                <div>
                  <div className="meta text-[#1a1a1a]/80 mb-1.5 font-bold">
                    04 / Domain Ingestion
                  </div>
                  <p className="text-xs sm:text-[13px] text-[#1a1a1a]/70 leading-relaxed">
                    {assumptions[3]}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="mt-12 pt-8 border-t border-[#e2e1de]">
            <div className="meta text-[#1a1a1a] font-bold mb-4">
              Quick Actions
            </div>

            <div className="flex flex-col divide-y divide-[#e2e1de]">
              <button
                onClick={() => onNavigateTab('dashboard')}
                className="flex items-center justify-between py-3.5 text-xs text-[#1a1a1a] font-mono-space uppercase tracking-wide hover:translate-x-1.5 transition-transform text-left"
              >
                <span>Explore Dashboard</span>
                <span>&rarr;</span>
              </button>

              <button
                onClick={() => onNavigateTab('ask')}
                className="flex items-center justify-between py-3.5 text-xs text-[#1a1a1a] font-mono-space uppercase tracking-wide hover:translate-x-1.5 transition-transform text-left"
              >
                <span>Ask Data (Natural Language)</span>
                <span>&rarr;</span>
              </button>

              <button
                onClick={() => onNavigateTab('model')}
                className="flex items-center justify-between py-3.5 text-xs text-[#1a1a1a] font-mono-space uppercase tracking-wide hover:translate-x-1.5 transition-transform text-left"
              >
                <span>Star Schema Model</span>
                <span>&rarr;</span>
              </button>

              <button
                onClick={() => onNavigateTab('dax-sql')}
                className="flex items-center justify-between py-3.5 text-xs text-[#1a1a1a] font-mono-space uppercase tracking-wide hover:translate-x-1.5 transition-transform text-left"
              >
                <span>DAX &amp; SQL Studio</span>
                <span>&rarr;</span>
              </button>

              <button
                onClick={onOpenExport}
                className="flex items-center justify-between py-3.5 text-xs text-[#1a1a1a] font-mono-space uppercase tracking-wide hover:translate-x-1.5 transition-transform text-left"
              >
                <span>Export Reports &amp; Data</span>
                <span>&rarr;</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
