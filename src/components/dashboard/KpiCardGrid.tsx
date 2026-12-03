import React from 'react';
import { ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import { computeKpiMetrics, getDisplayMetricName } from '../../lib/dashboardVisualEngine';
import { RawRow } from '../../types';
import { DashboardTheme } from './types';

interface KpiCardGridProps {
  kpiMetrics: string[];
  rows: RawRow[];
  dateCol?: string;
  currencySymbol?: string;
  theme?: DashboardTheme | string;
}

function getThemeCardTokens(theme?: string) {
  switch (theme) {
    case 'executive-navy':
      return {
        primaryCard: 'bg-[#0f172a] border-[#334155] text-white shadow-sm',
        secondaryCard: 'bg-[#1e293b] border-[#334155] text-white hover:border-[#64748b]',
        label: 'text-slate-300',
        badge: 'bg-slate-800 border-slate-600 text-slate-200',
        value: 'text-white',
        divider: 'border-slate-700',
        subtext: 'text-slate-400',
      };
    case 'midnight-modern':
      return {
        primaryCard: 'bg-[#111827] border-[#374151] text-gray-100 shadow-sm',
        secondaryCard: 'bg-[#18181b] border-[#27272a] text-gray-100 hover:border-gray-500',
        label: 'text-zinc-400',
        badge: 'bg-zinc-900 border-zinc-700 text-zinc-300',
        value: 'text-white',
        divider: 'border-zinc-800',
        subtext: 'text-zinc-400',
      };
    case 'minimal-contrast':
      return {
        primaryCard: 'bg-white border-2 border-black text-black',
        secondaryCard: 'bg-white border border-black/40 text-black hover:border-black',
        label: 'text-black/70',
        badge: 'bg-white border-black text-black',
        value: 'text-black',
        divider: 'border-black/20',
        subtext: 'text-black/60',
      };
    case 'aura-light':
    default:
      return {
        primaryCard: 'bg-white border-[#1a1a1a] shadow-xs text-[#1a1a1a]',
        secondaryCard: 'bg-white border-[#e2e1de] hover:border-[#1a1a1a]/60 text-[#1a1a1a]',
        label: 'text-[#1a1a1a]/60',
        badge: 'bg-[#f8f7f4] border-[#e2e1de] text-[#1a1a1a]/70',
        value: 'text-[#1a1a1a]',
        divider: 'border-[#e2e1de]/60',
        subtext: 'text-[#1a1a1a]/50',
      };
  }
}

export const KpiCardGrid: React.FC<KpiCardGridProps> = ({
  kpiMetrics,
  rows,
  dateCol,
  currencySymbol,
  theme = 'aura-light',
}) => {
  if (!kpiMetrics || kpiMetrics.length === 0) return null;
  const tokens = getThemeCardTokens(theme);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {kpiMetrics.map((metricName, idx) => {
        const kpi = computeKpiMetrics(rows, metricName, dateCol, currencySymbol);
        const displayName = getDisplayMetricName(metricName);

        const minSpark = kpi.sparkline.reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY);
        const maxSpark = kpi.sparkline.reduce((max, value) => Math.max(max, value), Number.NEGATIVE_INFINITY);
        const range = maxSpark - minSpark || 1;
        const width = 80;
        const height = 24;

        const points = kpi.sparkline
          .map((val, i) => {
            const x = (i / (kpi.sparkline.length - 1 || 1)) * width;
            const y = height - ((val - minSpark) / range) * (height - 4) - 2;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(' ');

        return (
          <div
            key={metricName}
            className={`p-4 border transition-all ${idx === 0 ? tokens.primaryCard : tokens.secondaryCard}`}
          >
            {/* Header: Label & Rank Tag */}
            <div className="flex items-center justify-between mb-1.5">
              <span className={`text-[11px] font-mono-space uppercase tracking-wider font-bold truncate ${tokens.label}`}>
                {displayName}
              </span>
              <span className={`text-[9px] font-mono-space px-1.5 py-0.2 border ${tokens.badge}`}>
                {idx === 0 ? 'Primary' : idx === 1 ? 'Efficiency' : 'Supporting'}
              </span>
            </div>

            {/* Metric Value & Calendar-Bucket Sparkline */}
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <div className={`font-mono-space text-2xl sm:text-3xl font-bold tracking-tight ${tokens.value}`}>
                {kpi.formattedCurrent}
              </div>

              {kpi.sparkline.length > 1 && (
                <svg width={width} height={height} className="overflow-visible opacity-85" aria-label={`${displayName} period sparkline`}>
                  <polyline
                    fill="none"
                    stroke={kpi.hasComparison ? (kpi.isFavorable ? '#248a3d' : '#b91c1c') : '#64748b'}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={points}
                  />
                </svg>
              )}
            </div>

            {/* Calendar-Period Comparison Delta */}
            <div className={`flex items-center justify-between gap-2 mt-2 pt-2 border-t text-xs font-mono-space ${tokens.divider}`}>
              <div
                className={`flex items-center space-x-0.5 font-bold shrink-0 ${
                  !kpi.hasComparison || kpi.changePct === null
                    ? tokens.subtext
                    : kpi.trendDirection === 'up' || kpi.trendDirection === 'down'
                    ? kpi.isFavorable
                      ? 'text-[#248a3d]'
                      : 'text-rose-600'
                    : tokens.subtext
                }`}
              >
                {kpi.hasComparison && kpi.trendDirection === 'up' && <ArrowUpRight className="w-3.5 h-3.5" />}
                {kpi.hasComparison && kpi.trendDirection === 'down' && <ArrowDownRight className="w-3.5 h-3.5" />}
                {(!kpi.hasComparison || kpi.trendDirection === 'neutral') && <Minus className="w-3.5 h-3.5" />}
                <span>
                  {kpi.changePct === null
                    ? 'N/A'
                    : kpi.changePct >= 0
                    ? `+${kpi.changePct}%`
                    : `${kpi.changePct}%`}
                </span>
              </div>
              <span className={`text-[10px] truncate ${tokens.subtext}`} title={kpi.comparisonLabel}>
                {kpi.comparisonLabel}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
