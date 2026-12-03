import React from 'react';
import { ArrowUpRight, ArrowDownRight, Minus, TrendingUp } from 'lucide-react';
import { computeKpiMetrics } from '../../lib/dashboardVisualEngine';
import { RawRow } from '../../types';

interface KpiCardGridProps {
  kpiMetrics: string[];
  rows: RawRow[];
  dateCol?: string;
  theme?: string;
}

export const KpiCardGrid: React.FC<KpiCardGridProps> = ({
  kpiMetrics,
  rows,
  dateCol,
  theme,
}) => {
  if (!kpiMetrics || kpiMetrics.length === 0) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
      {kpiMetrics.map((metricName, idx) => {
        const kpi = computeKpiMetrics(rows, metricName, dateCol);

        // Sparkline path generator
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
            className={`p-4 border transition-all ${
              idx === 0
                ? 'bg-white border-[#1a1a1a] shadow-xs'
                : 'bg-white border-[#e2e1de] hover:border-[#1a1a1a]/60'
            }`}
          >
            {/* Header: Label & Rank Tag */}
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-mono-space uppercase tracking-wider text-[#1a1a1a]/60 font-bold truncate">
                {metricName}
              </span>
              <span className="text-[9px] font-mono-space px-1.5 py-0.2 bg-[#f8f7f4] border border-[#e2e1de] text-[#1a1a1a]/70">
                {idx === 0 ? 'Primary' : idx === 1 ? 'Efficiency' : 'Supporting'}
              </span>
            </div>

            {/* Metric Value & Sparkline */}
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <div className="font-mono-space text-2xl sm:text-3xl font-bold text-[#1a1a1a] tracking-tight">
                {kpi.formattedCurrent}
              </div>

              {/* Mini Sparkline SVG */}
              {kpi.sparkline.length > 1 && (
                <svg width={width} height={height} className="overflow-visible opacity-80">
                  <polyline
                    fill="none"
                    stroke={kpi.isFavorable ? '#248a3d' : '#b91c1c'}
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={points}
                  />
                </svg>
              )}
            </div>

            {/* Delta vs Previous Period */}
            <div className="flex items-center space-x-2 mt-2 pt-2 border-t border-[#e2e1de]/60 text-xs font-mono-space">
              <div
                className={`flex items-center space-x-0.5 font-bold ${
                  kpi.trendDirection === 'up'
                    ? kpi.isFavorable
                      ? 'text-[#248a3d]'
                      : 'text-rose-700'
                    : kpi.trendDirection === 'down'
                    ? kpi.isFavorable
                      ? 'text-[#248a3d]'
                      : 'text-rose-700'
                    : 'text-[#1a1a1a]/60'
                }`}
              >
                {kpi.trendDirection === 'up' && <ArrowUpRight className="w-3.5 h-3.5" />}
                {kpi.trendDirection === 'down' && <ArrowDownRight className="w-3.5 h-3.5" />}
                {kpi.trendDirection === 'neutral' && <Minus className="w-3.5 h-3.5" />}
                <span>
                  {kpi.changePct >= 0 ? `+${kpi.changePct}%` : `${kpi.changePct}%`}
                </span>
              </div>
              <span className="text-[10px] text-[#1a1a1a]/50">vs prior period</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
