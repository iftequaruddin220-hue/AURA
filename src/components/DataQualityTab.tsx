import React, { useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Activity,
  History,
  Trash2,
  Layers,
} from 'lucide-react';
import { DatasetState, DataQualityIssue, TransformationLogItem } from '../types';

interface DataQualityTabProps {
  dataset: DatasetState;
  onDeleteDuplicates?: (mode: 'exact' | 'primaryKey', keyColumn?: string) => void;
}

export const DataQualityTab: React.FC<DataQualityTabProps> = ({ dataset, onDeleteDuplicates }) => {
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'CRITICAL' | 'WARNING' | 'INFO'>('ALL');
  const [activeSubTab, setActiveSubTab] = useState<'issues' | 'transformations' | 'anomalies'>('issues');

  const { qualityReport, qualityIssues, transformationLog, anomalies } = dataset;

  const filteredIssues = qualityIssues.filter(
    (issue) => severityFilter === 'ALL' || issue.severity === severityFilter
  );

  return (
    <div className="space-y-6 pb-12">
      {/* Top Health Scorecard */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Quality Governance ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Data Quality &amp; Hygiene Audit
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Autonomous scan verifying schema conformance, key collisions, case variants, and statistical outliers.
            </p>
          </div>

          {/* Health Badge */}
          <div className="flex items-center space-x-3">
            <div
              className={`px-4 py-2 border font-mono-space text-xs font-bold uppercase tracking-wider flex items-center space-x-2 ${
                qualityReport.healthScore === 'EXCELLENT'
                  ? 'bg-[#248a3d]/10 border-[#248a3d] text-[#248a3d]'
                  : qualityReport.healthScore === 'ACCEPTABLE'
                  ? 'bg-amber-50 border-amber-600 text-amber-700'
                  : 'bg-rose-50 border-rose-600 text-rose-700'
              }`}
            >
              {qualityReport.healthScore === 'EXCELLENT' ? (
                <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600" />
              )}
              <span>STATUS: {qualityReport.healthScore}</span>
            </div>
          </div>
        </div>

        {/* Metric Cells List */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-6 mt-6">
          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">01 / Total Rows</span>
            <span className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1 block">
              {qualityReport.rowCount.toLocaleString()}
            </span>
            <span className="meta text-[#1a1a1a]/40">Source Rows</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">02 / Missing Rate</span>
            <span className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1 block">
              {qualityReport.overallNullPct}%
            </span>
            <span className="meta text-[#1a1a1a]/40">Across All Cells</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">03 / Duplicates</span>
            <span
              className={`font-mono-space text-2xl font-light mt-1 block ${
                qualityReport.duplicateRowCount > 0 ? 'text-amber-700 font-bold' : 'text-[#1a1a1a]'
              }`}
            >
              {qualityReport.duplicateRowCount}
            </span>
            <span className="meta text-[#1a1a1a]/40">Exact Row Matches</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">04 / Key Collisions</span>
            <span
              className={`font-mono-space text-2xl font-light mt-1 block ${
                qualityReport.duplicateIdsCount > 0 ? 'text-rose-700 font-bold' : 'text-[#1a1a1a]'
              }`}
            >
              {qualityReport.duplicateIdsCount}
            </span>
            <span className="meta text-[#1a1a1a]/40">Primary Key Dups</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">05 / Critical Items</span>
            <span className="font-mono-space text-2xl font-light text-rose-700 mt-1 block">
              {qualityReport.criticalIssues}
            </span>
            <span className="meta text-[#1a1a1a]/40">Blocking Risks</span>
          </div>

          <div className="border-t border-[#1a1a1a] pt-3">
            <span className="meta text-[#1a1a1a]/50 block">06 / Cleaned Items</span>
            <span className="font-mono-space text-2xl font-light text-[#248a3d] mt-1 block">
              {transformationLog.length}
            </span>
            <span className="meta text-[#1a1a1a]/40">Standardized</span>
          </div>
        </div>
      </div>

      {/* Sub-Tabs: Issues vs Transformation Log vs Anomalies */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between border-b border-[#e2e1de] bg-white px-4 py-2 gap-3">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setActiveSubTab('issues')}
            className={`px-3 py-1.5 font-mono-space text-xs uppercase tracking-wider transition-all border ${
              activeSubTab === 'issues'
                ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                : 'bg-white text-[#1a1a1a]/60 border-[#e2e1de] hover:border-[#1a1a1a]'
            }`}
          >
            Audit Findings ({qualityIssues.length})
          </button>
          <button
            onClick={() => setActiveSubTab('transformations')}
            className={`px-3 py-1.5 font-mono-space text-xs uppercase tracking-wider transition-all border ${
              activeSubTab === 'transformations'
                ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                : 'bg-white text-[#1a1a1a]/60 border-[#e2e1de] hover:border-[#1a1a1a]'
            }`}
          >
            Transformations ({transformationLog.length})
          </button>
          <button
            onClick={() => setActiveSubTab('anomalies')}
            className={`px-3 py-1.5 font-mono-space text-xs uppercase tracking-wider transition-all border ${
              activeSubTab === 'anomalies'
                ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                : 'bg-white text-[#1a1a1a]/60 border-[#e2e1de] hover:border-[#1a1a1a]'
            }`}
          >
            Outliers ({anomalies.length})
          </button>
        </div>

        {activeSubTab === 'issues' && (
          <div className="flex items-center space-x-1.5 meta">
            <span className="text-[#1a1a1a]/50">Severity:</span>
            {(['ALL', 'CRITICAL', 'WARNING', 'INFO'] as const).map((sev) => (
              <button
                key={sev}
                onClick={() => setSeverityFilter(sev)}
                className={`px-2 py-0.5 border text-[10px] font-mono-space transition-colors ${
                  severityFilter === sev
                    ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                    : 'bg-transparent text-[#1a1a1a]/60 border-[#e2e1de] hover:border-[#1a1a1a]'
                }`}
              >
                {sev}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* View 1: Audit Findings */}
      {activeSubTab === 'issues' && (
        <div className="space-y-3">
          {filteredIssues.length === 0 ? (
            <div className="bg-white border border-[#e2e1de] p-10 text-center text-xs font-mono-space text-[#1a1a1a]/60">
              <ShieldCheck className="w-8 h-8 text-[#248a3d] mx-auto mb-2" />
              No issues detected for severity filter &quot;{severityFilter}&quot;.
            </div>
          ) : (
            filteredIssues.map((issue) => (
              <div
                key={issue.id}
                className="bg-white border border-[#e2e1de] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center space-x-3">
                    <span
                      className={`text-[9px] px-2 py-0.5 border font-mono-space font-bold uppercase tracking-wider ${
                        issue.severity === 'CRITICAL'
                          ? 'bg-rose-50 text-rose-700 border-rose-400'
                          : issue.severity === 'WARNING'
                          ? 'bg-amber-50 text-amber-700 border-amber-400'
                          : 'bg-blue-50 text-blue-700 border-blue-400'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="font-mono-space font-bold text-[#1a1a1a] text-xs">
                      Target: {issue.column}
                    </span>
                    <span className="meta text-[#1a1a1a]/50">
                      ({issue.affectedRowsCount} rows affected)
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#1a1a1a]/80 leading-relaxed font-sans">{issue.description}</p>
                  <p className="text-xs text-[#1a1a1a]/60 italic font-mono-space">
                    Recommendation: {issue.recommendation}
                  </p>

                  {issue.sampleProblemValues && issue.sampleProblemValues.length > 0 && (
                    <div className="flex items-center space-x-1.5 text-[10px] text-[#1a1a1a]/60 mt-2">
                      <span className="meta text-[#1a1a1a]/40">Variants:</span>
                      {issue.sampleProblemValues.map((val, idx) => (
                        <span key={idx} className="bg-[#f8f7f4] px-2 py-0.5 border border-[#e2e1de] text-[#1a1a1a] font-mono-space">
                          {String(val)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="shrink-0 flex flex-col items-end space-y-2">
                  <span className="tag border-[#1a1a1a]/40 bg-[#f8f7f4] text-[#1a1a1a]">
                    {issue.type}
                  </span>
                  {issue.type === 'DUPLICATE_ROW' && onDeleteDuplicates && (
                    <button
                      onClick={() => onDeleteDuplicates('exact')}
                      className="btn-black !py-1 !px-2.5 text-[11px] flex items-center space-x-1 cursor-pointer"
                      title="Permanently remove all identical duplicate records"
                    >
                      <Trash2 className="w-3 h-3 text-rose-400" />
                      <span>Delete Duplicate Data</span>
                    </button>
                  )}
                  {issue.type === 'DUPLICATE_ID' && onDeleteDuplicates && (
                    <button
                      onClick={() => onDeleteDuplicates('primaryKey', issue.column)}
                      className="btn-outline !py-1 !px-2.5 text-[11px] flex items-center space-x-1 cursor-pointer"
                      title={`Deduplicate records by keeping unique ${issue.column}`}
                    >
                      <Layers className="w-3 h-3 text-[#1a1a1a]" />
                      <span>Deduplicate Key</span>
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* View 2: Transformation Audit Log */}
      {activeSubTab === 'transformations' && (
        <div className="bg-white border border-[#1a1a1a] overflow-hidden">
          <div className="p-4 bg-[#f1efe9] border-b border-[#1a1a1a] flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <History className="w-4 h-4 text-[#1a1a1a]" />
              <span className="meta text-[#1a1a1a] font-bold">
                Reproducible Transformation Log
              </span>
            </div>
            <span className="meta text-[#1a1a1a]/60 lowercase">
              Zero source mutation &bull; analytical layer only
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#f8f7f4] border-b border-[#e2e1de] text-[#1a1a1a] font-mono-space font-bold uppercase">
                <tr>
                  <th className="py-3 px-4">Time</th>
                  <th className="py-3 px-4">Target Column</th>
                  <th className="py-3 px-4">Transformation Applied</th>
                  <th className="py-3 px-4 text-center">Affected Rows</th>
                  <th className="py-3 px-4">Business Reason</th>
                  <th className="py-3 px-4 text-center">Risk</th>
                  <th className="py-3 px-4 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e2e1de]">
                {transformationLog.map((log) => (
                  <tr key={log.id} className="hover:bg-[#f8f7f4]">
                    <td className="py-3 px-4 text-[#1a1a1a]/50 font-mono-space text-[11px] whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="py-3 px-4 font-mono-space font-bold text-[#1a1a1a]">
                      {log.column}
                    </td>
                    <td className="py-3 px-4 text-[#1a1a1a]">
                      {log.transformation}
                    </td>
                    <td className="py-3 px-4 text-center font-mono-space text-[#1a1a1a]">
                      {log.rowsAffected}
                    </td>
                    <td className="py-3 px-4 text-[#1a1a1a]/70 max-w-sm">
                      {log.reason}
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 font-bold">
                        {log.risk}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#e6e4e0]">
                        Applied
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* View 3: Statistical Outliers & Anomalies */}
      {activeSubTab === 'anomalies' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#e2e1de] p-4 text-xs font-mono-space text-[#1a1a1a]/70 leading-relaxed">
            Outlier Engine applies Interquartile Range (IQR) and Z-Scores (|Z| &ge; 2.8) to detect values deviating significantly from standard business distributions.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {anomalies.length === 0 ? (
              <div className="col-span-2 bg-white border border-[#e2e1de] p-10 text-center text-xs font-mono-space text-[#1a1a1a]/60">
                <Activity className="w-8 h-8 text-[#248a3d] mx-auto mb-2" />
                No statistical anomalies exceeding 2.8x standard deviation found.
              </div>
            ) : (
              anomalies.map((anom) => (
                <div
                  key={anom.id}
                  className="bg-white border border-[#e2e1de] p-5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono-space font-bold text-xs text-[#1a1a1a]">
                      {anom.column} &bull; Row #{anom.rowIdx}
                    </span>
                    <span
                      className={`text-[9px] px-2 py-0.5 border font-mono-space uppercase font-bold ${
                        anom.severity === 'HIGH'
                          ? 'bg-rose-50 text-rose-700 border-rose-400'
                          : 'bg-amber-50 text-amber-700 border-amber-400'
                      }`}
                    >
                      {anom.severity} OUTLIER
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs border-t border-b border-[#e2e1de] py-2.5">
                    <div>
                      <span className="meta text-[#1a1a1a]/50 block">Observed</span>
                      <span className="font-mono-space font-bold text-[#1a1a1a]">{anom.value.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="meta text-[#1a1a1a]/50 block">Expected</span>
                      <span className="font-mono-space text-xs text-[#1a1a1a]/70">{anom.expectedRange}</span>
                    </div>
                    <div>
                      <span className="meta text-[#1a1a1a]/50 block">Z-Score</span>
                      <span className="font-mono-space font-bold text-amber-700">{anom.zScore} &sigma;</span>
                    </div>
                  </div>

                  <p className="text-xs text-[#1a1a1a]/70">{anom.reason}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
