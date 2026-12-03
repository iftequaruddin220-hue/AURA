import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  Table as TableIcon,
  Filter,
  RotateCcw,
  Sparkles,
  Layers,
  Palette,
  Maximize2,
  Sliders,
  ChevronDown,
  ChevronUp,
  Code2,
  Check,
  Compass,
  Zap,
  Target,
  ExternalLink,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from 'recharts';
import { RawRow, DatasetState } from '../../types';

interface PowerBIStudioCanvasProps {
  dataset: DatasetState;
  onOpenEmbedModal: () => void;
}

type PbiTheme = 'CLASSIC' | 'AZURE' | 'MIDNIGHT' | 'MINIMAL';

export const PowerBIStudioCanvas: React.FC<PowerBIStudioCanvasProps> = ({
  dataset,
  onOpenEmbedModal,
}) => {
  const { cleanedRows } = dataset;

  // STRICT DEDUPLICATION: Ensure no duplicate record exists in the working set
  const deduplicatedRows = useMemo(() => {
    const seen = new Set<string>();
    const unique: RawRow[] = [];
    for (const r of cleanedRows) {
      const sig = JSON.stringify(r);
      if (!seen.has(sig)) {
        seen.add(sig);
        unique.push(r);
      }
    }
    return unique;
  }, [cleanedRows]);

  // Power BI Theme State
  const [theme, setTheme] = useState<PbiTheme>('CLASSIC');

  // Cross-Filtering State (The hallmark of Power BI)
  const [crossFilter, setCrossFilter] = useState<{
    dimension: string;
    value: string;
  } | null>(null);

  // Field Well State
  const columns = deduplicatedRows.length > 0 ? Object.keys(deduplicatedRows[0]) : [];

  const potentialDims = columns.filter((col) => {
    const val = deduplicatedRows[0]?.[col];
    return typeof val === 'string' && !col.toLowerCase().includes('id') && !col.toLowerCase().includes('date');
  });

  const potentialMeasures = columns.filter((col) => {
    let numCount = 0;
    for (let i = 0; i < Math.min(deduplicatedRows.length, 30); i++) {
      const v = deduplicatedRows[i][col];
      if (typeof v === 'number' || (!isNaN(Number(v)) && v !== null && v !== '')) {
        numCount++;
      }
    }
    return numCount >= Math.min(deduplicatedRows.length, 30) * 0.8;
  });

  // Selected Dimensions & Measures
  const [primaryDim, setPrimaryDim] = useState<string>(
    columns.find(
      (c) =>
        c.toLowerCase() === 'category' ||
        c.toLowerCase() === 'product_category' ||
        c.toLowerCase() === 'region' ||
        c.toLowerCase() === 'segment' ||
        c.toLowerCase() === 'department'
    ) || potentialDims[0] || columns[0]
  );

  const [secondaryDim, setSecondaryDim] = useState<string>(
    columns.find(
      (c) =>
        (c.toLowerCase() === 'region' || c.toLowerCase() === 'segment' || c.toLowerCase() === 'country') &&
        c !== primaryDim
    ) || potentialDims[1] || columns[1] || primaryDim
  );

  const [primaryMeasure, setPrimaryMeasure] = useState<string>(
    columns.find(
      (c) =>
        c.toLowerCase() === 'sales' ||
        c.toLowerCase() === 'revenue' ||
        c.toLowerCase() === 'amount' ||
        c.toLowerCase().includes('cost')
    ) || potentialMeasures[0] || columns[0]
  );

  const [secondaryMeasure, setSecondaryMeasure] = useState<string>(
    columns.find(
      (c) =>
        (c.toLowerCase() === 'profit' || c.toLowerCase() === 'margin' || c.toLowerCase() === 'quantity') &&
        c !== primaryMeasure
    ) || (potentialMeasures.length > 1 ? potentialMeasures[1] : primaryMeasure)
  );

  const dateCol = columns.find(
    (c) => c.toLowerCase().includes('date') || c.toLowerCase().includes('day') || c.toLowerCase().includes('year')
  );

  // Slicers State
  const [selectedRegionFilter, setSelectedRegionFilter] = useState<string>('ALL');
  const [showDaxBar, setShowDaxBar] = useState<boolean>(true);

  // Apply Cross-Filter & Slicers to Deduplicated Rows
  const activeFilteredRows = useMemo(() => {
    return deduplicatedRows.filter((r) => {
      // 1. Cross-filter from chart click
      if (crossFilter) {
        const rowVal = String(r[crossFilter.dimension] ?? '').trim();
        if (rowVal !== crossFilter.value) {
          return false;
        }
      }
      // 2. Secondary Slicer
      if (selectedRegionFilter !== 'ALL' && secondaryDim) {
        if (String(r[secondaryDim] ?? '').trim() !== selectedRegionFilter) {
          return false;
        }
      }
      return true;
    });
  }, [deduplicatedRows, crossFilter, selectedRegionFilter, secondaryDim]);

  // Core Aggregations on Active Filtered Set
  const totalRows = activeFilteredRows.length;
  const sumMeasure1 = activeFilteredRows.reduce((s, r) => s + (Number(r[primaryMeasure]) || 0), 0);
  const sumMeasure2 = activeFilteredRows.reduce((s, r) => s + (Number(r[secondaryMeasure]) || 0), 0);
  const avgMeasure1 = totalRows > 0 ? sumMeasure1 / totalRows : 0;
  const ratioMarginPct = sumMeasure1 > 0 ? (sumMeasure2 / sumMeasure1) * 100 : 0;

  // Distinct Slicer Options
  const slicerOptions = useMemo(() => {
    if (!secondaryDim) return [];
    return Array.from(
      new Set(deduplicatedRows.map((r) => String(r[secondaryDim] || '').trim()).filter(Boolean))
    ).slice(0, 15);
  }, [deduplicatedRows, secondaryDim]);

  // Visual 1: Primary Dimension Bar & Line Breakdown
  const primaryDimData = useMemo(() => {
    const map = new Map<string, { m1: number; m2: number; count: number }>();
    for (const r of activeFilteredRows) {
      const key = String(r[primaryDim] || 'Other').trim();
      const val1 = Number(r[primaryMeasure]) || 1;
      const val2 = Number(r[secondaryMeasure]) || 0;
      const existing = map.get(key) || { m1: 0, m2: 0, count: 0 };
      existing.m1 += val1;
      existing.m2 += val2;
      existing.count += 1;
      map.set(key, existing);
    }
    return Array.from(map.entries())
      .map(([name, obj]) => ({
        name,
        [primaryMeasure]: Math.round(obj.m1),
        [secondaryMeasure]: Math.round(obj.m2),
        marginPct: obj.m1 > 0 ? Number(((obj.m2 / obj.m1) * 100).toFixed(1)) : 0,
        count: obj.count,
      }))
      .sort((a, b) => (b[primaryMeasure] as number) - (a[primaryMeasure] as number))
      .slice(0, 8);
  }, [activeFilteredRows, primaryDim, primaryMeasure, secondaryMeasure]);

  // Visual 2: Secondary Dimension Donut Distribution
  const donutData = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of activeFilteredRows) {
      const key = String(r[secondaryDim] || 'Other').trim();
      const val = Number(r[primaryMeasure]) || 1;
      map.set(key, (map.get(key) || 0) + val);
    }
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([name, value]) => ({
        name,
        value: Math.round(value),
        pct: total > 0 ? Math.round((value / total) * 100) : 0,
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
  }, [activeFilteredRows, secondaryDim, primaryMeasure]);

  // Visual 3: Temporal Area Trend Chart
  const timelineData = useMemo(() => {
    if (dateCol) {
      const map = new Map<string, { m1: number; m2: number }>();
      for (const r of activeFilteredRows) {
        const dStr = String(r[dateCol] || '').trim();
        if (dStr) {
          const key = dStr.length >= 7 ? dStr.substring(0, 7) : dStr;
          const val1 = Number(r[primaryMeasure]) || 1;
          const val2 = Number(r[secondaryMeasure]) || 0;
          const cur = map.get(key) || { m1: 0, m2: 0 };
          cur.m1 += val1;
          cur.m2 += val2;
          map.set(key, cur);
        }
      }
      const sortedKeys = Array.from(map.keys()).sort().slice(-10);
      return sortedKeys.map((k) => {
        const obj = map.get(k)!;
        return {
          period: k,
          [primaryMeasure]: Math.round(obj.m1),
          [secondaryMeasure]: Math.round(obj.m2),
          targetLine: Math.round(avgMeasure1 * 1.05),
        };
      });
    }

    // Fallback: partition filtered rows into 6 sequential batches
    const chunkSize = Math.max(1, Math.ceil(activeFilteredRows.length / 6));
    const chunks: any[] = [];
    for (let i = 0; i < activeFilteredRows.length; i += chunkSize) {
      const slice = activeFilteredRows.slice(i, i + chunkSize);
      const v1 = slice.reduce((s, r) => s + (Number(r[primaryMeasure]) || 0), 0);
      const v2 = slice.reduce((s, r) => s + (Number(r[secondaryMeasure]) || 0), 0);
      chunks.push({
        period: `Batch ${chunks.length + 1}`,
        [primaryMeasure]: Math.round(v1),
        [secondaryMeasure]: Math.round(v2),
        targetLine: Math.round(avgMeasure1 * 1.05),
      });
    }
    return chunks;
  }, [activeFilteredRows, dateCol, primaryMeasure, secondaryMeasure, avgMeasure1]);

  // Visual 4: Power BI Matrix Table with Inline Data Bars
  const maxTableVal = useMemo(() => {
    return primaryDimData.reduce((max, item) => Math.max(max, (item[primaryMeasure] as number) || 1), 1);
  }, [primaryDimData, primaryMeasure]);

  // Theme Palette Definitions
  const palette = useMemo(() => {
    switch (theme) {
      case 'AZURE':
        return {
          bg: 'bg-[#f3f2f1]',
          cardBg: 'bg-white',
          border: 'border-[#edebe9]',
          primaryColor: '#0078d4',
          accentColor: '#00b294',
          subColor: '#5c2d91',
          dangerColor: '#d13438',
          text: 'text-[#201f1e]',
          textMuted: 'text-[#605e5c]',
          chartColors: ['#0078d4', '#00b294', '#5c2d91', '#d13438', '#ffaa44', '#004e8c'],
        };
      case 'MIDNIGHT':
        return {
          bg: 'bg-[#0f172a]',
          cardBg: 'bg-[#1e293b]',
          border: 'border-[#334155]',
          primaryColor: '#38bdf8',
          accentColor: '#34d399',
          subColor: '#a78bfa',
          dangerColor: '#f87171',
          text: 'text-slate-100',
          textMuted: 'text-slate-400',
          chartColors: ['#38bdf8', '#34d399', '#a78bfa', '#f87171', '#fbbf24', '#818cf8'],
        };
      case 'MINIMAL':
        return {
          bg: 'bg-[#fcfbf9]',
          cardBg: 'bg-white',
          border: 'border-[#1a1a1a]',
          primaryColor: '#1a1a1a',
          accentColor: '#248a3d',
          subColor: '#525252',
          dangerColor: '#b91c1c',
          text: 'text-[#1a1a1a]',
          textMuted: 'text-[#1a1a1a]/60',
          chartColors: ['#1a1a1a', '#248a3d', '#71717a', '#b91c1c', '#d97706', '#3f3f46'],
        };
      case 'CLASSIC':
      default:
        return {
          bg: 'bg-[#f8f7f4]',
          cardBg: 'bg-white',
          border: 'border-[#e2e1de]',
          primaryColor: '#118dff',
          accentColor: '#12239e',
          subColor: '#f2c811',
          dangerColor: '#e044a7',
          text: 'text-[#1a1a1a]',
          textMuted: 'text-[#1a1a1a]/60',
          chartColors: ['#118dff', '#12239e', '#e66c37', '#6b007b', '#e044a7', '#744ec2'],
        };
    }
  }, [theme]);

  // Handle Cross-Filtering
  const handleBarClick = (entry: any) => {
    if (!entry || !entry.name) return;
    if (crossFilter && crossFilter.value === entry.name) {
      setCrossFilter(null);
    } else {
      setCrossFilter({ dimension: primaryDim, value: entry.name });
    }
  };

  const handleDonutClick = (entry: any) => {
    if (!entry || !entry.name) return;
    if (crossFilter && crossFilter.value === entry.name) {
      setCrossFilter(null);
    } else {
      setCrossFilter({ dimension: secondaryDim, value: entry.name });
    }
  };

  return (
    <div className={`space-y-6 ${palette.bg} transition-colors duration-200`}>
      {/* Power BI Top Ribbon Header */}
      <div className={`${palette.cardBg} border ${palette.border} p-5 shadow-xs`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-[#f2c811] text-[#1a1a1a] flex items-center justify-center font-bold text-sm shadow-xs shrink-0">
              PBI
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-mono-space font-bold text-[#118dff]">
                  [ Microsoft Power BI Studio Engine ]
                </span>
                <span className="tag border-[#118dff] text-[#118dff] bg-[#118dff]/10 text-[10px]">
                  Interactive Cross-Filtering Active
                </span>
              </div>
              <h2 className={`font-serif-cormorant text-3xl font-normal ${palette.text} tracking-tight`}>
                Power BI Interactive Canvas Studio
              </h2>
            </div>
          </div>

          {/* Theme Switcher & Power BI Service Embed Button */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center space-x-1 border border-[#1a1a1a] p-1 bg-white">
              <Palette className="w-3.5 h-3.5 text-[#1a1a1a] ml-1.5" />
              <span className="meta text-[#1a1a1a]/60 px-1 uppercase text-[10px]">Theme:</span>
              {(['CLASSIC', 'AZURE', 'MIDNIGHT', 'MINIMAL'] as PbiTheme[]).map((t) => (
                <button
                  key={t}
                  onClick={() => setTheme(t)}
                  className={`px-2 py-0.5 text-[11px] font-mono-space font-bold uppercase transition-all cursor-pointer ${
                    theme === t
                      ? 'bg-[#1a1a1a] text-white shadow-xs'
                      : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <button
              onClick={onOpenEmbedModal}
              className="btn-black flex items-center space-x-1.5 text-xs cursor-pointer"
              title="Open real Power BI live embed or export DAX"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Power BI Service Hub</span>
            </button>
          </div>
        </div>

        {/* Field Well Selector Ribbon (Power BI Format) */}
        <div className="mt-4 pt-2 flex flex-wrap items-center justify-between gap-3 text-xs font-mono-space">
          <div className="flex flex-wrap items-center gap-3">
            {/* Axis / Dimension 1 */}
            <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 border border-[#1a1a1a]">
              <span className="text-[#1a1a1a]/50 uppercase font-bold text-[10px]">X-Axis:</span>
              <select
                aria-label="Select primary dimension"
                value={primaryDim}
                onChange={(e) => {
                  setPrimaryDim(e.target.value);
                  setCrossFilter(null);
                }}
                className="bg-transparent text-[#1a1a1a] font-bold outline-none cursor-pointer uppercase"
              >
                {columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Values / Measure 1 */}
            <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 border border-[#118dff] text-[#118dff]">
              <span className="text-[#118dff]/60 uppercase font-bold text-[10px]">Values 1:</span>
              <select
                aria-label="Select primary measure"
                value={primaryMeasure}
                onChange={(e) => setPrimaryMeasure(e.target.value)}
                className="bg-transparent text-[#118dff] font-bold outline-none cursor-pointer uppercase"
              >
                {potentialMeasures.length > 0
                  ? potentialMeasures.map((c) => (
                      <option key={c} value={c}>
                        SUM({c})
                      </option>
                    ))
                  : columns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
              </select>
            </div>

            {/* Values / Measure 2 */}
            <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 border border-[#12239e] text-[#12239e]">
              <span className="text-[#12239e]/60 uppercase font-bold text-[10px]">Values 2:</span>
              <select
                aria-label="Select secondary measure"
                value={secondaryMeasure}
                onChange={(e) => setSecondaryMeasure(e.target.value)}
                className="bg-transparent text-[#12239e] font-bold outline-none cursor-pointer uppercase"
              >
                {potentialMeasures.length > 0
                  ? potentialMeasures.map((c) => (
                      <option key={c} value={c}>
                        SUM({c})
                      </option>
                    ))
                  : columns.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
              </select>
            </div>

            {/* Legend / Slicer 2 */}
            {slicerOptions.length > 0 && (
              <div className="flex items-center space-x-1.5 bg-white px-2.5 py-1.5 border border-[#1a1a1a]">
                <span className="text-[#1a1a1a]/50 uppercase font-bold text-[10px]">{secondaryDim}:</span>
                <select
                  aria-label="Select secondary filter"
                  value={selectedRegionFilter}
                  onChange={(e) => setSelectedRegionFilter(e.target.value)}
                  className="bg-transparent text-[#1a1a1a] font-bold outline-none cursor-pointer uppercase"
                >
                  <option value="ALL">All {secondaryDim}s</option>
                  {slicerOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Active Cross-Filter Indicator */}
          <div className="flex items-center space-x-2">
            {crossFilter ? (
              <div className="flex items-center space-x-2 bg-[#f2c811]/20 border border-[#f2c811] px-2.5 py-1 text-xs">
                <span className="font-bold text-[#1a1a1a]">
                  Cross-Filter: {crossFilter.dimension} = "{crossFilter.value}"
                </span>
                <button
                  onClick={() => setCrossFilter(null)}
                  className="text-xs bg-[#1a1a1a] text-white px-1.5 py-0.2 hover:bg-black transition-colors cursor-pointer"
                >
                  Clear
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-[#1a1a1a]/60 font-mono-space italic">
                Tip: Click any bar or donut slice to cross-filter all visuals
              </span>
            )}
          </div>
        </div>

        {/* Live DAX Formula Bar */}
        {showDaxBar && (
          <div className="mt-3 p-2.5 bg-[#1a1a1a] text-white font-mono-space text-xs flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center space-x-2 shrink-0">
              <span className="text-[#f2c811] font-bold">[DAX]</span>
              <span className="text-white/80">
                [Total {primaryMeasure}] = SUM('Fact_Transactions'[{primaryMeasure}]) &bull; [Margin %] = DIVIDE(SUM([{secondaryMeasure}]), SUM([{primaryMeasure}]), 0)
              </span>
            </div>
            <span className="tag !py-0 !px-1.5 border-emerald-500 text-emerald-400 bg-emerald-950 text-[10px] shrink-0">
              Active Evaluation
            </span>
          </div>
        )}
      </div>

      {/* Row 1: Power BI Multi-Row KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1 */}
        <div className={`${palette.cardBg} border ${palette.border} p-5 shadow-xs border-l-4 border-l-[#118dff]`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-mono-space uppercase font-bold ${palette.textMuted}`}>
              Total {primaryMeasure}
            </span>
            <span className="meta text-[#118dff] font-bold">PBI CARD</span>
          </div>
          <div className={`font-mono-space text-3xl font-light ${palette.text} mt-2`}>
            ${Math.round(sumMeasure1).toLocaleString()}
          </div>
          <div className="mt-2 text-[10px] font-mono-space text-[#248a3d] flex items-center space-x-1">
            <TrendingUp className="w-3 h-3" />
            <span>Active cross-filtered aggregation</span>
          </div>
        </div>

        {/* KPI 2 */}
        <div className={`${palette.cardBg} border ${palette.border} p-5 shadow-xs border-l-4 border-l-[#12239e]`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-mono-space uppercase font-bold ${palette.textMuted}`}>
              Total {secondaryMeasure}
            </span>
            <span className="meta text-[#12239e] font-bold">NET AGG</span>
          </div>
          <div className={`font-mono-space text-3xl font-light ${palette.text} mt-2`}>
            ${Math.round(sumMeasure2).toLocaleString()}
          </div>
          <div className="mt-2 text-[10px] font-mono-space text-[#1a1a1a]/60">
            Efficiency: <span className="font-bold">{ratioMarginPct.toFixed(1)}% Ratio</span>
          </div>
        </div>

        {/* KPI 3 */}
        <div className={`${palette.cardBg} border ${palette.border} p-5 shadow-xs border-l-4 border-l-[#f2c811]`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-mono-space uppercase font-bold ${palette.textMuted}`}>
              Current Row Volume
            </span>
            <span className="meta text-[#d97706] font-bold">COUNTROWS</span>
          </div>
          <div className={`font-mono-space text-3xl font-light ${palette.text} mt-2`}>
            {totalRows.toLocaleString()}
          </div>
          <div className="mt-2 text-[10px] font-mono-space text-[#248a3d]">
            Rows in the active dataset
          </div>
        </div>

        {/* KPI 4 */}
        <div className={`${palette.cardBg} border ${palette.border} p-5 shadow-xs border-l-4 border-l-[#248a3d]`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-mono-space uppercase font-bold ${palette.textMuted}`}>
              Average Transaction Size
            </span>
            <span className="meta text-[#248a3d] font-bold">AOV DAX</span>
          </div>
          <div className={`font-mono-space text-3xl font-light ${palette.text} mt-2`}>
            ${Math.round(avgMeasure1).toLocaleString()}
          </div>
          <div className="mt-2 text-[10px] font-mono-space text-[#1a1a1a]/60">
            Derived per validated record
          </div>
        </div>
      </div>

      {/* Row 2: Clustered Bar & Line Combo Visual (Primary) + Donut Distribution (Secondary) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Visual 1: Clustered Column & Margin Line */}
        <div className={`lg:col-span-2 ${palette.cardBg} border ${palette.border} p-6 shadow-xs`}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="flex items-center space-x-2">
                <BarChart3 className="w-4 h-4 text-[#118dff]" />
                <span className="text-xs font-mono-space font-bold uppercase text-[#118dff]">
                  Clustered Column &amp; Margin Curve
                </span>
              </div>
              <h3 className={`font-serif-cormorant text-2xl font-normal ${palette.text} mt-0.5`}>
                {primaryDim} vs. {primaryMeasure} &amp; {secondaryMeasure}
              </h3>
            </div>

            <div className="flex items-center space-x-2">
              <span className="tag border-[#118dff] text-[#118dff] bg-[#118dff]/10 text-[10px]">
                Click Bar to Cross-Filter
              </span>
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={primaryDimData}
                margin={{ top: 20, right: 20, left: 0, bottom: 25 }}
                onClick={(e: any) => {
                  if (e && e.activePayload && e.activePayload[0]) {
                    handleBarClick(e.activePayload[0].payload);
                  }
                }}
              >
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis
                  dataKey="name"
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis
                  yAxisId="left"
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#12239e"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  cursor={{ fill: '#f8f7f4', opacity: 0.6 }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#1a1a1a',
                    borderRadius: '0px',
                    fontSize: '11px',
                    fontFamily: 'Space Mono',
                  }}
                  formatter={(val: any, name: any) => [`$${Number(val).toLocaleString()}`, name]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'Space Mono' }} />
                <Bar
                  yAxisId="left"
                  dataKey={primaryMeasure}
                  fill={palette.primaryColor}
                  cursor="pointer"
                >
                  {primaryDimData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={
                        crossFilter && crossFilter.value === entry.name
                          ? '#f2c811'
                          : palette.chartColors[index % palette.chartColors.length]
                      }
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey={secondaryMeasure}
                  stroke={palette.accentColor}
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: palette.accentColor }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Visual 2: Donut Distribution (Secondary Breakdown) */}
        <div className={`${palette.cardBg} border ${palette.border} p-6 shadow-xs flex flex-col justify-between`}>
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
              <div>
                <div className="flex items-center space-x-2">
                  <PieChartIcon className="w-4 h-4 text-[#12239e]" />
                  <span className="text-xs font-mono-space font-bold uppercase text-[#12239e]">
                    Donut Breakdown
                  </span>
                </div>
                <h3 className={`font-serif-cormorant text-2xl font-normal ${palette.text} mt-0.5`}>
                  {secondaryDim} Share
                </h3>
              </div>
              <span className="tag text-[10px] border-[#12239e] text-[#12239e] bg-[#12239e]/10">
                Interactive Slice
              </span>
            </div>

            <div className="h-56 w-full relative">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#1a1a1a',
                      borderRadius: '0px',
                      fontSize: '11px',
                      fontFamily: 'Space Mono',
                    }}
                    formatter={(val: any) => [`$${Number(val).toLocaleString()}`, primaryMeasure]}
                  />
                  <Pie
                    data={donutData}
                    innerRadius={55}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                    onClick={(entry) => handleDonutClick(entry)}
                    cursor="pointer"
                  >
                    {donutData.map((entry, index) => (
                      <Cell
                        key={`donut-cell-${index}`}
                        fill={
                          crossFilter && crossFilter.value === entry.name
                            ? '#f2c811'
                            : palette.chartColors[index % palette.chartColors.length]
                        }
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] font-mono-space text-[#1a1a1a]/50 uppercase">Total Volume</span>
                <span className="text-xs font-mono-space font-bold text-[#1a1a1a]">
                  ${(sumMeasure1 / 1000).toFixed(0)}k
                </span>
              </div>
            </div>
          </div>

          {/* Donut Legend Strip */}
          <div className="space-y-1.5 pt-3 border-t border-[#e2e1de]">
            {donutData.map((d, i) => (
              <div
                key={d.name}
                onClick={() => handleDonutClick(d)}
                className={`flex items-center justify-between text-xs font-mono-space p-1 cursor-pointer transition-colors ${
                  crossFilter && crossFilter.value === d.name ? 'bg-[#f2c811]/30 font-bold' : 'hover:bg-zinc-100'
                }`}
              >
                <div className="flex items-center space-x-2">
                  <span
                    className="w-2.5 h-2.5 inline-block"
                    style={{ backgroundColor: palette.chartColors[i % palette.chartColors.length] }}
                  />
                  <span className="truncate max-w-[120px]">{d.name}</span>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="font-bold">${d.value.toLocaleString()}</span>
                  <span className="text-[10px] text-[#1a1a1a]/50">({d.pct}%)</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Time-Series Area Chart with Target Reference Line & Power BI Matrix Table */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Time-Series Area Chart */}
        <div className={`${palette.cardBg} border ${palette.border} p-6 shadow-xs`}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-[#248a3d]" />
                <span className="text-xs font-mono-space font-bold uppercase text-[#248a3d]">
                  Time Intelligence Trajectory
                </span>
              </div>
              <h3 className={`font-serif-cormorant text-2xl font-normal ${palette.text} mt-0.5`}>
                Temporal Velocity vs. Target Horizon
              </h3>
            </div>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 text-[10px]">
              Target Reference
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timelineData} margin={{ top: 10, right: 15, left: 0, bottom: 20 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis dataKey="period" stroke="#1a1a1a" fontSize={10} fontFamily="Space Mono" />
                <YAxis stroke="#1a1a1a" fontSize={10} fontFamily="Space Mono" tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#1a1a1a',
                    borderRadius: '0px',
                    fontSize: '11px',
                    fontFamily: 'Space Mono',
                  }}
                  formatter={(val: any) => [`$${Number(val).toLocaleString()}`, '']}
                />
                <ReferenceLine
                  y={avgMeasure1 * 1.05}
                  stroke="#b91c1c"
                  strokeDasharray="3 3"
                  label={{ value: 'Target Baseline', fill: '#b91c1c', fontSize: 10, position: 'top' }}
                />
                <Area
                  type="monotone"
                  dataKey={primaryMeasure}
                  stroke={palette.primaryColor}
                  fill={palette.primaryColor}
                  fillOpacity={0.15}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Power BI Matrix Table with Conditional Data Bars */}
        <div className={`${palette.cardBg} border ${palette.border} p-6 shadow-xs`}>
          <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="flex items-center space-x-2">
                <TableIcon className="w-4 h-4 text-[#1a1a1a]" />
                <span className="text-xs font-mono-space font-bold uppercase text-[#1a1a1a]">
                  Power BI Matrix Visual
                </span>
              </div>
              <h3 className={`font-serif-cormorant text-2xl font-normal ${palette.text} mt-0.5`}>
                Conditional Data Bar Matrix
              </h3>
            </div>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4] text-[10px]">
              Hierarchical
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono-space text-xs border border-[#e2e1de]">
              <thead>
                <tr className="bg-[#f8f7f4] border-b border-[#e2e1de] text-[#1a1a1a]/60 text-[10px] uppercase">
                  <th className="p-2.5 border-r border-[#e2e1de]">{primaryDim}</th>
                  <th className="p-2.5 text-right border-r border-[#e2e1de]">{primaryMeasure}</th>
                  <th className="p-2.5 border-r border-[#e2e1de] w-32">Visual Share</th>
                  <th className="p-2.5 text-right">{secondaryMeasure}</th>
                </tr>
              </thead>
              <tbody>
                {primaryDimData.map((row) => {
                  const val1 = row[primaryMeasure] as number;
                  const val2 = row[secondaryMeasure] as number;
                  const barPct = Math.min(100, Math.round((val1 / maxTableVal) * 100));
                  const isSelected = crossFilter && crossFilter.value === row.name;

                  return (
                    <tr
                      key={row.name}
                      onClick={() => handleBarClick(row)}
                      className={`border-b border-[#e2e1de] cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#f2c811]/20 font-bold' : 'hover:bg-[#fcfbf9]'
                      }`}
                    >
                      <td className="p-2.5 border-r border-[#e2e1de] font-bold text-[#1a1a1a]">
                        {row.name}
                      </td>
                      <td className="p-2.5 text-right border-r border-[#e2e1de] text-[#1a1a1a]">
                        ${val1.toLocaleString()}
                      </td>
                      <td className="p-2.5 border-r border-[#e2e1de]">
                        <div className="w-full bg-[#e2e1de] h-2.5 overflow-hidden">
                          <div
                            className="h-full transition-all"
                            style={{ width: `${barPct}%`, backgroundColor: palette.primaryColor }}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-bold text-[#1a1a1a]">
                        ${val2.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-4 pt-3 border-t border-[#e2e1de] flex items-center justify-between text-[11px] font-mono-space text-[#1a1a1a]/60">
            <span>Click any table row to cross-filter</span>
            <span className="font-bold text-[#248a3d]">Live Matrix Synced</span>
          </div>
        </div>
      </div>
    </div>
  );
};
