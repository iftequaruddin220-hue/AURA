import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Activity,
  ArrowUpRight,
  ArrowDownRight,
  Minus,
  Sparkles,
  BarChart3,
  Layers,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
  ReferenceLine
} from 'recharts';
import { DatasetState } from '../types';
import { formatNumber } from '../lib/metricEngine';

interface TrendAnalysisWidgetProps {
  dataset: DatasetState;
}

interface PeriodMetricStats {
  id: string;
  name: string;
  previousValue: number;
  currentValue: number;
  diff: number;
  pctVariance: number;
  direction: 'up' | 'down' | 'flat';
  isCurrency: boolean;
  isInteger: boolean;
  isPercent: boolean;
}

export const TrendAnalysisWidget: React.FC<TrendAnalysisWidgetProps> = ({ dataset }) => {
  const { cleanedRows, columnProfiles } = dataset;
  const [selectedMetricId, setSelectedMetricId] = useState<string>('primary');
  const [visualMode, setVisualMode] = useState<'comparison' | 'timeline'>('comparison');

  // Detect relevant columns
  const columns = cleanedRows.length > 0 ? Object.keys(cleanedRows[0]) : [];

  const dateCol = useMemo(() => {
    // Check column profiles for explicit date type
    const dateProfile = columnProfiles.find((p) => p.inferredType === 'date' || p.semanticCategory === 'DATE');
    if (dateProfile && columns.includes(dateProfile.name)) return dateProfile.name;

    // Check common column names
    return columns.find(
      (c) =>
        c.toLowerCase().includes('date') ||
        c.toLowerCase().includes('day') ||
        c.toLowerCase().includes('time') ||
        c.toLowerCase().includes('month') ||
        c.toLowerCase().includes('year') ||
        c.toLowerCase().includes('period')
    );
  }, [columns, columnProfiles]);

  const revenueCol = useMemo(() => {
    return columns.find(
      (c) =>
        c.toLowerCase() === 'sales' ||
        c.toLowerCase() === 'revenue' ||
        c.toLowerCase() === 'annual_recurring_revenue' ||
        c.toLowerCase() === 'shipping_cost' ||
        c.toLowerCase() === 'amount' ||
        c.toLowerCase() === 'arr' ||
        c.toLowerCase().includes('revenue') ||
        c.toLowerCase().includes('sales')
    );
  }, [columns]);

  const profitCol = useMemo(() => {
    return columns.find(
      (c) =>
        c.toLowerCase() === 'profit' ||
        c.toLowerCase() === 'net_income' ||
        c.toLowerCase() === 'margin' ||
        c.toLowerCase().includes('profit')
    );
  }, [columns]);

  const quantityCol = useMemo(() => {
    return columns.find(
      (c) =>
        c.toLowerCase() === 'quantity' ||
        c.toLowerCase() === 'units' ||
        c.toLowerCase() === 'seats' ||
        c.toLowerCase().includes('quantity') ||
        c.toLowerCase().includes('units')
    );
  }, [columns]);

  const categoryCol = useMemo(() => {
    return columns.find(
      (c) =>
        c.toLowerCase() === 'product_category' ||
        c.toLowerCase() === 'category' ||
        c.toLowerCase() === 'plan_type' ||
        c.toLowerCase() === 'industry' ||
        c.toLowerCase() === 'segment' ||
        c.toLowerCase() === 'region'
    );
  }, [columns]);

  // Fallback numeric measure if revenue is not detected
  const fallbackNumericCol = useMemo(() => {
    if (revenueCol) return revenueCol;
    const numProfile = columnProfiles.find(
      (p) => p.inferredType === 'number' && !p.name.toLowerCase().includes('id') && !p.name.toLowerCase().includes('zip')
    );
    return numProfile ? numProfile.name : columns[0] || '';
  }, [revenueCol, columnProfiles, columns]);

  const primaryMeasureCol = revenueCol || fallbackNumericCol;

  // Process and partition into Periods
  const periodAnalysis = useMemo(() => {
    if (cleanedRows.length === 0) {
      return null;
    }

    let periodsMap = new Map<string, Record<string, any>[]>();
    let sortedPeriodKeys: string[] = [];
    let isDateDerived = false;

    if (dateCol) {
      // Group by date period (e.g. YYYY-MM, YYYY-Q#, or distinct clean date string)
      for (const row of cleanedRows) {
        const rawDate = String(row[dateCol] || '').trim();
        if (!rawDate) continue;

        let key = rawDate;
        if (rawDate.length >= 7 && (rawDate.includes('-') || rawDate.includes('/'))) {
          const parsed = new Date(rawDate);
          if (!isNaN(parsed.getTime())) {
            key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}`;
          }
        }

        const bucket = periodsMap.get(key) || [];
        bucket.push(row);
        periodsMap.set(key, bucket);
      }

      sortedPeriodKeys = Array.from(periodsMap.keys()).sort((a, b) => a.localeCompare(b));
      if (sortedPeriodKeys.length >= 2) {
        isDateDerived = true;
      }
    }

    // If no date column or fewer than 2 distinct periods detected, partition chronological halves
    let currentPeriodName = '';
    let previousPeriodName = '';
    let currentRows: Record<string, any>[] = [];
    let previousRows: Record<string, any>[] = [];
    let allTimelinePeriods: { period: string; current: boolean; [metric: string]: any }[] = [];

    if (isDateDerived && sortedPeriodKeys.length >= 2) {
      const curKey = sortedPeriodKeys[sortedPeriodKeys.length - 1];
      const prevKey = sortedPeriodKeys[sortedPeriodKeys.length - 2];

      currentPeriodName = curKey;
      previousPeriodName = prevKey;
      currentRows = periodsMap.get(curKey) || [];
      previousRows = periodsMap.get(prevKey) || [];

      // Build full timeline points for all historical periods
      allTimelinePeriods = sortedPeriodKeys.map((pKey) => {
        const pRows = periodsMap.get(pKey) || [];
        const rev = pRows.reduce((acc, r) => acc + (Number(r[primaryMeasureCol]) || 0), 0);
        const prof = profitCol ? pRows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0) : 0;
        const vol = pRows.length;
        const aov = vol > 0 ? rev / vol : 0;

        return {
          period: pKey,
          current: pKey === curKey,
          revenue: Number(rev.toFixed(2)),
          profit: Number(prof.toFixed(2)),
          volume: vol,
          aov: Number(aov.toFixed(2)),
        };
      });
    } else {
      // Split into two equal halves (Prior Baseline vs. Most Recent Window)
      const mid = Math.floor(cleanedRows.length / 2);
      previousRows = cleanedRows.slice(0, mid);
      currentRows = cleanedRows.slice(mid);
      previousPeriodName = 'Baseline Period (T-1)';
      currentPeriodName = 'Most Recent Period (T)';

      const prevRev = previousRows.reduce((acc, r) => acc + (Number(r[primaryMeasureCol]) || 0), 0);
      const curRev = currentRows.reduce((acc, r) => acc + (Number(r[primaryMeasureCol]) || 0), 0);
      const prevProf = profitCol ? previousRows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0) : 0;
      const curProf = profitCol ? currentRows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0) : 0;

      allTimelinePeriods = [
        {
          period: previousPeriodName,
          current: false,
          revenue: Number(prevRev.toFixed(2)),
          profit: Number(prevProf.toFixed(2)),
          volume: previousRows.length,
          aov: previousRows.length > 0 ? Number((prevRev / previousRows.length).toFixed(2)) : 0,
        },
        {
          period: currentPeriodName,
          current: true,
          revenue: Number(curRev.toFixed(2)),
          profit: Number(curProf.toFixed(2)),
          volume: currentRows.length,
          aov: currentRows.length > 0 ? Number((curRev / currentRows.length).toFixed(2)) : 0,
        },
      ];
    }

    // Helper to calculate percentage variance safely
    const calcVariance = (prev: number, cur: number): { diff: number; pct: number; dir: 'up' | 'down' | 'flat' } => {
      const diff = cur - prev;
      if (prev === 0 && cur === 0) {
        return { diff: 0, pct: 0, dir: 'flat' };
      }
      if (prev === 0) {
        return { diff, pct: 100, dir: 'up' };
      }
      const pct = Number(((diff / Math.abs(prev)) * 100).toFixed(1));
      return {
        diff: Number(diff.toFixed(2)),
        pct: Math.abs(pct),
        dir: diff > 0.0001 ? 'up' : diff < -0.0001 ? 'down' : 'flat',
      };
    };

    // Calculate metrics
    const metrics: PeriodMetricStats[] = [];

    // 1. Primary Volume / Revenue Metric
    const prevRev = previousRows.reduce((acc, r) => acc + (Number(r[primaryMeasureCol]) || 0), 0);
    const curRev = currentRows.reduce((acc, r) => acc + (Number(r[primaryMeasureCol]) || 0), 0);
    const revVar = calcVariance(prevRev, curRev);
    metrics.push({
      id: 'primary',
      name: revenueCol ? (revenueCol.toUpperCase().includes('ARR') ? 'Annual Recurring Revenue (ARR)' : 'Gross Revenue') : primaryMeasureCol,
      previousValue: prevRev,
      currentValue: curRev,
      diff: revVar.diff,
      pctVariance: revVar.pct,
      direction: revVar.dir,
      isCurrency: Boolean(revenueCol),
      isInteger: false,
      isPercent: false,
    });

    // 2. Transaction / Row Volume
    const prevVol = previousRows.length;
    const curVol = currentRows.length;
    const volVar = calcVariance(prevVol, curVol);
    metrics.push({
      id: 'volume',
      name: 'Transaction Volume (Records)',
      previousValue: prevVol,
      currentValue: curVol,
      diff: volVar.diff,
      pctVariance: volVar.pct,
      direction: volVar.dir,
      isCurrency: false,
      isInteger: true,
      isPercent: false,
    });

    // 3. Average Order Value (AOV)
    const prevAov = prevVol > 0 ? prevRev / prevVol : 0;
    const curAov = curVol > 0 ? curRev / curVol : 0;
    const aovVar = calcVariance(prevAov, curAov);
    metrics.push({
      id: 'aov',
      name: 'Avg Transaction Value (AOV)',
      previousValue: prevAov,
      currentValue: curAov,
      diff: aovVar.diff,
      pctVariance: aovVar.pct,
      direction: aovVar.dir,
      isCurrency: Boolean(revenueCol),
      isInteger: false,
      isPercent: false,
    });

    // 4. Net Profit / Margin (if detected)
    if (profitCol) {
      const prevProf = previousRows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0);
      const curProf = currentRows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0);
      const profVar = calcVariance(prevProf, curProf);
      metrics.push({
        id: 'profit',
        name: 'Operating Profit / Margin',
        previousValue: prevProf,
        currentValue: curProf,
        diff: profVar.diff,
        pctVariance: profVar.pct,
        direction: profVar.dir,
        isCurrency: true,
        isInteger: false,
        isPercent: false,
      });
    }

    // 5. Units / Quantity (if detected)
    if (quantityCol) {
      const prevUnits = previousRows.reduce((acc, r) => acc + (Number(r[quantityCol]) || 0), 0);
      const curUnits = currentRows.reduce((acc, r) => acc + (Number(r[quantityCol]) || 0), 0);
      const unitsVar = calcVariance(prevUnits, curUnits);
      metrics.push({
        id: 'units',
        name: 'Total Units / Seats',
        previousValue: prevUnits,
        currentValue: curUnits,
        diff: unitsVar.diff,
        pctVariance: unitsVar.pct,
        direction: unitsVar.dir,
        isCurrency: false,
        isInteger: true,
        isPercent: false,
      });
    }

    // Top Category Shift in Recent Period
    let topCategoryRecent = 'Unspecified';
    let topCategoryShare = 0;
    if (categoryCol && currentRows.length > 0) {
      const catMap = new Map<string, number>();
      for (const r of currentRows) {
        const cat = String(r[categoryCol] || 'Unassigned').trim();
        const val = Number(r[primaryMeasureCol]) || 1;
        catMap.set(cat, (catMap.get(cat) || 0) + val);
      }
      let topVal = 0;
      let totalCurVal = 0;
      catMap.forEach((val, cat) => {
        totalCurVal += val;
        if (val > topVal) {
          topVal = val;
          topCategoryRecent = cat;
        }
      });
      if (totalCurVal > 0) {
        topCategoryShare = Math.round((topVal / totalCurVal) * 100);
      }
    }

    return {
      isDateDerived,
      currentPeriodName,
      previousPeriodName,
      currentRowsCount: currentRows.length,
      previousRowsCount: previousRows.length,
      metrics,
      allTimelinePeriods,
      topCategoryRecent,
      topCategoryShare,
      dateCol,
    };
  }, [cleanedRows, dateCol, primaryMeasureCol, revenueCol, profitCol, quantityCol, categoryCol]);

  if (!periodAnalysis) {
    return null;
  }

  const activeMetric =
    periodAnalysis.metrics.find((m) => m.id === selectedMetricId) || periodAnalysis.metrics[0];

  // Prepare chart data for side-by-side bar comparison
  const comparisonChartData = [
    {
      period: periodAnalysis.previousPeriodName,
      value: activeMetric.previousValue,
      fill: '#a3a29e',
      label: 'Previous Period',
    },
    {
      period: periodAnalysis.currentPeriodName,
      value: activeMetric.currentValue,
      fill: activeMetric.direction === 'down' ? '#be123c' : '#1a1a1a',
      label: 'Most Recent Period',
    },
  ];

  // Timeline chart data
  const timelineChartData = periodAnalysis.allTimelinePeriods.map((p) => {
    let val = p.revenue;
    if (activeMetric.id === 'volume') val = p.volume;
    if (activeMetric.id === 'profit') val = p.profit;
    if (activeMetric.id === 'aov') val = p.aov;
    return {
      period: p.period,
      value: val,
      isCurrent: p.current,
    };
  });

  return (
    <div className="mb-12 border-2 border-[#1a1a1a] bg-white shadow-sm">
      {/* Widget Header Banner */}
      <div className="p-6 sm:p-8 bg-[#f8f7f4] border-b border-[#1a1a1a] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="meta text-[#248a3d] font-bold mb-1.5 flex items-center space-x-2">
            <Activity className="w-3.5 h-3.5" />
            <span>[ Automated Period Trend Analysis &bull; Calculated Variance Engine ]</span>
          </div>
          <h2 className="font-serif-cormorant text-2xl sm:text-3xl font-semibold text-[#1a1a1a] tracking-tight">
            Recent Period Performance vs. Prior Baseline
          </h2>
          <p className="text-xs text-[#1a1a1a]/70 font-mono-space mt-1">
            Comparing <strong className="text-[#1a1a1a]">{periodAnalysis.currentPeriodName}</strong> against{' '}
            <strong className="text-[#1a1a1a]">{periodAnalysis.previousPeriodName}</strong>
            {periodAnalysis.dateCol ? ` (Grouped by ${periodAnalysis.dateCol})` : ' (Chronological Half Partition)'}
          </p>
        </div>

        {/* View mode toggle */}
        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => setVisualMode('comparison')}
            className={`px-3 py-1.5 text-xs font-mono-space uppercase tracking-wider font-bold border cursor-pointer transition-colors ${
              visualMode === 'comparison'
                ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                : 'bg-white text-[#1a1a1a] border-[#1a1a1a]/40 hover:bg-[#e6e4e0]'
            }`}
          >
            Period Delta
          </button>
          {periodAnalysis.allTimelinePeriods.length > 2 && (
            <button
              onClick={() => setVisualMode('timeline')}
              className={`px-3 py-1.5 text-xs font-mono-space uppercase tracking-wider font-bold border cursor-pointer transition-colors ${
                visualMode === 'timeline'
                  ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                  : 'bg-white text-[#1a1a1a] border-[#1a1a1a]/40 hover:bg-[#e6e4e0]'
              }`}
            >
              Multi-Period Trajectory
            </button>
          )}
        </div>
      </div>

      {/* Metric Selector Tabs */}
      <div className="px-6 sm:px-8 py-3 bg-white border-b border-[#e2e1de] flex items-center space-x-2 overflow-x-auto">
        <span className="meta text-[#1a1a1a]/50 text-[0.65rem] shrink-0 mr-1">Focus Metric:</span>
        {periodAnalysis.metrics.map((m) => {
          const isSelected = m.id === activeMetric.id;
          const isUp = m.direction === 'up';
          const isDown = m.direction === 'down';

          return (
            <button
              key={m.id}
              onClick={() => setSelectedMetricId(m.id)}
              className={`px-3 py-1.5 text-xs font-mono-space tracking-tight flex items-center space-x-2 border transition-all cursor-pointer whitespace-nowrap ${
                isSelected
                  ? 'bg-[#1a1a1a] text-white border-[#1a1a1a] shadow-xs'
                  : 'bg-[#f8f7f4] text-[#1a1a1a] border-[#e2e1de] hover:border-[#1a1a1a]'
              }`}
            >
              <span>{m.name}</span>
              <span
                className={`text-[10px] font-bold px-1.5 py-0.2 rounded-xs ${
                  isSelected
                    ? isUp
                      ? 'bg-[#248a3d] text-white'
                      : isDown
                      ? 'bg-rose-500 text-white'
                      : 'bg-neutral-600 text-white'
                    : isUp
                    ? 'text-[#248a3d]'
                    : isDown
                    ? 'text-rose-600'
                    : 'text-neutral-500'
                }`}
              >
                {isUp ? '+' : isDown ? '-' : ''}
                {m.pctVariance}%
              </span>
            </button>
          );
        })}
      </div>

      {/* Main Focus Variance Display + Visual Chart Area */}
      <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Column: Focused Metric KPI Variance Card */}
        <div className="lg:col-span-5 space-y-6">
          <div className="border border-[#1a1a1a] p-5 bg-[#fcfbf9] shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="meta text-[#1a1a1a]/60">Focus Metric Variance</span>
              <span className="tag text-[0.62rem] bg-white border-[#1a1a1a]/40 font-mono-space">
                {activeMetric.name}
              </span>
            </div>

            {/* Variance Percentage Pill */}
            <div className="flex items-baseline space-x-3 mb-3">
              <div
                className={`inline-flex items-center space-x-1.5 px-3 py-1 text-sm sm:text-base font-mono-space font-bold border ${
                  activeMetric.direction === 'up'
                    ? 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]'
                    : activeMetric.direction === 'down'
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                }`}
              >
                {activeMetric.direction === 'up' && <ArrowUpRight className="w-4 h-4 text-[#248a3d]" />}
                {activeMetric.direction === 'down' && <ArrowDownRight className="w-4 h-4 text-rose-600" />}
                {activeMetric.direction === 'flat' && <Minus className="w-4 h-4 text-neutral-500" />}
                <span>
                  {activeMetric.direction === 'up' ? '+' : activeMetric.direction === 'down' ? '-' : ''}
                  {activeMetric.pctVariance}% Variance
                </span>
              </div>

              <span className="text-xs font-mono-space text-[#1a1a1a]/60">
                (
                {activeMetric.diff >= 0 ? '+' : ''}
                {formatNumber(activeMetric.diff, activeMetric.isCurrency, activeMetric.isPercent)} Net Delta)
              </span>
            </div>

            {/* Side-by-side values */}
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#e2e1de]">
              <div>
                <div className="text-[0.68rem] font-mono-space text-[#1a1a1a]/50 uppercase">
                  {periodAnalysis.previousPeriodName}
                </div>
                <div className="font-mono-space text-2xl font-light text-[#1a1a1a]/70 mt-1">
                  {formatNumber(activeMetric.previousValue, activeMetric.isCurrency, activeMetric.isPercent)}
                </div>
                <div className="text-[0.65rem] text-[#1a1a1a]/40 font-mono-space">Previous Period Baseline</div>
              </div>

              <div className="border-l border-[#e2e1de] pl-4">
                <div className="text-[0.68rem] font-mono-space text-[#248a3d] uppercase font-bold">
                  {periodAnalysis.currentPeriodName}
                </div>
                <div className="font-mono-space text-2xl font-semibold text-[#1a1a1a] mt-1">
                  {formatNumber(activeMetric.currentValue, activeMetric.isCurrency, activeMetric.isPercent)}
                </div>
                <div className="text-[0.65rem] text-[#248a3d] font-mono-space font-semibold">
                  Most Recent Period
                </div>
              </div>
            </div>
          </div>

          {/* Automated Analytical Narrative */}
          <div className="p-4 bg-white border border-[#e2e1de] text-xs leading-relaxed text-[#1a1a1a]/80 font-sans">
            <div className="flex items-center space-x-2 text-[#1a1a1a] font-bold font-mono-space text-[0.7rem] uppercase mb-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#248a3d]" />
              <span>Automated Trend Synthesis</span>
            </div>
            <p>
              In <strong className="text-[#1a1a1a]">{periodAnalysis.currentPeriodName}</strong>,{' '}
              {activeMetric.name.toLowerCase()} recorded{' '}
              <strong className="text-[#1a1a1a]">
                {formatNumber(activeMetric.currentValue, activeMetric.isCurrency, activeMetric.isPercent)}
              </strong>
              , representing a{' '}
              <span
                className={`font-semibold ${
                  activeMetric.direction === 'up'
                    ? 'text-[#248a3d]'
                    : activeMetric.direction === 'down'
                    ? 'text-rose-700'
                    : 'text-[#1a1a1a]'
                }`}
              >
                {activeMetric.direction === 'up' ? '+' : activeMetric.direction === 'down' ? '-' : ''}
                {activeMetric.pctVariance}%{' '}
                {activeMetric.direction === 'up'
                  ? 'expansion'
                  : activeMetric.direction === 'down'
                  ? 'contraction'
                  : 'stability'}
              </span>{' '}
              against the previous period value of{' '}
              <strong className="text-[#1a1a1a]">
                {formatNumber(activeMetric.previousValue, activeMetric.isCurrency, activeMetric.isPercent)}
              </strong>
              .
              {periodAnalysis.topCategoryRecent !== 'Unspecified' && (
                <>
                  {' '}
                  The primary driver in the recent period was{' '}
                  <strong className="text-[#1a1a1a]">{periodAnalysis.topCategoryRecent}</strong>, representing{' '}
                  <strong className="text-[#1a1a1a]">{periodAnalysis.topCategoryShare}%</strong> of recent period
                  volume.
                </>
              )}
            </p>
          </div>
        </div>

        {/* Right Column: Visual Chart (Comparison Bar or Timeline) */}
        <div className="lg:col-span-7 bg-[#fcfbf9] border border-[#e2e1de] p-5">
          <div className="flex items-center justify-between mb-4">
            <span className="meta text-[#1a1a1a]/60">
              {visualMode === 'comparison' ? 'Direct Period Comparison' : 'Multi-Period Trajectory'}
            </span>
            <div className="flex items-center space-x-3 text-[0.68rem] font-mono-space">
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 bg-[#a3a29e] inline-block" />
                <span>Previous</span>
              </span>
              <span className="flex items-center space-x-1">
                <span className="w-2.5 h-2.5 bg-[#1a1a1a] inline-block" />
                <span>Recent (Target)</span>
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              {visualMode === 'comparison' ? (
                <BarChart data={comparisonChartData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e1de" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#1a1a1a', fontSize: 11, fontFamily: 'Space Mono' }}
                    axisLine={{ stroke: '#1a1a1a' }}
                    tickLine={{ stroke: '#1a1a1a' }}
                  />
                  <YAxis
                    tick={{ fill: '#1a1a1a', fontSize: 10, fontFamily: 'Space Mono' }}
                    axisLine={{ stroke: '#e2e1de' }}
                    tickLine={{ stroke: '#e2e1de' }}
                    tickFormatter={(val) => formatNumber(val, activeMetric.isCurrency, activeMetric.isPercent)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #1a1a1a',
                      borderRadius: 0,
                      fontFamily: 'Space Mono',
                      fontSize: '11px',
                    }}
                    formatter={(val: any) => [
                      formatNumber(Number(val), activeMetric.isCurrency, activeMetric.isPercent),
                      activeMetric.name,
                    ]}
                    labelFormatter={(label) => `Period: ${label}`}
                  />
                  <Bar dataKey="value" maxBarSize={64}>
                    {comparisonChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              ) : (
                <BarChart data={timelineChartData} margin={{ top: 10, right: 10, left: 10, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e1de" vertical={false} />
                  <XAxis
                    dataKey="period"
                    tick={{ fill: '#1a1a1a', fontSize: 10, fontFamily: 'Space Mono' }}
                    axisLine={{ stroke: '#1a1a1a' }}
                    tickLine={{ stroke: '#1a1a1a' }}
                  />
                  <YAxis
                    tick={{ fill: '#1a1a1a', fontSize: 10, fontFamily: 'Space Mono' }}
                    axisLine={{ stroke: '#e2e1de' }}
                    tickLine={{ stroke: '#e2e1de' }}
                    tickFormatter={(val) => formatNumber(val, activeMetric.isCurrency, activeMetric.isPercent)}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      border: '1px solid #1a1a1a',
                      borderRadius: 0,
                      fontFamily: 'Space Mono',
                      fontSize: '11px',
                    }}
                    formatter={(val: any) => [
                      formatNumber(Number(val), activeMetric.isCurrency, activeMetric.isPercent),
                      activeMetric.name,
                    ]}
                  />
                  <Bar dataKey="value" maxBarSize={48}>
                    {timelineChartData.map((entry, index) => (
                      <Cell
                        key={`cell-timeline-${index}`}
                        fill={entry.isCurrent ? '#1a1a1a' : '#c9c7c3'}
                        stroke={entry.isCurrent ? '#248a3d' : 'none'}
                        strokeWidth={entry.isCurrent ? 2 : 0}
                      />
                    ))}
                  </Bar>
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Multi-Metric Variance Ledger Table */}
      <div className="border-t border-[#1a1a1a] overflow-x-auto">
        <div className="p-4 bg-[#f8f7f4] border-b border-[#e2e1de] flex items-center justify-between">
          <span className="meta text-[#1a1a1a] font-bold">Comprehensive Period Variance Ledger</span>
          <span className="text-[0.68rem] font-mono-space text-[#1a1a1a]/60">
            Computed over {periodAnalysis.currentRowsCount.toLocaleString()} current vs.{' '}
            {periodAnalysis.previousRowsCount.toLocaleString()} prior observations
          </span>
        </div>

        <table className="w-full text-left border-collapse text-xs font-mono-space">
          <thead>
            <tr className="bg-white border-b border-[#1a1a1a] text-[#1a1a1a]">
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem]">Calculated Metric</th>
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem]">
                Prev Period ({periodAnalysis.previousPeriodName})
              </th>
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem]">
                Recent Period ({periodAnalysis.currentPeriodName})
              </th>
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem]">Net Variance (&Delta;)</th>
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem]">Percentage Variance</th>
              <th className="py-3 px-6 font-bold uppercase tracking-wider text-[0.68rem] text-right">Direction</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e2e1de] bg-white">
            {periodAnalysis.metrics.map((metric) => {
              const isSelected = metric.id === activeMetric.id;
              const isUp = metric.direction === 'up';
              const isDown = metric.direction === 'down';

              return (
                <tr
                  key={metric.id}
                  onClick={() => setSelectedMetricId(metric.id)}
                  className={`cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#f4f2ee] font-semibold' : 'hover:bg-[#faf9f6]'
                  }`}
                >
                  <td className="py-3.5 px-6 font-sans font-medium text-[#1a1a1a] flex items-center space-x-2">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isSelected ? 'bg-[#1a1a1a]' : 'bg-[#1a1a1a]/20'
                      }`}
                    />
                    <span>{metric.name}</span>
                  </td>
                  <td className="py-3.5 px-6 text-[#1a1a1a]/70">
                    {formatNumber(metric.previousValue, metric.isCurrency, metric.isPercent)}
                  </td>
                  <td className="py-3.5 px-6 font-bold text-[#1a1a1a]">
                    {formatNumber(metric.currentValue, metric.isCurrency, metric.isPercent)}
                  </td>
                  <td className="py-3.5 px-6">
                    <span className={isUp ? 'text-[#248a3d]' : isDown ? 'text-rose-700' : 'text-[#1a1a1a]/70'}>
                      {metric.diff >= 0 ? '+' : ''}
                      {formatNumber(metric.diff, metric.isCurrency, metric.isPercent)}
                    </span>
                  </td>
                  <td className="py-3.5 px-6">
                    <span
                      className={`inline-block px-2 py-0.5 font-bold text-[0.7rem] border ${
                        isUp
                          ? 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]/40'
                          : isDown
                          ? 'bg-rose-50 text-rose-700 border-rose-300'
                          : 'bg-neutral-100 text-neutral-700 border-neutral-300'
                      }`}
                    >
                      {isUp ? '+' : isDown ? '-' : ''}
                      {metric.pctVariance}%
                    </span>
                  </td>
                  <td className="py-3.5 px-6 text-right">
                    <div className="flex items-center justify-end space-x-1">
                      {isUp && (
                        <>
                          <TrendingUp className="w-3.5 h-3.5 text-[#248a3d]" />
                          <span className="text-[#248a3d] font-bold text-[0.68rem]">EXPANSION</span>
                        </>
                      )}
                      {isDown && (
                        <>
                          <TrendingDown className="w-3.5 h-3.5 text-rose-600" />
                          <span className="text-rose-600 font-bold text-[0.68rem]">CONTRACTION</span>
                        </>
                      )}
                      {!isUp && !isDown && (
                        <>
                          <Minus className="w-3.5 h-3.5 text-neutral-500" />
                          <span className="text-neutral-500 text-[0.68rem]">STABLE</span>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
