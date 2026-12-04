import React, { useState } from 'react';
import { Sparkles, X, Send, ShieldCheck, Loader2 } from 'lucide-react';
import { DashboardDefinition, CrossFilterState } from './types';
import { RawRow } from '../../types';
import { formatSmartNumber } from '../../lib/dashboardVisualEngine';
import { computeCalendarTimeIntelligence, parseDateDeterministic } from '../../lib/calendarEngine';
import { parseNumericOrNull } from '../../lib/dashboard/semanticProfile';
import type { DashboardFact } from '../../lib/dashboard/dashboardFactEngine';
import { postJson } from '../../lib/apiClient';
import { useAuth } from '../../contexts/AuthContext';

interface AskAuraDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  dashboard: DashboardDefinition;
  rows: RawRow[];
  activeCrossFilter: CrossFilterState | null;
  facts?: DashboardFact[];
}

interface Message {
  id: string;
  sender: 'user' | 'aura';
  text: string;
  evidence?: string;
  formula?: string;
  sourceLabel?: 'AI Grounded' | 'Quick Query (Deterministic)';
  timestamp: string;
}

export const AskAuraDrawer: React.FC<AskAuraDrawerProps> = ({
  isOpen,
  onClose,
  dashboard,
  rows,
  activeCrossFilter,
  facts = [],
}) => {
  const { isAuthenticated, getIdToken, activeWorkspaceId } = useAuth();
  const [inputQuestion, setInputQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'aura',
      text: `Ready to inspect ${rows.length.toLocaleString()} active records in "${dashboard.name}"${
        activeCrossFilter
          ? ` (filtered to ${activeCrossFilter.dimensionCol} = "${activeCrossFilter.value}")`
          : ''
      }. Ask about totals, top contributors, margins, or calendar-period changes.`,
      sourceLabel: isAuthenticated ? 'AI Grounded' : 'Quick Query (Deterministic)',
      timestamp: 'Just now',
    },
  ]);

  if (!isOpen) return null;

  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
  const numericColumns = cols.filter((column) =>
    rows.slice(0, 100).some((row) => parseNumericOrNull(row[column]) !== null)
  );
  const revCandidate = cols.find((column) => /sales|revenue|amount/i.test(column));
  const revCol =
    (revCandidate && numericColumns.includes(revCandidate) ? revCandidate : undefined) ||
    dashboard.kpiMetrics.find((column) => numericColumns.includes(column)) ||
    numericColumns[0];
  const profitCol = numericColumns.find((column) => /profit/i.test(column));
  const catCol =
    cols.find(
      (column) => !numericColumns.includes(column) && /category|segment|region/i.test(column)
    ) || cols.find((column) => !numericColumns.includes(column));
  const sampleRows = rows.slice(0, 100);
  const dateCol =
    cols.find((column) => /date|time/i.test(column)) ||
    cols.find(
      (column) =>
        sampleRows.length > 0 &&
        sampleRows.filter((row) => parseDateDeterministic(row[column]) !== null).length >=
          Math.min(3, sampleRows.length)
    );

  const presets = [
    `Which ${catCol || 'dimension'} contributes the most?`,
    `What is total ${revCol || 'volume'} and period change?`,
    `What changed in the latest calendar period?`,
    `Summarize performance across active filters`,
  ];

  const computeDeterministicAnswer = (questionText: string) => {
    const qLower = questionText.toLowerCase();
    let answerText = '';
    let evidence = '';
    let formula = '';
    let topSegment = '';
    let topSegmentSharePct = 0;

    const totalRevenue = revCol
      ? rows.reduce((sum, row) => {
          const val = parseNumericOrNull(row[revCol]);
          return val !== null ? sum + val : sum;
        }, 0)
      : null;
    const totalProfit = profitCol
      ? rows.reduce((sum, row) => {
          const val = parseNumericOrNull(row[profitCol]);
          return val !== null ? sum + val : sum;
        }, 0)
      : null;

    const currencySym = dashboard.currencySymbol || '';
    const fmt = (v: number) => formatSmartNumber(v, Boolean(currencySym), false, 1, currencySym);

    if (qLower.includes('anomal') || qLower.includes('risk')) {
      answerText =
        'Anomaly detection is available in the Anomaly Alerts tab. This drawer answers KPI totals, rankings, margins, and calendar-period comparisons.';
      evidence = 'No anomaly model was executed for this query.';
    } else if (
      qLower.includes('growth') ||
      qLower.includes('trend') ||
      qLower.includes('change') ||
      qLower.includes('period') ||
      qLower.includes('compare')
    ) {
      if (dateCol && revCol) {
        const trend = computeCalendarTimeIntelligence(rows, revCol, dateCol, 'AUTO');
        if (trend.hasSufficientData) {
          answerText = `${trend.currentPeriodLabel}: ${fmt(trend.currentValue)}; ${trend.comparisonPeriodLabel}: ${fmt(trend.priorValue)}. Change: ${trend.direction === 'up' ? '+' : trend.direction === 'down' ? '-' : ''}${trend.percentageChange}%.`;
        } else {
          answerText = `No calendar-period comparison is available. ${trend.formulaLineage}`;
        }
        evidence = trend.formulaLineage;
        formula = `Calendar aggregation of ${revCol} by ${dateCol}`;
      } else if (revCol && totalRevenue !== null) {
        answerText = `Total ${revCol}: ${fmt(totalRevenue)}. Calendar comparison is unavailable because no valid date column was detected.`;
        evidence = `SUM(${revCol}) across ${rows.length.toLocaleString()} active records.`;
        formula = `SUM(${revCol})`;
      } else {
        answerText = 'No numeric measure and date column combination is available for a calendar comparison.';
      }
    } else if (
      qLower.includes('driv') ||
      qLower.includes('most') ||
      qLower.includes('which') ||
      qLower.includes('top') ||
      qLower.includes('contribut')
    ) {
      if (catCol && revCol) {
        const dimMap = new Map<string, number>();
        for (const r of rows) {
          const k = String(r[catCol] ?? '').trim() || 'Unspecified';
          const val = parseNumericOrNull(r[revCol]);
          if (val !== null) {
            dimMap.set(k, (dimMap.get(k) || 0) + val);
          }
        }
        const sorted = Array.from(dimMap.entries()).sort((a, b) => b[1] - a[1]);
        if (sorted.length > 0) {
          const [topKey, topVal] = sorted[0];
          const grandTotal = sorted.reduce((acc, [, v]) => acc + v, 0);
          topSegment = topKey;
          topSegmentSharePct = grandTotal !== 0 ? Math.round((topVal / grandTotal) * 1000) / 10 : 0;
          const pct = grandTotal > 0 ? ` (${topSegmentSharePct}% of total)` : '';
          answerText = `Top ${catCol} by ${revCol}: "${topKey}" at ${fmt(topVal)}${pct}.`;
          evidence = `Full-denominator ranking across ${sorted.length} ${catCol} groups (${rows.length.toLocaleString()} active records).`;
          formula = `SUM(${revCol}) GROUP BY ${catCol} ORDER BY 1 DESC`;
        }
      } else {
        answerText = 'A numeric measure and categorical dimension are required to rank segments.';
      }
    } else if (qLower.includes('margin') || qLower.includes('profit')) {
      if (profitCol && revCol && totalRevenue !== null && totalProfit !== null && totalRevenue !== 0) {
        const margin = (totalProfit / totalRevenue) * 100;
        answerText = `Aggregate ${profitCol} / ${revCol}: ${margin.toFixed(1)}% (ratio of filtered totals).`;
        evidence = `SUM(${profitCol}) = ${fmt(totalProfit)}; SUM(${revCol}) = ${fmt(totalRevenue)}.`;
        formula = `SUM(${profitCol}) / SUM(${revCol})`;
      } else {
        answerText = 'Profit margin cannot be calculated without both numeric profit and non-zero revenue columns.';
      }
    } else if (revCol && totalRevenue !== null) {
      answerText = `Total ${revCol}: ${fmt(totalRevenue)} across ${rows.length.toLocaleString()} active records.`;
      evidence = `SUM(${revCol}) over filtered slice.`;
      formula = `SUM(${revCol})`;
    } else {
      answerText = `Active slice contains ${rows.length.toLocaleString()} records across ${cols.length} columns.`;
      evidence = `COUNT(*) = ${rows.length}`;
      formula = 'COUNT(*)';
    }

    return {
      answerText,
      evidence,
      formula,
      totalRevenue,
      formattedTotal: totalRevenue !== null ? fmt(totalRevenue) : String(rows.length),
      topSegment,
      topSegmentSharePct,
    };
  };

  const handleSendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isLoading) return;

    const userMsg: Message = {
      id: `msg-${Date.now()}-u`,
      sender: 'user',
      text: trimmed,
      timestamp: new Date().toLocaleTimeString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputQuestion('');
    setIsLoading(true);

    const deterministic = computeDeterministicAnswer(trimmed);

    try {
      const token = isAuthenticated ? await getIdToken() : null;
      if (token) {
        const kpisPayload =
          facts.length > 0
            ? facts.map((f) => ({ name: f.label, value: f.formattedValue, formula: f.formula }))
            : revCol
            ? [{ name: revCol, value: deterministic.formattedTotal, formula: `SUM(${revCol})` }]
            : [];

        const aiResp = await postJson<{
          aiStatus?: 'available' | 'unavailable';
          answer?: string;
        }>(
          '/api/ask',
          {
            question: trimmed,
            datasetProfile: {
              filename: dashboard.datasetFilename,
              rowCount: rows.length,
            },
            kpis: kpisPayload,
            columns: cols.slice(0, 40).map((c) => ({
              name: c,
              type: numericColumns.includes(c) ? 'number' : 'string',
            })),
            currentFilter: activeCrossFilter
              ? { [activeCrossFilter.dimensionCol]: activeCrossFilter.value }
              : {},
            deterministicEvidence: {
              metricName: revCol || 'Record Count',
              calculatedValue: deterministic.totalRevenue ?? rows.length,
              formattedValue: deterministic.formattedTotal,
              topSegment: deterministic.topSegment,
              topSegmentSharePct: deterministic.topSegmentSharePct,
              filterContext: activeCrossFilter
                ? `${activeCrossFilter.dimensionCol} = "${activeCrossFilter.value}"`
                : 'All records',
              lineageFormula: deterministic.formula || 'Deterministic aggregation',
            },
          },
          {
            token,
            headers: activeWorkspaceId ? { 'X-Workspace-Id': activeWorkspaceId } : undefined,
          }
        );

        if (aiResp?.aiStatus === 'available' && aiResp.answer) {
          setMessages((prev) => [
            ...prev,
            {
              id: `msg-${Date.now()}-a`,
              sender: 'aura',
              text: aiResp.answer || deterministic.answerText,
              evidence: deterministic.evidence,
              formula: deterministic.formula,
              sourceLabel: 'AI Grounded',
              timestamp: new Date().toLocaleTimeString(),
            },
          ]);
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // Fall through cleanly to labeled deterministic Quick Query
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${Date.now()}-a`,
        sender: 'aura',
        text: deterministic.answerText,
        evidence: deterministic.evidence,
        formula: deterministic.formula,
        sourceLabel: 'Quick Query (Deterministic)',
        timestamp: new Date().toLocaleTimeString(),
      },
    ]);
    setIsLoading(false);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col animate-in slide-in-from-right-4">
      {/* Drawer Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
        <div className="flex items-center space-x-2.5">
          <div className="w-8 h-8 rounded-xl bg-violet-600 text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Ask AURA</h3>
            <span className="text-[11px] text-slate-500 flex items-center space-x-1">
              <ShieldCheck className="w-3 h-3 text-emerald-600" />
              <span>
                {isAuthenticated ? 'Grounded AI + Deterministic Evidence' : 'Quick Query (Deterministic)'}
              </span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Active Context Banner */}
      <div className="px-4 py-2 bg-slate-900 text-white text-[11px] flex items-center justify-between">
        <span className="tabular-nums">Active Records: {rows.length.toLocaleString()}</span>
        {activeCrossFilter ? (
          <span className="text-violet-300 truncate max-w-[210px]">
            Slice: {activeCrossFilter.dimensionCol} = &ldquo;{activeCrossFilter.value}&rdquo;
          </span>
        ) : (
          <span className="text-slate-400">All active rows</span>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3.5 bg-[#f7f7fa]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] p-3.5 rounded-2xl text-xs leading-relaxed ${
                m.sender === 'user'
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-800 shadow-[0_1px_3px_rgba(15,23,42,0.03)]'
              }`}
            >
              {m.sender === 'aura' && m.sourceLabel && (
                <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">
                  {m.sourceLabel}
                </div>
              )}
              <p>{m.text}</p>

              {m.evidence && (
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">Evidence:</span> {m.evidence}
                </div>
              )}

              {m.formula && (
                <div className="mt-1.5 text-[10px] font-mono text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200/70">
                  {m.formula}
                </div>
              )}
            </div>
            <span className="text-[10px] text-slate-400 mt-1 px-1">{m.timestamp}</span>
          </div>
        ))}

        {isLoading && (
          <div className="flex items-center space-x-2 text-xs text-slate-500 px-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600" />
            <span>Evaluating grounded evidence...</span>
          </div>
        )}
      </div>

      {/* Presets */}
      <div className="p-3 border-t border-slate-200 bg-white">
        <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold block mb-1.5">
          Suggested Questions
        </span>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p, i) => (
            <button
              type="button"
              key={i}
              disabled={isLoading}
              onClick={() => handleSendQuestion(p)}
              className="text-[11px] text-left px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 hover:border-violet-400 text-slate-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendQuestion(inputQuestion);
        }}
        className="p-3 border-t border-slate-200 bg-slate-50 flex items-center space-x-2"
      >
        <input
          type="text"
          placeholder="Ask about totals, drivers, or period changes..."
          value={inputQuestion}
          onChange={(e) => setInputQuestion(e.target.value)}
          disabled={isLoading}
          className="flex-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500"
        />
        <button
          type="submit"
          disabled={!inputQuestion.trim() || isLoading}
          className="p-2 rounded-xl bg-violet-600 text-white disabled:opacity-40 hover:bg-violet-700 transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
