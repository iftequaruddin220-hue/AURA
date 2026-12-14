import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
} from 'recharts';
import {
  Users,
  MapPin,
  Route,
  SlidersHorizontal,
  RotateCcw,
  Printer,
  Palette,
  X,
  Plane,
  Layers,
  Check,
} from 'lucide-react';
import { DatasetState, RawRow } from '../../types';
import {
  computeInfographicDashboard,
  formatShortAxisTick,
  INFOGRAPHIC_PALETTES,
  InfographicColumnMapping,
  InfographicHeroStyle,
  InfographicPaletteId,
  prettifyColumnName,
  TrendPoint,
} from '../../lib/infographicEngine';
import { InfographicHeroVisual } from './InfographicHeroVisual';

interface InfographicDashboardViewProps {
  dataset: DatasetState;
  filteredRows?: RawRow[];
}

/**
 * Custom smooth cubic-bezier spline trend chart with horizontal multi-stop gradient
 * and crisp direct data labels placed cleanly above/below each curve node.
 */
const GradientSplineTrend: React.FC<{
  points: TrendPoint[];
  gradientStops: [string, string, string, string];
  accentColor: string;
}> = ({ points, gradientStops, accentColor }) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <div className="h-[195px] flex items-center justify-center text-xs text-slate-400">
        No time-series or trend dimension found in active slice
      </div>
    );
  }

  const width = 340;
  const height = 195;
  const padX = 30;
  const padTop = 32;
  const padBottom = 34;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const values = points.map((p) => p.value);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const range = maxV - minV || 1;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * innerW;
    const norm = (p.value - minV) / range;
    const y = padTop + (1 - norm) * innerH;
    return { x, y, point: p };
  });

  // Smooth Catmull-Rom / cubic Bezier path
  let pathD = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)];
    const p1 = coords[i];
    const p2 = coords[i + 1];
    const p3 = coords[Math.min(coords.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(padTop - 8, Math.min(height - padBottom + 4, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(padTop - 8, Math.min(height - padBottom + 4, p2.y - (p3.y - p1.y) / 6));

    pathD += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }

  const gradId = `spline-grad-${accentColor.replace('#', '')}`;

  return (
    <div className="w-full h-[195px] relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={gradientStops[0]} />
            <stop offset="38%" stopColor={gradientStops[1]} />
            <stop offset="72%" stopColor={gradientStops[2]} />
            <stop offset="100%" stopColor={gradientStops[3]} />
          </linearGradient>
        </defs>

        {/* Smooth Gradient Curve */}
        <path
          d={pathD}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Nodes, Direct Value Labels & X-Axis Labels */}
        {coords.map((c, idx) => {
          const isPeak = c.y < padTop + innerH * 0.35;
          const labelY = isPeak ? c.y + 18 : c.y - 10;
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={`${c.point.label}-${idx}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="cursor-pointer"
            >
              <circle
                cx={c.x}
                cy={c.y}
                r={isHovered ? 5.5 : 3}
                fill={isHovered ? accentColor : '#FFFFFF'}
                stroke={accentColor}
                strokeWidth="2"
              />
              <text
                x={c.x}
                y={labelY}
                textAnchor="middle"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="700"
                fontSize="11.5"
                fill="#111827"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {c.point.formattedValue}
              </text>
              <text
                x={c.x}
                y={height - 8}
                textAnchor="middle"
                fontFamily="'Plus Jakarta Sans', sans-serif"
                fontWeight="600"
                fontSize="10.5"
                fill="#374151"
              >
                {c.point.shortLabel.length > 10 ? `${c.point.shortLabel.slice(0, 9)}…` : c.point.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const InfographicDashboardView: React.FC<InfographicDashboardViewProps> = ({
  dataset,
  filteredRows,
}) => {
  const [selectedEntity, setSelectedEntity] = useState<string>('ALL');
  const [filter1Value, setFilter1Value] = useState<string>('ALL');
  const [filter2Value, setFilter2Value] = useState<string>('ALL');
  const [paletteId, setPaletteId] = useState<InfographicPaletteId>('sunset-crimson');
  const [heroOverride, setHeroOverride] = useState<InfographicHeroStyle>('auto');
  const [mappingOverrides, setMappingOverrides] = useState<Partial<InfographicColumnMapping>>({});
  const [showCustomize, setShowCustomize] = useState<boolean>(false);
  const [authorCredit, setAuthorCredit] = useState<string>('AURA Studio');

  // Reset local filter selections cleanly when dataset changes
  const datasetKey = dataset.filename;
  const [lastDatasetKey, setLastDatasetKey] = useState<string>(datasetKey);
  if (datasetKey !== lastDatasetKey) {
    setLastDatasetKey(datasetKey);
    setSelectedEntity('ALL');
    setFilter1Value('ALL');
    setFilter2Value('ALL');
    setMappingOverrides({});
  }

  const palette = INFOGRAPHIC_PALETTES[paletteId];

  const effectiveDataset = useMemo<DatasetState>(() => {
    if (!filteredRows) return dataset;
    return {
      ...dataset,
      cleanedRows: filteredRows,
    };
  }, [dataset, filteredRows]);

  const data = useMemo(() => {
    return computeInfographicDashboard(effectiveDataset, mappingOverrides, {
      selectedEntity,
      filter1Value,
      filter2Value,
    });
  }, [effectiveDataset, mappingOverrides, selectedEntity, filter1Value, filter2Value]);

  const effectiveHeroStyle =
    heroOverride === 'auto' ? data.detectedHeroStyle : heroOverride;

  const hasFilters =
    selectedEntity !== 'ALL' || filter1Value !== 'ALL' || filter2Value !== 'ALL';

  const resetAllFilters = () => {
    setSelectedEntity('ALL');
    setFilter1Value('ALL');
    setFilter2Value('ALL');
  };

  const toggleEntity = (name: string) => {
    setSelectedEntity((prev) => (prev === name ? 'ALL' : name));
  };

  const maxRatingVal = useMemo(() => {
    return Math.max(...data.ratingBars.map((b) => b.value), 1);
  }, [data.ratingBars]);

  // Donut label renderer matching crisp external percentage callouts
  const renderDonutLabel = (props: any) => {
    const { cx, cy, midAngle, outerRadius, name, sharePct } = props;
    if (!sharePct || sharePct < 2) return null;
    const RADIAN = Math.PI / 180;
    const radius = outerRadius + 16;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const shortName = String(name).length > 12 ? `${String(name).slice(0, 11)}…` : String(name);
    return (
      <text
        x={x}
        y={y}
        fill="#1F2937"
        textAnchor={x > cx ? 'start' : 'end'}
        dominantBaseline="central"
        fontSize="10.5"
        fontWeight="700"
        fontFamily="'Plus Jakarta Sans', sans-serif"
      >
        {`${shortName} ${sharePct.toFixed(1)}%`}
      </text>
    );
  };

  return (
    <div
      className="space-y-4"
      style={{ fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" }}
    >
      {/* Clean Studio Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-4">
          {/* Palette Swatch Picker */}
          <div className="flex items-center gap-2">
            <Palette className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-xs font-semibold text-slate-600">Palette</span>
            <div className="flex items-center gap-1.5">
              {(Object.keys(INFOGRAPHIC_PALETTES) as InfographicPaletteId[]).map((pid) => {
                const p = INFOGRAPHIC_PALETTES[pid];
                const active = paletteId === pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    onClick={() => setPaletteId(pid)}
                    title={p.name}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      active ? 'ring-2 ring-offset-2 ring-slate-900 scale-105' : 'hover:scale-105 opacity-85'
                    }`}
                    style={{ background: `linear-gradient(135deg, ${p.accentDark}, ${p.accent})` }}
                  >
                    {active && <Check className="w-3 h-3 text-white" />}
                  </button>
                );
              })}
            </div>
          </div>

          <span className="hidden sm:inline text-slate-300">|</span>

          {/* Hero Visual Mode */}
          <div className="flex items-center gap-2">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <label htmlFor="infographic-hero-select" className="text-xs font-semibold text-slate-600">
              Hero Visual
            </label>
            <select
              id="infographic-hero-select"
              value={heroOverride}
              onChange={(e) => setHeroOverride(e.target.value as InfographicHeroStyle)}
              className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 outline-none cursor-pointer focus:border-slate-400"
            >
              <option value="auto">Auto ({data.detectedHeroStyle})</option>
              <option value="aviation">Aviation Fleet</option>
              <option value="retail">Commerce &amp; Retail</option>
              <option value="finance">Enterprise Finance</option>
              <option value="logistics">Global Logistics</option>
              <option value="saas">SaaS Telemetry</option>
            </select>
          </div>
        </div>

        {/* Right Utility Actions */}
        <div className="flex items-center gap-2">
          {hasFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowCustomize((prev) => !prev)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              showCustomize
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Customize Mapping</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 text-xs font-semibold text-white rounded-lg flex items-center gap-1.5 transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: palette.accent }}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Expandable Field Mapping & Branding Customizer */}
      {showCustomize && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h4 className="text-sm font-bold text-slate-900">Customize Infographic Mapping</h4>
              <p className="text-xs text-slate-500">
                Reassign any dimension or KPI column from {dataset.filename} to update the scorecard live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCustomize(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              aria-label="Close customizer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Primary Entity Slicer</span>
              <select
                value={data.mapping.entityCol}
                onChange={(e) => {
                  setSelectedEntity('ALL');
                  setMappingOverrides((prev) => ({ ...prev, entityCol: e.target.value }));
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                {data.availableCategoricalCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Spotlight KPI</span>
              <select
                value={data.mapping.spotlightMetricCol}
                onChange={(e) =>
                  setMappingOverrides((prev) => ({
                    ...prev,
                    spotlightMetricCol: e.target.value,
                    volumeCol: e.target.value,
                  }))
                }
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                {data.availableNumericCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Ranked Bar Metric</span>
              <select
                value={data.mapping.ratingCol}
                onChange={(e) => setMappingOverrides((prev) => ({ ...prev, ratingCol: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                {data.availableNumericCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Donut Share Metric</span>
              <select
                value={data.mapping.shareCol}
                onChange={(e) => setMappingOverrides((prev) => ({ ...prev, shareCol: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                {data.availableNumericCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Dropdown Slicer 1</span>
              <select
                value={data.mapping.filter1Col}
                onChange={(e) => {
                  setFilter1Value('ALL');
                  setMappingOverrides((prev) => ({ ...prev, filter1Col: e.target.value }));
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                <option value="">None</option>
                {data.availableCategoricalCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Dropdown Slicer 2</span>
              <select
                value={data.mapping.filter2Col}
                onChange={(e) => {
                  setFilter2Value('ALL');
                  setMappingOverrides((prev) => ({ ...prev, filter2Col: e.target.value }));
                }}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                <option value="">None</option>
                {data.availableCategoricalCols.map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Trend Period Column</span>
              <select
                value={data.mapping.dateCol}
                onChange={(e) => setMappingOverrides((prev) => ({ ...prev, dateCol: e.target.value }))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              >
                <option value="">Auto Fallback</option>
                {[...data.availableDateCols, ...data.availableCategoricalCols].map((c) => (
                  <option key={c} value={c}>{prettifyColumnName(c)}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-semibold text-slate-600 block">Author Attribution</span>
              <input
                type="text"
                value={authorCredit}
                onChange={(e) => setAuthorCredit(e.target.value.slice(0, 48))}
                placeholder="Your Name / Team"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 font-medium text-slate-800"
              />
            </label>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MAIN INFOGRAPHIC EXECUTIVE CANVAS                                     */}
      {/* ===================================================================== */}
      <div className="bg-[#F2F3F5] rounded-[26px] border border-slate-200/90 p-5 sm:p-7 lg:p-8 shadow-[0_8px_36px_rgba(15,23,42,0.06)] space-y-6">
        {/* ROW 1: BRAND LOCKUP + ENTITY SEGMENTED SLICER + DROPDOWN SLICERS */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Top-Left Brand Lockup */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-11 h-11 flex items-center justify-center shrink-0">
              <svg viewBox="0 0 48 48" className="w-11 h-11" aria-hidden="true">
                <path
                  d="M4,12 C16,12 26,18 36,34 C25,30 16,25 8,24 C14,20 12,16 4,12 Z"
                  fill={palette.accentDark}
                />
                <path
                  d="M8,22 C18,22 27,27 36,36 C25,34 17,31 12,30 Z"
                  fill={palette.accent}
                />
                <path
                  d="M14,31 C22,31 29,34 36,39 C27,39 21,37 16,35 Z"
                  fill={palette.ramp[2]}
                />
              </svg>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="text-lg sm:text-xl font-extrabold tracking-tight leading-none"
                  style={{ color: palette.accentDark }}
                >
                  {data.brandTitle}
                </div>
                {data.isSyntheticDemo && (
                  <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                    Synthetic Demo Data
                  </span>
                )}
              </div>
              <div className="text-[10px] font-semibold tracking-[0.18em] text-slate-500 mt-1">
                {data.brandSubtitle}
              </div>
            </div>
          </div>

          {/* Center Horizontal Segmented Entity Slicer Strip + Full Entity Selector */}
          {data.allEntities.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <div
                role="tablist"
                aria-label={`Filter by ${prettifyColumnName(data.mapping.entityCol)}`}
                className="flex flex-wrap items-stretch bg-white border border-slate-200/90 rounded-xl p-1 shadow-[0_2px_10px_rgba(15,23,42,0.04)] max-w-full"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedEntity === 'ALL'}
                  onClick={() => setSelectedEntity('ALL')}
                  className={`px-3.5 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedEntity === 'ALL'
                      ? 'text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                  style={selectedEntity === 'ALL' ? { backgroundColor: palette.accent } : undefined}
                >
                  All
                </button>
                {data.entities.map((entity) => {
                  const isActive = selectedEntity === entity;
                  return (
                    <button
                      key={entity}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => toggleEntity(entity)}
                      className={`px-4 py-2 text-xs font-bold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 border-l border-slate-100 first:border-l-0 ${
                        isActive
                          ? 'text-white shadow-xs'
                          : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                      style={isActive ? { backgroundColor: palette.accent } : undefined}
                    >
                      {entity}
                    </button>
                  );
                })}
              </div>

              {data.allEntities.length > data.entities.length && (
                <select
                  aria-label={`Select any ${prettifyColumnName(data.mapping.entityCol)}`}
                  value={selectedEntity}
                  onChange={(e) => setSelectedEntity(e.target.value)}
                  className="bg-white border border-slate-200/90 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                >
                  <option value="ALL">All {data.allEntities.length} entities...</option>
                  {data.allEntities.map((entity) => (
                    <option key={entity} value={entity}>
                      {entity}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          {/* Top-Right Secondary Dropdown Slicers */}
          <div className="flex flex-wrap items-center gap-3 max-w-full">
            {data.mapping.filter1Col && data.filter1Options.length > 0 && (
              <div className="flex items-center gap-2.5 bg-white border border-slate-200/90 rounded-2xl px-3.5 py-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
                <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                  {effectiveHeroStyle === 'aviation' ? (
                    <Plane className="w-3.5 h-3.5 text-slate-700" />
                  ) : (
                    <Route className="w-3.5 h-3.5 text-slate-700" />
                  )}
                </div>
                <div className="min-w-[104px]">
                  <div className="text-[10px] font-semibold text-slate-400 leading-none mb-1">
                    {prettifyColumnName(data.mapping.filter1Col)}
                  </div>
                  <select
                    aria-label={`Filter by ${prettifyColumnName(data.mapping.filter1Col)}`}
                    value={filter1Value}
                    onChange={(e) => setFilter1Value(e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer pr-2"
                  >
                    <option value="ALL">All</option>
                    {data.filter1Options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {data.mapping.filter2Col && data.filter2Options.length > 0 && (
              <div className="flex items-center gap-2.5 bg-white border border-slate-200/90 rounded-2xl px-3.5 py-2 shadow-[0_2px_10px_rgba(15,23,42,0.03)]">
                <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center shrink-0">
                  <MapPin className="w-3.5 h-3.5 text-slate-700" />
                </div>
                <div className="min-w-[104px]">
                  <div className="text-[10px] font-semibold text-slate-400 leading-none mb-1">
                    {prettifyColumnName(data.mapping.filter2Col)}
                  </div>
                  <select
                    aria-label={`Filter by ${prettifyColumnName(data.mapping.filter2Col)}`}
                    value={filter2Value}
                    onChange={(e) => setFilter2Value(e.target.value)}
                    className="w-full bg-transparent text-xs font-bold text-slate-800 outline-none cursor-pointer pr-2"
                  >
                    <option value="ALL">All</option>
                    {data.filter2Options.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ROW 2: EDITORIAL HEADLINE + SPOTLIGHT CARD (LEFT) & HERO VISUAL WITH CALLOUTS (RIGHT) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Left 4 Columns: Headline + Active Entity Spotlight Card */}
          <div className="lg:col-span-4 space-y-5">
            <div>
              <h2
                className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#1A1A1A] leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                <span className="block">{data.headlinePrefix}</span>
                <span>{data.headlinePrimary} </span>
                <span style={{ color: palette.accent }}>{data.headlineAccent}</span>
              </h2>
              <p className="text-sm text-slate-500 mt-2.5 leading-relaxed max-w-sm">
                {data.description}
              </p>
            </div>

            {/* Active Entity Spotlight Card */}
            <div className="bg-white rounded-2xl overflow-hidden shadow-[0_6px_24px_rgba(15,23,42,0.06)] border border-slate-200/70 max-w-[300px]">
              <div
                className="px-4 py-3 flex items-center justify-between"
                style={{ backgroundColor: palette.accent }}
              >
                <span className="text-base font-bold text-white truncate">
                  {selectedEntity === 'ALL'
                    ? `All ${prettifyColumnName(data.mapping.entityCol || 'Records')}s`
                    : selectedEntity}
                </span>
                {selectedEntity !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setSelectedEntity('ALL')}
                    className="text-white/80 hover:text-white p-0.5 rounded cursor-pointer"
                    title="Show all"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="p-4 flex items-center gap-3.5">
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: palette.accentSoft }}
                >
                  <Users className="w-5 h-5" style={{ color: palette.accent }} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-500 truncate">
                    {data.spotlightLabel}
                  </div>
                  <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 tabular-nums tracking-tight leading-tight mt-0.5">
                    {data.spotlightFormatted}
                  </div>
                </div>
              </div>
            </div>

            {/* Quiet Attribution & Active Slice Footnote */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-1">
              <span className="font-semibold text-slate-700">Prepared by {authorCredit || 'AURA Studio'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {data.activeRowCount.toLocaleString()} of {data.totalRowCount.toLocaleString()} records
              </span>
              {data.currencyNotice && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-400">{data.currencyNotice}</span>
                </>
              )}
            </div>
          </div>

          {/* Right 8 Columns: Centerpiece Visual + 4 Leader-Line KPI Callouts */}
          <div className="lg:col-span-8">
            <InfographicHeroVisual
              heroStyle={effectiveHeroStyle}
              palette={palette}
              selectedEntity={selectedEntity}
              callouts={data.callouts}
            />
          </div>
        </div>

        {/* ROW 3: BOTTOM 4-CHART EXECUTIVE ANALYTICAL STRIP */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 pt-1">
          {/* CARD 1: Ranked Horizontal Heat-Gradient Bars */}
          <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] border border-slate-200/70 flex flex-col justify-between">
            <div className="mb-4">
              <h3 className="text-base font-bold text-slate-900 leading-tight">{data.ratingTitle}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{data.ratingSubtitle}</p>
            </div>

            <div className="space-y-2.5 flex-1 flex flex-col justify-center">
              {data.ratingBars.map((bar, idx) => {
                const widthPct = Math.max(24, Math.min(100, (bar.value / maxRatingVal) * 100));
                const fillColor = palette.ramp[idx % palette.ramp.length];
                const isDimmed = selectedEntity !== 'ALL' && selectedEntity !== bar.name;
                return (
                  <button
                    key={bar.name}
                    type="button"
                    onClick={() => toggleEntity(bar.name)}
                    className={`w-full flex items-center gap-3 text-left group cursor-pointer transition-opacity ${
                      isDimmed ? 'opacity-40 hover:opacity-80' : 'opacity-100'
                    }`}
                  >
                    <span className="w-16 text-xs font-semibold text-slate-700 truncate shrink-0">
                      {bar.name}
                    </span>
                    <div className="flex-1 h-8 bg-slate-50 rounded-md overflow-hidden flex items-center">
                      <div
                        className="h-full rounded-md flex items-center justify-center transition-all duration-300 group-hover:brightness-95"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: fillColor,
                        }}
                      >
                        <span className="text-xs font-bold text-white tabular-nums px-2">
                          {bar.formattedValue}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* CARD 2: Smooth Gradient Spline Trend */}
          <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] border border-slate-200/70 flex flex-col justify-between">
            <div className="mb-2">
              <h3 className="text-base font-bold text-slate-900 leading-tight">{data.trendTitle}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{data.trendSubtitle}</p>
            </div>

            <GradientSplineTrend
              points={data.trendPoints}
              gradientStops={palette.trendStops}
              accentColor={palette.accent}
            />
          </div>

          {/* CARD 3: Ranked Vertical Column Chart */}
          <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] border border-slate-200/70 flex flex-col justify-between">
            <div className="mb-3">
              <h3 className="text-base font-bold text-slate-900 leading-tight">{data.volumeTitle}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{data.volumeSubtitle}</p>
            </div>

            <div className="w-full h-[195px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.volumeBars}
                  margin={{ top: 8, right: 6, left: -22, bottom: 2 }}
                  barCategoryGap="24%"
                >
                  <XAxis
                    dataKey="name"
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    tick={{ fontSize: 10.5, fontWeight: 700, fill: '#1F2937' }}
                    tickFormatter={(v) => (String(v).length > 9 ? `${String(v).slice(0, 8)}…` : String(v))}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10.5, fontWeight: 700, fill: '#374151' }}
                    tickFormatter={formatShortAxisTick}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(15,23,42,0.04)' }}
                    contentStyle={{
                      borderRadius: '12px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                      fontSize: '12px',
                      fontWeight: 600,
                    }}
                    formatter={(value: any) => [
                      Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }),
                      prettifyColumnName(data.mapping.volumeCol || 'Total'),
                    ]}
                  />
                  <Bar
                    dataKey="value"
                    radius={[5, 5, 0, 0]}
                    onClick={(entry: any) => entry?.name && toggleEntity(entry.name)}
                    className="cursor-pointer"
                  >
                    {data.volumeBars.map((entry, idx) => {
                      const isDimmed = selectedEntity !== 'ALL' && selectedEntity !== entry.name;
                      return (
                        <Cell
                          key={entry.name}
                          fill={palette.ramp[idx % palette.ramp.length]}
                          fillOpacity={isDimmed ? 0.35 : 1}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* CARD 4: Center-Total Ring Donut Breakdown */}
          <div className="bg-white rounded-2xl p-5 shadow-[0_4px_20px_rgba(15,23,42,0.04)] border border-slate-200/70 flex flex-col justify-between">
            <div className="mb-1">
              <h3 className="text-base font-bold text-slate-900 leading-tight">{data.shareTitle}</h3>
              <p className="text-xs text-slate-400 mt-0.5">{data.shareSubtitle}</p>
            </div>

            <div className="w-full h-[205px] relative">
              {data.shareUnavailableReason ? (
                <div className="h-full flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 text-center">
                  <span className="text-xs font-bold text-slate-700 mb-1">Share Breakdown Unavailable</span>
                  <span className="text-[11px] text-slate-500 leading-relaxed">{data.shareUnavailableReason}</span>
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.shareSlices}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="52%"
                        innerRadius={44}
                        outerRadius={66}
                        paddingAngle={2}
                        stroke="#FFFFFF"
                        strokeWidth={2}
                        label={renderDonutLabel}
                        labelLine={{ stroke: '#CBD5E1', strokeWidth: 1 }}
                        onClick={(entry: any) => {
                          const sliceName = String(entry?.name || '');
                          if (sliceName && !sliceName.startsWith('Other (')) {
                            toggleEntity(sliceName);
                          }
                        }}
                        className="cursor-pointer"
                      >
                        {data.shareSlices.map((entry, idx) => {
                          const isDimmed = selectedEntity !== 'ALL' && selectedEntity !== entry.name;
                          return (
                            <Cell
                              key={entry.name}
                              fill={palette.ramp[idx % palette.ramp.length]}
                              fillOpacity={isDimmed ? 0.35 : 1}
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          borderRadius: '12px',
                          border: '1px solid #E2E8F0',
                          boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
                          fontSize: '12px',
                          fontWeight: 600,
                        }}
                        formatter={(value: any, name: any, props: any) => [
                          props?.payload?.sharePct !== undefined
                            ? `${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })} (${props.payload.sharePct.toFixed(2)}%)`
                            : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }),
                          name,
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  {/* Center Grand Total */}
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none pt-1">
                    <span className="text-lg font-extrabold text-slate-900 tabular-nums tracking-tight">
                      {data.shareTotalFormatted}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
