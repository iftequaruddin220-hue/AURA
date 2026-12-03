import React, { useState } from 'react';
import { Sparkles, X, Send, CornerDownLeft, ShieldCheck, CheckCircle2, ChevronRight } from 'lucide-react';
import { DashboardDefinition, CrossFilterState } from './types';
import { RawRow } from '../../types';
import { formatSmartNumber } from '../../lib/dashboardVisualEngine';
import { computeCalendarTimeIntelligence, parseDateDeterministic } from '../../lib/calendarEngine';

interface AskAuraDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  dashboard: DashboardDefinition;
  rows: RawRow[];
  activeCrossFilter: CrossFilterState | null;
}

interface Message {
  id: string;
  sender: 'user' | 'aura';
  text: string;
  evidence?: string;
  formula?: string;
  timestamp: string;
}

export const AskAuraDrawer: React.FC<AskAuraDrawerProps> = ({
  isOpen,
  onClose,
  dashboard,
  rows,
  activeCrossFilter,
}) => {
  const [inputQuestion, setInputQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'aura',
      text: `Hello, I'm AURA. This local query preview uses ${rows.length.toLocaleString()} active records from "${dashboard.name}"${
        activeCrossFilter ? ` (currently filtered to ${activeCrossFilter.dimensionCol} = "${activeCrossFilter.value}")` : ''
      }. Ask for a total, category ranking, or calendar-period change. Unsupported analyses are identified instead of estimated.`,
      timestamp: 'Just now',
    },
  ]);

  if (!isOpen) return null;

  const cols = rows.length > 0 ? Object.keys(rows[0]) : [];
  const numericColumns = cols.filter((column) => rows.slice(0, 100).some((row) => {
    const value = row[column];
    return value !== null && value !== undefined && String(value).trim() !== '' && Number.isFinite(Number(value));
  }));
  const revCandidate = cols.find((column) => /sales|revenue|amount/i.test(column));
  const revCol = (revCandidate && numericColumns.includes(revCandidate) ? revCandidate : undefined)
    || dashboard.kpiMetrics.find((column) => numericColumns.includes(column))
    || numericColumns[0];
  const profitCol = numericColumns.find((column) => /profit/i.test(column));
  const catCol = cols.find((column) => !numericColumns.includes(column)
    && /category|segment|region/i.test(column))
    || cols.find((column) => !numericColumns.includes(column));
  const sampleRows = rows.slice(0, 100);
  const dateCol = cols.find((column) => /date|time/i.test(column))
    || cols.find((column) => sampleRows.length > 0
      && sampleRows.filter((row) => parseDateDeterministic(row[column]) !== null).length >= Math.min(3, sampleRows.length));

  const presets = [
    `Which ${catCol || 'dimension'} is driving the most volume?`,
    `What is the total ${revCol || 'measure'} and growth rate?`,
    `What changed by calendar period?`,
    `Compare performance across the dataset`,
  ];

  const handleSendQuestion = (questionText: string) => {
    if (!questionText.trim()) return;

    const userMsg: Message = {
      id: `msg-${Date.now()}-u`,
      sender: 'user',
      text: questionText,
      timestamp: new Date().toLocaleTimeString(),
    };

    // Compute deterministic grounded answer
    const qLower = questionText.toLowerCase();
    let answerText = '';
    let evidence = '';
    let formula = '';

    const totalRevenue = revCol ? rows.reduce((sum, row) => {
      const value = Number(row[revCol]);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0) : null;
    const totalProfit = profitCol ? rows.reduce((sum, row) => {
      const value = Number(row[profitCol]);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0) : null;

    if (qLower.includes('anomal') || qLower.includes('risk')) {
      answerText = 'This drawer does not run an anomaly or risk check. Review the Data Quality and Anomaly tabs for the available local findings.';
      evidence = 'No anomaly or structural-risk calculation was run for this question.';
    } else if (qLower.includes('growth') || qLower.includes('trend') || qLower.includes('change') || qLower.includes('compare')) {
      if (dateCol && revCol) {
        const trend = computeCalendarTimeIntelligence(rows, revCol, dateCol, 'AUTO');
        if (trend.hasSufficientData) {
          answerText = `${trend.currentPeriodLabel}: ${formatSmartNumber(trend.currentValue)}; ${trend.comparisonPeriodLabel}: ${formatSmartNumber(trend.priorValue)}. Change: ${trend.direction === 'up' ? '+' : trend.direction === 'down' ? '-' : ''}${trend.percentageChange}%.`;
        } else {
          answerText = `No calendar-period change was calculated. ${trend.formulaLineage}`;
        }
        evidence = trend.formulaLineage;
        formula = `Calendar aggregation of ${revCol} by ${dateCol}`;
      } else if (revCol && totalRevenue !== null) {
        answerText = `Total ${revCol}: ${formatSmartNumber(totalRevenue)}. A growth rate is unavailable because no usable date column was found.`;
        evidence = `SUM(${revCol}) across ${rows.length.toLocaleString()} active filtered records.`;
        formula = `SUM(${revCol})`;
      } else {
        answerText = 'No numeric measure and date column combination is available for a calendar comparison.';
      }
    } else if (qLower.includes('driv') || qLower.includes('most') || qLower.includes('which') || qLower.includes('top')) {
      if (catCol && revCol) {
        const dimMap = new Map<string, number>();
        for (const r of rows) {
          const k = String(r[catCol] || 'Other').trim();
          const value = Number(r[revCol]);
          dimMap.set(k, (dimMap.get(k) || 0) + (Number.isFinite(value) ? value : 0));
        }
        const sorted = Array.from(dimMap.entries()).sort((a, b) => b[1] - a[1]);
        if (sorted.length > 0) {
          const [topKey, topVal] = sorted[0];
          const pct = totalRevenue !== null && totalRevenue > 0 ? ` (${((topVal / totalRevenue) * 100).toFixed(1)}% of total)` : '';
          answerText = `Highest ${revCol} total: "${topKey}" at ${formatSmartNumber(topVal)}${pct}.`;
          evidence = `Aggregation of ${sorted.length} distinct ${catCol} values across ${rows.length.toLocaleString()} active records.`;
          formula = `SUM(${revCol}) GROUP BY ${catCol} ORDER BY 1 DESC`;
        }
      } else {
        answerText = 'A numeric measure and a categorical column are required to rank segments.';
      }
    } else if (qLower.includes('margin') || qLower.includes('profit')) {
      if (profitCol && revCol && totalRevenue !== null && totalProfit !== null && totalRevenue !== 0) {
        const margin = (totalProfit / totalRevenue) * 100;
        answerText = `Aggregate ${profitCol} / ${revCol}: ${margin.toFixed(1)}%. This is a ratio of the filtered totals, not an average of row-level margins.`;
        evidence = `SUM(${profitCol}) = ${formatSmartNumber(totalProfit)}; SUM(${revCol}) = ${formatSmartNumber(totalRevenue)}.`;
        formula = `SUM(${profitCol}) / SUM(${revCol})`;
      } else {
        answerText = 'A margin cannot be calculated from this dataset because a numeric profit measure or non-zero revenue total is missing.';
      }
    } else if (qLower.includes('total') || qLower.includes('sum') || qLower.includes('revenue') || qLower.includes('sales')) {
      if (revCol && totalRevenue !== null) {
        answerText = `Total ${revCol}: ${formatSmartNumber(totalRevenue)}.`;
        evidence = `SUM(${revCol}) across ${rows.length.toLocaleString()} active filtered records.`;
        formula = `SUM(${revCol})`;
      } else {
        answerText = 'No numeric measure was found to calculate a total.';
      }
    } else {
      answerText = 'This local query preview supports totals, segment rankings, calendar-period changes, and aggregate margins. This question needs a different analysis.';
    }

    const auraMsg: Message = {
      id: `msg-${Date.now()}-a`,
      sender: 'aura',
      text: answerText,
      evidence,
      formula,
      timestamp: new Date().toLocaleTimeString(),
    };

    setMessages((prev) => [...prev, userMsg, auraMsg]);
    setInputQuestion('');
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full max-w-md bg-white border-l-2 border-[#1a1a1a] shadow-2xl flex flex-col animate-in slide-in-from-right-4">
      {/* Drawer Header */}
      <div className="p-4 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 bg-[#1a1a1a] text-white">
            <Sparkles className="w-4 h-4 text-amber-300" />
          </div>
          <div>
            <h3 className="font-serif-cormorant text-lg font-medium text-[#1a1a1a]">
              Ask AURA Engine
            </h3>
            <span className="text-[10px] font-mono-space text-[#1a1a1a]/60 flex items-center space-x-1">
              <ShieldCheck className="w-3 h-3 text-[#248a3d]" />
              <span>Context-Aware &bull; Review AI Explanations</span>
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Active Context Banner */}
      <div className="px-4 py-2 bg-[#1a1a1a] text-white text-[10px] font-mono-space flex items-center justify-between">
        <span>Active Records: {rows.length.toLocaleString()}</span>
        {activeCrossFilter ? (
          <span className="text-amber-300 truncate max-w-[200px]">
            Filtered: {activeCrossFilter.dimensionCol} = "{activeCrossFilter.value}"
          </span>
        ) : (
          <span className="text-white/60">Unfiltered Portfolio</span>
        )}
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#fcfbf9]">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] p-3 text-xs font-mono-space leading-relaxed ${
                m.sender === 'user'
                  ? 'bg-[#1a1a1a] text-white'
                  : 'bg-white border border-[#e2e1de] text-[#1a1a1a] shadow-xs'
              }`}
            >
              <p>{m.text}</p>

              {m.evidence && (
                <div className="mt-2 pt-2 border-t border-[#e2e1de] text-[10px] text-[#1a1a1a]/60">
                  <span className="font-bold text-[#1a1a1a]">Evidence:</span> {m.evidence}
                </div>
              )}

              {m.formula && (
                <div className="mt-1 text-[9px] text-[#248a3d] font-bold bg-[#248a3d]/5 px-1 py-0.5 border border-[#248a3d]/20">
                  Formula: {m.formula}
                </div>
              )}
            </div>
            <span className="text-[9px] font-mono-space text-[#1a1a1a]/40 mt-1 px-1">
              {m.timestamp}
            </span>
          </div>
        ))}
      </div>

      {/* Presets */}
      <div className="p-3 border-t border-[#e2e1de] bg-white">
        <span className="text-[10px] font-mono-space text-[#1a1a1a]/50 uppercase tracking-wider block mb-1.5">
          Suggested Context Inquiries:
        </span>
        <div className="flex flex-wrap gap-1.5">
          {presets.map((p, i) => (
            <button
              key={i}
              onClick={() => handleSendQuestion(p)}
              className="text-[10px] font-mono-space text-left px-2 py-1 bg-[#f8f7f4] border border-[#e2e1de] hover:border-[#1a1a1a] text-[#1a1a1a] transition-colors cursor-pointer"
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
        className="p-3 border-t border-[#1a1a1a] bg-[#f8f7f4] flex items-center space-x-2"
      >
        <input
          type="text"
          placeholder="Ask about drivers, variances, outliers..."
          value={inputQuestion}
          onChange={(e) => setInputQuestion(e.target.value)}
          className="flex-1 bg-white border border-[#1a1a1a] px-3 py-2 text-xs font-mono-space outline-none"
        />
        <button
          type="submit"
          disabled={!inputQuestion.trim()}
          className="p-2 bg-[#1a1a1a] text-white disabled:opacity-30 hover:bg-black transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
