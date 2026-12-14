import React, { useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import {
  TrendingUp,
  Calendar,
  Sliders,
  HelpCircle,
  Download,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';
import { DatasetState, ForecastDataPoint, ForecastModelMetadata } from '../types';
import { generateTimeSeriesForecast } from '../lib/forecastingEngine';
import { formatSmartNumber } from '../lib/dashboardVisualEngine';
import {
  AURA_CHART_COLORS,
  AURA_CHART_GRID,
  AURA_CHART_LEGEND_STYLE,
  AURA_CHART_TOOLTIP,
} from './charts/chartTheme';

interface ForecastingTabProps {
  dataset: DatasetState;
}

export const ForecastingTab: React.FC<ForecastingTabProps> = ({ dataset }) => {
  const { cleanedRows = [], columnProfiles = [], semanticMetrics = [] } = dataset;

  const numCols = columnProfiles.filter((p) => p.inferredType === 'number');
  const dateCols = columnProfiles.filter((p) => p.inferredType === 'date' || p.name.toLowerCase().includes('date'));

  const defaultMetric = numCols[0]?.name || 'Sales';
  const defaultDate = dateCols[0]?.name || 'Date';

  const [selectedMetric, setSelectedMetric] = useState<string>(defaultMetric);
  const [selectedDateCol, setSelectedDateCol] = useState<string>(defaultDate);
  const [horizon, setHorizon] = useState<number>(6);
  const [granularity, setGranularity] = useState<'Daily' | 'Weekly' | 'Monthly' | 'Quarterly'>('Monthly');
  const [confidenceLevel, setConfidenceLevel] = useState<80 | 90 | 95>(95);

  // Keep selections valid when the active dataset changes without unmounting this tab.
  const activeMetric = numCols.some((column) => column.name === selectedMetric) ? selectedMetric : defaultMetric;
  const activeDate = dateCols.some((column) => column.name === selectedDateCol) ? selectedDateCol : defaultDate;

  const { points, metadata } = generateTimeSeriesForecast(cleanedRows, {
    metricCol: activeMetric,
    timeCol: activeDate,
    horizonPeriods: horizon,
    granularity,
    confidenceLevel,
  });

  const isCurrency = activeMetric.toLowerCase().includes('sale') || activeMetric.toLowerCase().includes('rev') || activeMetric.toLowerCase().includes('profit');

  // Custom rich tooltip
  const CustomForecastTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const pt = payload[0].payload as ForecastDataPoint;

    return (
      <div className="min-w-[200px] rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-900 shadow-xl">
        <div className="mb-1.5 flex justify-between border-b border-slate-100 pb-1 font-semibold text-slate-900">
          <span>{label}</span>
          <span>{pt.isForecast ? 'Projected' : 'Historical'}</span>
        </div>
        <div className="space-y-1">
          {pt.actual !== undefined && (
            <div className="flex justify-between">
              <span className="text-slate-500">Actual Value:</span>
              <span className="font-bold">{formatSmartNumber(pt.actual, isCurrency)}</span>
            </div>
          )}
          {pt.forecast !== undefined && (
            <>
              <div className="flex justify-between text-emerald-400">
                <span>Forecast:</span>
                <span className="font-bold">{formatSmartNumber(pt.forecast, isCurrency)}</span>
              </div>
              <div className="flex justify-between text-white/50 text-[10px] pt-1 border-t border-white/10">
                <span>{confidenceLevel}% Upper Bound:</span>
                <span>{formatSmartNumber(pt.upperBound || 0, isCurrency)}</span>
              </div>
              <div className="flex justify-between text-white/50 text-[10px]">
                <span>{confidenceLevel}% Lower Bound:</span>
                <span>{formatSmartNumber(pt.lowerBound || 0, isCurrency)}</span>
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Phase 7 / Forecasting Studio ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Deterministic Time-Series Forecasting &amp; Trend Modeling
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Damped Holt exponential smoothing with expanding standard error confidence intervals and transparent model limitations.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              MAPE: {metadata.mape === null ? 'Unavailable' : `${metadata.mape}%`}
            </span>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              {metadata.modelAlgorithm}
            </span>
          </div>
        </div>

        {/* Configuration Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-4 mt-6 text-xs font-mono-space">
          <div>
            <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Target Metric</label>
            <select
              value={activeMetric}
              onChange={(e) => setSelectedMetric(e.target.value)}
              disabled={numCols.length === 0}
              className="w-full border border-[#1a1a1a] p-2 bg-white font-bold"
            >
              {numCols.map((c) => (
                <option key={c.name} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Time Dimension</label>
            <select
              value={activeDate}
              onChange={(e) => setSelectedDateCol(e.target.value)}
              disabled={dateCols.length === 0}
              className="w-full border border-[#1a1a1a] p-2 bg-white"
            >
              {dateCols.length > 0 ? (
                dateCols.map((d) => (
                  <option key={d.name} value={d.name}>{d.name}</option>
                ))
              ) : (
                <option value="Inferred">Inferred Period Index</option>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Forecast Horizon</label>
            <select
              value={horizon}
              onChange={(e) => setHorizon(Number(e.target.value))}
              className="w-full border border-[#1a1a1a] p-2 bg-white"
            >
              <option value={3}>3 Periods Ahead</option>
              <option value={6}>6 Periods Ahead</option>
              <option value={12}>12 Periods Ahead</option>
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Granularity</label>
            <select
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as any)}
              className="w-full border border-[#1a1a1a] p-2 bg-white"
            >
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
            </select>
          </div>

          <div>
            <label className="block text-[#1a1a1a]/60 mb-1 font-bold">Confidence Band</label>
            <select
              value={confidenceLevel}
              onChange={(e) => setConfidenceLevel(Number(e.target.value) as any)}
              className="w-full border border-[#1a1a1a] p-2 bg-white font-bold text-[#248a3d]"
            >
              <option value={80}>80% CI (Narrow)</option>
              <option value={90}>90% CI (Standard)</option>
              <option value={95}>95% CI (Conservative)</option>
            </select>
          </div>
        </div>
      </div>

      {points.every((point) => !point.isForecast) && (
        <div role="status" className="border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950">
          Forecast not generated: {metadata.limitations[0] || 'insufficient historical periods.'}
        </div>
      )}

      {/* Forecast Interactive Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
          <div>
            <h3 className="text-sm font-bold font-mono-space text-[#1a1a1a]">
              Historical Data vs Projected Trajectory with {confidenceLevel}% Uncertainty Interval
            </h3>
            <span className="text-[11px] text-[#1a1a1a]/60 font-mono-space">
              Solid black = Observed historical baseline &bull; Emerald dashed = Projected trajectory &bull; Shaded = Confidence envelope
            </span>
          </div>
        </div>

        <div className="aura-recharts h-80 w-full min-w-0 pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 10, right: 30, left: 10, bottom: 0 }}>
              <CartesianGrid {...AURA_CHART_GRID} />
              <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: AURA_CHART_COLORS.axis, fontSize: 11, fontWeight: 500 }} tickMargin={8} />
              <YAxis
                axisLine={false}
                tick={{ fill: AURA_CHART_COLORS.axis, fontSize: 11, fontWeight: 500 }}
                tickFormatter={(val) => formatSmartNumber(val, isCurrency)}
                tickLine={false}
                tickMargin={8}
              />
              <Tooltip content={<CustomForecastTooltip />} />
              <Legend wrapperStyle={AURA_CHART_LEGEND_STYLE} />

              {/* Confidence Interval Upper Bound Area */}
              <Area
                type="monotone"
                dataKey="upperBound"
                name={`${confidenceLevel}% Upper Bound`}
                stroke="none"
                fill="#248a3d"
                fillOpacity={0.12}
              />

              {/* Historical actuals line */}
              <Line
                type="monotone"
                dataKey="actual"
                name="Historical Actuals"
                stroke={AURA_CHART_COLORS.slate}
                strokeWidth={2.5}
                dot={{ r: 2.5, fill: AURA_CHART_COLORS.slate, stroke: '#FFFFFF', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />

              {/* Projected forecast line */}
              <Line
                type="monotone"
                dataKey="forecast"
                name="Projected Value"
                stroke={AURA_CHART_COLORS.teal}
                strokeWidth={2.5}
                strokeDasharray="5 4"
                dot={{ r: 3, fill: AURA_CHART_COLORS.teal, stroke: '#FFFFFF', strokeWidth: 1.5 }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Model Metadata, Assumptions & Limitations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#f8f7f4] border border-[#e2e1de] p-6 space-y-3 font-mono-space text-xs">
          <div className="flex items-center space-x-2 font-bold text-[#1a1a1a]">
            <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
            <span>Mathematical Assumptions:</span>
          </div>
          <ul className="space-y-1.5 text-[#1a1a1a]/70 text-[11px] list-disc pl-4">
            {metadata.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>

        <div className="bg-[#f8f7f4] border border-[#e2e1de] p-6 space-y-3 font-mono-space text-xs">
          <div className="flex items-center space-x-2 font-bold text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-700" />
            <span>Model Boundaries &amp; Limitations:</span>
          </div>
          <ul className="space-y-1.5 text-[#1a1a1a]/70 text-[11px] list-disc pl-4">
            {metadata.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
