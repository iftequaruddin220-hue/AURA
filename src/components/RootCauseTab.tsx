import React, { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { DatasetState } from '../types';
import { runRootCauseAnalysis } from '../lib/rootCauseEngine';
import { formatSmartNumber } from '../lib/dashboardVisualEngine';

interface RootCauseTabProps {
  dataset: DatasetState;
}

export const RootCauseTab: React.FC<RootCauseTabProps> = ({ dataset }) => {
  const { semanticMetrics = [], columnProfiles = [], cleanedRows = [] } = dataset;
  const categoryColumns = columnProfiles.filter((profile) => profile.inferredType === 'string' && profile.cardinality !== 'HIGH');
  const dateColumn = columnProfiles.find((profile) => profile.inferredType === 'date' || profile.name.toLowerCase().includes('date'))?.name;
  const [selectedMetricId, setSelectedMetricId] = useState(semanticMetrics[0]?.id || '');
  const [selectedDimension, setSelectedDimension] = useState(categoryColumns[0]?.name || '');
  const [showAllSegments, setShowAllSegments] = useState(false);

  const metric = semanticMetrics.find((candidate) => candidate.id === selectedMetricId) || semanticMetrics[0];
  const dimension = categoryColumns.some((candidate) => candidate.name === selectedDimension)
    ? selectedDimension
    : categoryColumns[0]?.name || '';
  const result = runRootCauseAnalysis(cleanedRows, metric, dimension, dateColumn);

  const shouldFoldRemainder = !showAllSegments && result.drivers.length > 10;
  const displayedDrivers = shouldFoldRemainder ? result.drivers.slice(0, 10) : result.drivers;
  const foldedDrivers = shouldFoldRemainder ? result.drivers.slice(10) : [];
  const otherSummary = foldedDrivers.length > 0
    ? {
        count: foldedDrivers.length,
        baselineSubValue: foldedDrivers.reduce((acc, d) => acc + d.baselineSubValue, 0),
        comparisonSubValue: foldedDrivers.reduce((acc, d) => acc + d.comparisonSubValue, 0),
        varianceSubValue: foldedDrivers.reduce((acc, d) => acc + d.varianceSubValue, 0),
        contributionPct: foldedDrivers.reduce((acc, d) => acc + d.contributionPct, 0),
      }
    : null;

  return (
    <div className="space-y-6 pb-12">
      <section className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Observed Calendar Period Variance ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Variance Drivers &bull; Deterministic Decomposition
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Compares adjacent calendar months when dates are available. Signed contributions describe the observed net change; they do not establish cause.
            </p>
          </div>
          <div className="flex items-center space-x-3">
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">Deterministic calculations</span>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">Source dataset</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-6 text-xs font-mono-space">
          <div>
            <label className="block text-[#1a1a1a]/60 mb-1.5 font-bold">Additive KPI / Measure:</label>
            <select
              value={metric?.id || ''}
              onChange={(event) => setSelectedMetricId(event.target.value)}
              disabled={!semanticMetrics.length}
              className="w-full border border-[#1a1a1a] p-2 bg-white font-bold text-[#1a1a1a] disabled:opacity-50"
            >
              {semanticMetrics.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>{candidate.name} ({candidate.format})</option>
              ))}
              {!semanticMetrics.length && <option value="">No mapped metrics</option>}
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1.5 font-bold">Decompose Across Dimension:</label>
            <select
              value={dimension}
              onChange={(event) => setSelectedDimension(event.target.value)}
              disabled={!categoryColumns.length}
              className="w-full border border-[#1a1a1a] p-2 bg-white font-bold text-[#1a1a1a] disabled:opacity-50"
            >
              {categoryColumns.map((column) => (
                <option key={column.name} value={column.name}>{column.name} ({column.uniqueCount} segments)</option>
              ))}
              {!categoryColumns.length && <option value="">No categorical dimensions</option>}
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1.5 font-bold">Calendar Comparison:</label>
            <div className="p-2 border border-[#e2e1de] bg-[#f8f7f4] text-[#1a1a1a] truncate" aria-live="polite">
              {result.status === 'READY' ? `${result.baselinePeriod} → ${result.comparisonPeriod}` : 'Unavailable'}
            </div>
          </div>
        </div>
      </section>

      {result.status === 'READY' && metric ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="bg-white border border-[#e2e1de] p-5">
              <span className="meta text-[#1a1a1a]/50 block">Baseline Period Total</span>
              <span className="font-mono-space text-2xl font-bold text-[#1a1a1a] mt-1 block">
                {formatSmartNumber(result.baselineValue, metric.format === 'currency')}
              </span>
              <span className="meta text-[#1a1a1a]/40">{result.baselinePeriod}</span>
            </div>
            <div className="bg-white border border-[#e2e1de] p-5">
              <span className="meta text-[#1a1a1a]/50 block">Comparison Period Total</span>
              <span className="font-mono-space text-2xl font-bold text-[#1a1a1a] mt-1 block">
                {formatSmartNumber(result.comparisonValue, metric.format === 'currency')}
              </span>
              <span className="meta text-[#1a1a1a]/40">{result.comparisonPeriod}</span>
            </div>
            <div className="bg-white border border-[#e2e1de] p-5">
              <span className="meta text-[#1a1a1a]/50 block">Net Observed Change</span>
              <div className="flex items-baseline space-x-2 mt-1">
                <span className={`font-mono-space text-2xl font-bold ${result.varianceValue >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                  {result.varianceValue >= 0 ? '+' : ''}{formatSmartNumber(result.varianceValue, metric.format === 'currency')}
                </span>
                <span
                  className={`text-xs font-mono-space font-bold ${
                    result.variancePct === null
                      ? 'text-[#1a1a1a]/55'
                      : result.variancePct >= 0
                        ? 'text-[#248a3d]'
                        : 'text-rose-700'
                  }`}
                >
                  ({result.variancePct === null ? 'N/A (0 baseline)' : `${result.variancePct >= 0 ? '+' : ''}${result.variancePct.toFixed(1)}%`})
                </span>
              </div>
              <span className="meta text-[#1a1a1a]/40">Arithmetic net delta</span>
            </div>
            <div className="bg-white border border-[#e2e1de] p-5">
              <span className="meta text-[#1a1a1a]/50 block">Largest Segment Change</span>
              <span className="font-mono-space text-xl font-bold text-[#1a1a1a] mt-1 block truncate">
                {result.primaryDriverSegment}
              </span>
              <span className={`meta font-bold ${result.primaryDriverContributionPct >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                Signed contribution: {result.primaryDriverContributionPct >= 0 ? '+' : ''}{result.primaryDriverContributionPct.toFixed(1)}%
              </span>
            </div>
          </div>

          <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-6 sm:p-8 space-y-3">
            <div className="flex items-center space-x-2 text-xs font-mono-space font-bold text-[#1a1a1a] uppercase tracking-wider">
              <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
              <span>Observed Change &bull; Descriptive Signed Contribution</span>
            </div>
            <p className="text-sm font-sans text-[#1a1a1a] leading-relaxed max-w-4xl">{result.narrativeExplanation}</p>
            {result.populationAccounting && (
              <p className="text-[11px] font-mono-space text-[#1a1a1a]/60">
                Population: {result.populationAccounting.validRows.toLocaleString()} valid rows across both periods ({result.populationAccounting.excludedRows.toLocaleString()} missing/invalid rows excluded consistently from headline and segment totals).
              </p>
            )}
          </div>

          <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
            <div className="pb-3 border-b border-[#e2e1de] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
                  Segment Changes for [{dimension}] ({result.drivers.length} segment{result.drivers.length === 1 ? '' : 's'})
                </h3>
                <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-0.5">
                  Ranked by absolute segment change. Signed contributions sum to the net change; positive and negative segments can offset.
                </p>
              </div>
              {result.drivers.length > 10 && (
                <button
                  type="button"
                  onClick={() => setShowAllSegments((prev) => !prev)}
                  className="btn-outline text-xs py-1 px-2.5"
                >
                  {showAllSegments ? 'Group Top 10 + Other' : `Show All ${result.drivers.length} Segments`}
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono-space border-collapse">
                <thead>
                  <tr className="border-b border-[#1a1a1a] bg-[#f8f7f4] text-[#1a1a1a]">
                    <th className="p-3 font-bold uppercase tracking-wider">Segment</th>
                    <th className="p-3 font-bold uppercase tracking-wider">Baseline</th>
                    <th className="p-3 font-bold uppercase tracking-wider">Comparison</th>
                    <th className="p-3 font-bold uppercase tracking-wider">Change</th>
                    <th className="p-3 font-bold uppercase tracking-wider">Signed Contribution</th>
                    <th className="p-3 font-bold uppercase tracking-wider">Direction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2e1de]">
                  {displayedDrivers.map((driver, index) => (
                    <tr key={driver.segment} className="hover:bg-[#fcfbf9] transition-colors">
                      <td className="p-3 font-bold text-[#1a1a1a]">#{index + 1} {driver.segment}</td>
                      <td className="p-3 text-[#1a1a1a]/70">{formatSmartNumber(driver.baselineSubValue, metric.format === 'currency')}</td>
                      <td className="p-3 font-bold text-[#1a1a1a]">{formatSmartNumber(driver.comparisonSubValue, metric.format === 'currency')}</td>
                      <td className={`p-3 font-bold ${driver.varianceSubValue >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                        {driver.varianceSubValue >= 0 ? '+' : ''}{formatSmartNumber(driver.varianceSubValue, metric.format === 'currency')}
                      </td>
                      <td className="p-3 font-bold">{driver.contributionPct >= 0 ? '+' : ''}{driver.contributionPct.toFixed(1)}%</td>
                      <td className="p-3">
                        <span className={`tag text-[10px] ${driver.impact === 'POSITIVE' ? 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]' : driver.impact === 'NEGATIVE' ? 'bg-rose-100 text-rose-800 border-rose-300' : 'bg-slate-100 text-slate-700 border-slate-300'}`}>
                          {driver.impact === 'POSITIVE' ? 'Positive change' : driver.impact === 'NEGATIVE' ? 'Negative change' : 'No material change'}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {otherSummary && (
                    <tr className="bg-[#f8f7f4] font-bold">
                      <td className="p-3 text-[#1a1a1a]">Other ({otherSummary.count} remaining segment{otherSummary.count === 1 ? '' : 's'})</td>
                      <td className="p-3 text-[#1a1a1a]/70">{formatSmartNumber(otherSummary.baselineSubValue, metric.format === 'currency')}</td>
                      <td className="p-3 text-[#1a1a1a]">{formatSmartNumber(otherSummary.comparisonSubValue, metric.format === 'currency')}</td>
                      <td className={`p-3 ${otherSummary.varianceSubValue >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                        {otherSummary.varianceSubValue >= 0 ? '+' : ''}{formatSmartNumber(otherSummary.varianceSubValue, metric.format === 'currency')}
                      </td>
                      <td className="p-3">{otherSummary.contributionPct >= 0 ? '+' : ''}{otherSummary.contributionPct.toFixed(1)}%</td>
                      <td className="p-3">
                        <span className="tag text-[10px] bg-white text-[#1a1a1a]/70 border-[#e2e1de]">Aggregated remainder</span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="bg-white border border-amber-300 p-6 flex gap-3 items-start" role="status">
          <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
          <div>
            <h3 className="font-bold text-[#1a1a1a]">Calendar comparison unavailable</h3>
            <p className="text-sm text-[#1a1a1a]/70 mt-1">{result.reason}</p>
          </div>
        </div>
      )}
    </div>
  );
};
