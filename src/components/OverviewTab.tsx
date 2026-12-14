import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Database,
  Download,
  FileSpreadsheet,
  GitMerge,
  Layers3,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  Cell,
  CartesianGrid,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DatasetState, ActiveTab, MetricKPI, RawRow } from '../types';
import { parseDateDeterministic, formatMonthKey } from '../lib/calendarEngine';
import { parseInternationalNumber } from '../lib/numberParser';

/**
 * AURA clean bento-style overview.
 *
 * Drop-in replacement for src/components/OverviewTab.tsx.
 * Preserves the OverviewTab props so App.tsx does not need to change.
 * Every chart and summary below is calculated from the supplied DatasetState;
 * this component does not inject sample business metrics or pretend integrations exist.
 */
interface OverviewTabProps {
  dataset: DatasetState;
  datasets?: DatasetState[];
  onSelectDataset?: (filename: string) => void;
  onOpenMergeModal?: () => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenExport: () => void;
  onDeleteDuplicates?: (mode?: 'exact' | 'primaryKey', keyColumn?: string) => void;
}

type ChartPoint = { label: string; value: number; count: number };
type DonutPoint = { name: string; value: number; color: string };

const PALETTE = ['#6d28d9', '#db2777', '#2563eb', '#84cc16', '#0d9488', '#f59e0b'];
const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: '#e11d48',
  WARNING: '#f59e0b',
  INFO: '#64748b',
};

const numberValue = (value: unknown): number | null => {
  const parsed = parseInternationalNumber(value);
  return parsed.isValid ? parsed.value : null;
};

const clamp = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

const compactNumber = (value: number): string =>
  new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

const plainNumber = (value: number): string =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);

const percent = (value: number): string => `${value.toFixed(1)}%`;

const truncateAxisLabel = (value: unknown, maxLen = 13): string => {
  const str = String(value ?? '');
  return str.length > maxLen ? `${str.slice(0, maxLen - 1)}…` : str;
};

const formatTooltipValue = (
  value: number | string | ReadonlyArray<number | string> | undefined,
  label: string
): [string, string] => {
  const numeric = Array.isArray(value) ? Number(value[0]) : Number(value);
  return [Number.isFinite(numeric) ? plainNumber(numeric) : '—', label];
};

function Sparkline({ values, color = '#7c3aed' }: { values?: number[]; color?: string }) {
  if (!values || values.length < 2) return <div className="h-8" aria-hidden="true" />;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 100;
      const y = 28 - ((value - min) / span) * 24;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <svg viewBox="0 0 100 32" className="h-8 w-24 shrink-0 overflow-visible" role="img" aria-label="Metric trend sparkline">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Card({
  children,
  className = '',
  title,
  subtitle,
  action,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-[26px] border border-white bg-white p-5 shadow-[0_10px_34px_rgba(25,20,45,0.045)] sm:p-6 ${className}`}>
      {(title || subtitle || action) && (
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="text-[15px] font-semibold tracking-[-0.025em] text-[#191821]">{title}</h2>}
            {subtitle && <p className="mt-1 text-xs leading-relaxed text-[#8b8995]">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[190px] items-center justify-center rounded-2xl border border-dashed border-[#e8e6ed] bg-[#faf9fc] px-5 text-center text-xs leading-relaxed text-[#9793a2]">
      {message}
    </div>
  );
}

function buildMonthlyTrend(rows: RawRow[], dateColumn: string | undefined, metricColumn: string): ChartPoint[] {
  if (!dateColumn || !metricColumn) return [];
  const totals = new Map<string, { value: number; count: number; validCount: number }>();
  for (const row of rows) {
    const date = parseDateDeterministic(row[dateColumn]);
    const value = numberValue(row[metricColumn]);
    if (!date || value === null) continue;
    const key = formatMonthKey(date);
    const current = totals.get(key) || { value: 0, count: 0, validCount: 0 };
    current.value += value;
    current.count += 1;
    current.validCount += 1;
    totals.set(key, current);
  }
  const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return [...totals.entries()]
    .filter(([, item]) => item.validCount > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([key, item]) => {
      const [year, month] = key.split('-').map(Number);
      const monthLabel = MONTH_SHORT[(month - 1) % 12] || String(month);
      return { label: `${monthLabel} '${String(year).slice(-2)}`, value: item.value, count: item.count };
    });
}

function buildSegmentData(rows: RawRow[], dimensionColumn: string | undefined, metricColumn: string): ChartPoint[] {
  if (!dimensionColumn || !metricColumn) return [];
  const totals = new Map<string, { value: number; count: number; validCount: number }>();
  for (const row of rows) {
    const rawLabel = row[dimensionColumn];
    const label = rawLabel === null || rawLabel === undefined || String(rawLabel).trim() === ''
      ? 'Unassigned'
      : String(typeof rawLabel === 'number' && Object.is(rawLabel, -0) ? 0 : rawLabel).trim();
    const current = totals.get(label) || { value: 0, count: 0, validCount: 0 };
    const value = numberValue(row[metricColumn]);
    if (value !== null) {
      current.value += value;
      current.validCount += 1;
    }
    current.count += 1;
    totals.set(label, current);
  }
  return [...totals.entries()]
    .filter(([, item]) => item.validCount > 0)
    .map(([label, item]) => ({ label, value: item.value, count: item.count }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
}

function getHealthPercent(dataset: DatasetState): number {
  const nullRate = Number(dataset.qualityReport?.overallNullPct);
  return Number.isFinite(nullRate) ? clamp(100 - nullRate) : 0;
}

function formatKpi(kpi: MetricKPI): string {
  if (kpi.formattedValue) return kpi.formattedValue;
  return plainNumber(kpi.value);
}

function KpiCard({ kpi, index }: { kpi: MetricKPI; index: number }) {
  const colors = ['#6d28d9', '#db2777', '#2563eb', '#0d9488'];
  const positive = kpi.trendDirection === 'up';
  const negative = kpi.trendDirection === 'down';
  return (
    <div className="min-w-0 rounded-[24px] bg-white p-5 shadow-[0_8px_26px_rgba(25,20,45,0.04)] sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-medium text-[#858291]">{kpi.name}</p>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: colors[index % colors.length] }} />
      </div>
      <div className="mt-3 flex items-end justify-between gap-3">
        <p className="min-w-0 truncate text-[clamp(1.5rem,2.5vw,2rem)] font-semibold tracking-[-0.055em] text-[#191821]" title={formatKpi(kpi)}>
          {formatKpi(kpi)}
        </p>
        <Sparkline values={kpi.sparkline} color={colors[index % colors.length]} />
      </div>
      <div className="mt-3 flex min-h-5 items-center gap-1.5 text-[11px]">
        {kpi.periodChangePct !== undefined && kpi.periodChangePct !== null && Number.isFinite(kpi.periodChangePct) ? (
          <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 font-semibold ${positive ? 'bg-[#eff9e9] text-[#4b8b27]' : negative ? 'bg-[#fff0f2] text-[#c43d5d]' : 'bg-[#f2f1f5] text-[#777482]'}`}>
            {positive ? <ArrowUpRight className="h-3 w-3" /> : negative ? <ArrowDownRight className="h-3 w-3" /> : null}
            {Math.abs(kpi.periodChangePct).toFixed(1)}%
          </span>
        ) : kpi.analyticalStatus === 'UNDEFINED_ZERO_BASELINE' ? (
          <span className="shrink-0 text-[#a19eaa]">Baseline is 0 (% N/A)</span>
        ) : (
          <span className="shrink-0 text-[#a19eaa]">Calculated from this dataset</span>
        )}
        <span className="truncate text-[#a19eaa]">{kpi.description}</span>
      </div>
    </div>
  );
}

function SummaryCard({ title, value, note, icon, accent }: {
  title: string;
  value: string;
  note: string;
  icon: React.ReactNode;
  accent: string;
}) {
  return (
    <div className="min-w-0 rounded-[24px] bg-white p-5 shadow-[0_8px_26px_rgba(25,20,45,0.04)] sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-xs font-medium text-[#858291]">{title}</p>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${accent}15`, color: accent }}>{icon}</span>
      </div>
      <p className="mt-4 truncate text-3xl font-semibold tracking-[-0.055em] text-[#191821]">{value}</p>
      <p className="mt-1 truncate text-[11px] text-[#a19eaa]">{note}</p>
    </div>
  );
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  dataset,
  datasets = [],
  onSelectDataset,
  onOpenMergeModal,
  onNavigateTab,
  onOpenExport,
  onDeleteDuplicates,
}) => {
  const numericColumns = useMemo(
    () => dataset.columnProfiles.filter((column) => column.inferredType === 'number'),
    [dataset.columnProfiles]
  );
  const dateColumn = useMemo(
    () => dataset.columnProfiles.find((column) => column.inferredType === 'date' || column.semanticCategory === 'DATE')?.name,
    [dataset.columnProfiles]
  );
  const dimensionColumn = useMemo(
    () => dataset.columnProfiles.find((column) => column.inferredType === 'string' && column.cardinality !== 'HIGH')?.name
      || dataset.columnProfiles.find((column) => column.inferredType === 'string')?.name,
    [dataset.columnProfiles]
  );
  const preferredMetric = useMemo(
    () => numericColumns.find((column) => /revenue|sales|amount|profit|value|cost/i.test(column.name))?.name || numericColumns[0]?.name || '',
    [numericColumns]
  );
  const [metricColumn, setMetricColumn] = useState(preferredMetric);

  useEffect(() => {
    setMetricColumn(preferredMetric);
  }, [dataset.id, dataset.filename, preferredMetric]);

  const trendData = useMemo(
    () => buildMonthlyTrend(dataset.cleanedRows, dateColumn, metricColumn),
    [dataset.cleanedRows, dateColumn, metricColumn]
  );
  const segmentData = useMemo(
    () => buildSegmentData(dataset.cleanedRows, dimensionColumn, metricColumn),
    [dataset.cleanedRows, dimensionColumn, metricColumn]
  );

  const quality = dataset.qualityReport;
  const completeness = getHealthPercent(dataset);
  const criticalCount = dataset.qualityIssues.filter((issue) => issue.severity === 'CRITICAL').length;
  const warningCount = dataset.qualityIssues.filter((issue) => issue.severity === 'WARNING').length;
  const infoCount = dataset.qualityIssues.filter((issue) => issue.severity === 'INFO').length;
  const hasNegativeSegment = segmentData.some((item) => item.value < 0);
  const segmentTotal = segmentData.reduce((sum, item) => sum + item.value, 0);
  const segmentDonut = !hasNegativeSegment && segmentTotal > 0
    ? segmentData
        .filter((item) => item.value > 0)
        .map((item, index) => ({
          name: item.label,
          value: item.value,
          color: PALETTE[index % PALETTE.length],
        }))
    : [];
  const isSyntheticDemo = Boolean(dataset.isSyntheticDemo || /synthetic_demo/i.test(dataset.filename));

  const typeCounts = dataset.columnProfiles.reduce<Record<string, number>>((counts, column) => {
    counts[column.inferredType] = (counts[column.inferredType] || 0) + 1;
    return counts;
  }, {});
  const typeData: DonutPoint[] = Object.entries(typeCounts).map(([name, value], index) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value,
    color: PALETTE[index % PALETTE.length],
  }));

  const duplicateCount = quality.duplicateRowCount + quality.duplicateIdsCount;
  const kpiCards = dataset.kpis.slice(0, 4);
  const fallbackCards = [
    { title: 'Rows analysed', value: compactNumber(dataset.cleanedRows.length), note: 'Records in the active dataset', icon: <Database className="h-4 w-4" />, accent: '#6d28d9' },
    { title: 'Fields detected', value: String(dataset.columnProfiles.length), note: 'Columns profiled by AURA', icon: <Layers3 className="h-4 w-4" />, accent: '#2563eb' },
    { title: 'Completeness', value: percent(completeness), note: `${percent(Number(quality.overallNullPct) || 0)} missing cells`, icon: <ShieldCheck className="h-4 w-4" />, accent: '#0d9488' },
    { title: 'Quality findings', value: String(dataset.qualityIssues.length), note: 'Issues identified in the audit', icon: <Activity className="h-4 w-4" />, accent: '#db2777' },
  ];

  const issueSummary = dataset.qualityIssues.slice(0, 4);
  const profileSummary = dataset.columnProfiles.slice(0, 6);
  const hasDatasetRows = dataset.cleanedRows.length > 0;
  const metricLabel = numericColumns.find((column) => column.name === metricColumn)?.name || metricColumn;

  return (
    <div className="min-h-[calc(100vh-110px)] -mx-4 -my-5 bg-[#f2f2f5] px-4 py-6 lg:-mx-6 lg:px-6">
      <div className="mx-auto max-w-[1540px] space-y-6">
        {/* Page heading and actions */}
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div className="min-w-0">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.13em] text-[#817d90]">
              <span className="h-2 w-2 rounded-full bg-[#84cc16]" /> AURA workspace
            </div>
            <h1 className="text-3xl font-semibold tracking-[-0.055em] text-[#191821] sm:text-[2.4rem]">Your data, at a glance.</h1>
            <p className="mt-2 max-w-2xl text-sm text-[#858291]">
              A clear view of your dataset, performance metrics, and data quality. All figures are derived from the active dataset.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {datasets.length > 1 && (
              <label className="flex h-10 items-center gap-2 rounded-full border border-[#e7e5ec] bg-white px-4 text-xs font-medium text-[#514d5e] shadow-sm">
                <FileSpreadsheet className="h-4 w-4 shrink-0 text-[#817d90]" />
                <select
                  value={dataset.filename}
                  onChange={(event) => onSelectDataset?.(event.target.value)}
                  className="max-w-[190px] bg-transparent outline-none"
                  aria-label="Select active dataset"
                >
                  {datasets.map((item) => <option key={item.id || item.filename} value={item.filename}>{item.filename}</option>)}
                </select>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#aaa6b2]" />
              </label>
            )}
            {onOpenMergeModal && datasets.length > 1 && (
              <button type="button" onClick={onOpenMergeModal} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-[#e7e5ec] bg-white px-4 text-xs font-semibold text-[#514d5e] transition hover:bg-[#faf9fc]">
                <GitMerge className="h-3.5 w-3.5" /> Merge
              </button>
            )}
            <button type="button" onClick={onOpenExport} className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#201b2d] px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-[#352b48]">
              <Download className="h-3.5 w-3.5" /> Export
            </button>
          </div>
        </div>

        {/* Dataset identity strip */}
        <div className="flex flex-col justify-between gap-3 rounded-[22px] border border-white/80 bg-white/75 px-5 py-4 shadow-[0_6px_24px_rgba(25,20,45,0.025)] sm:flex-row sm:items-center">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#f0eaff] text-[#6d28d9]"><FileSpreadsheet className="h-5 w-5" /></div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[#282432]" title={dataset.filename}>{dataset.filename}</p>
              <p className="mt-0.5 truncate text-[11px] text-[#9692a0]">{dataset.domain.inferredDomain} · {dataset.cleanedRows.length.toLocaleString()} rows · {dataset.columnProfiles.length} fields</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            {isSyntheticDemo && (
              <span className="rounded-full border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-1.5 font-semibold text-[#B45309]">
                Synthetic Demo Data
              </span>
            )}
            <span className="rounded-full bg-[#f1f0f5] px-3 py-1.5 text-[#6e6a78]">{dataset.fileType}</span>
            <span className="rounded-full bg-[#eff9e9] px-3 py-1.5 font-semibold text-[#548b31]">{quality.healthScore || 'Not scored'}</span>
            <button type="button" onClick={() => onNavigateTab('quality')} className="inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1.5 font-semibold text-[#6d28d9] transition hover:bg-[#f3edff]">
              View quality report <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        </div>

        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {kpiCards.map((kpi, index) => <KpiCard key={kpi.id} kpi={kpi} index={index} />)}
          {kpiCards.length === 0 && fallbackCards.map((card) => (
            <SummaryCard key={card.title} {...card} />
          ))}
          {kpiCards.length > 0 && kpiCards.length < 4 && fallbackCards.slice(0, 4 - kpiCards.length).map((card) => (
            <SummaryCard key={card.title} {...card} />
          ))}
        </div>

        {/* Bento chart grid */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <Card
            className="xl:col-span-7"
            title="Performance over time"
            subtitle={dateColumn ? `Monthly ${metricLabel} across the latest available periods` : `Leading ${dimensionColumn || 'category'} groups by ${metricLabel || 'measure'}`}
            action={numericColumns.length > 0 ? (
              <label className="flex h-9 max-w-[180px] shrink-0 items-center gap-2 rounded-full bg-[#f5f4f8] px-3 text-[11px] text-[#777382]">
                <span className="whitespace-nowrap">Measure</span>
                <select value={metricColumn} onChange={(event) => setMetricColumn(event.target.value)} className="min-w-0 bg-transparent font-semibold text-[#353141] outline-none" aria-label="Choose chart measure">
                  {numericColumns.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
            ) : null}
          >
            <div className="h-[270px] w-full">
              {dateColumn && trendData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                    <defs>
                      <linearGradient id="auraTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#8b5cf6" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0.015} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke="#eeecf2" strokeDasharray="4 5" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#a19eaa', fontSize: 11 }} dy={10} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#a19eaa', fontSize: 10 }} tickFormatter={compactNumber} />
                    <Tooltip formatter={(value) => formatTooltipValue(value, metricLabel)} contentStyle={{ border: '1px solid #eeecf2', borderRadius: 14, boxShadow: '0 10px 30px rgba(25,20,45,.08)', fontSize: 12 }} />
                    <Area type="monotone" dataKey="value" stroke="#7c3aed" strokeWidth={3} fill="url(#auraTrendFill)" activeDot={{ r: 5, fill: '#7c3aed', stroke: '#fff', strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : !dateColumn && segmentData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={segmentData.slice(0, 8)} margin={{ top: 8, right: 8, left: -18, bottom: 8 }}>
                    <CartesianGrid vertical={false} stroke="#eeecf2" strokeDasharray="4 5" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#a19eaa', fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={44} tickFormatter={(v) => truncateAxisLabel(v, 14)} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fill: '#a19eaa', fontSize: 10 }} tickFormatter={compactNumber} />
                    <Tooltip formatter={(value) => formatTooltipValue(value, metricLabel)} contentStyle={{ border: '1px solid #eeecf2', borderRadius: 14, fontSize: 12 }} />
                    <Bar dataKey="value" fill="#7c3aed" radius={[8, 8, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <EmptyChart message={!hasDatasetRows ? 'Upload a dataset to see a performance chart.' : !metricColumn ? 'No numeric measure was detected in this dataset.' : 'A usable date or segment and numeric measure are needed to build this chart.'} />
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#f0eef4] pt-4 text-[11px] text-[#9692a0]">
              <span>{dateColumn ? `${trendData.reduce((sum, point) => sum + point.count, 0).toLocaleString()} dated records included` : `${segmentData.length} leading segments shown`}</span>
              <button type="button" onClick={() => onNavigateTab('dashboard')} className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#6d28d9] hover:underline">Open dashboard <ArrowRight className="h-3 w-3" /></button>
            </div>
          </Card>

          <Card className="xl:col-span-5" title="Data completeness" subtitle="Share of populated cells in the active dataset">
            <div className="flex min-h-[270px] flex-col items-center justify-center">
              <div className="relative flex h-[178px] w-[178px] items-center justify-center">
                <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90" role="img" aria-label={`Data completeness ${completeness.toFixed(1)} percent`}>
                  <circle cx="90" cy="90" r="72" fill="none" stroke="#f0edf5" strokeWidth="15" />
                  <circle cx="90" cy="90" r="72" fill="none" stroke="#7c3aed" strokeWidth="15" strokeLinecap="round" strokeDasharray={`${(completeness / 100) * 452.4} 452.4`} />
                  <circle cx="90" cy="90" r="53" fill="none" stroke="#f7f5fa" strokeWidth="1" />
                </svg>
                <div className="absolute text-center">
                  <p className="text-[2.6rem] font-semibold tracking-[-0.07em] text-[#201b2d]">{Math.round(completeness)}%</p>
                  <p className="text-[11px] text-[#9894a2]">complete</p>
                </div>
              </div>
              <div className="mt-4 grid w-full grid-cols-3 gap-2 text-center">
                <div className="rounded-2xl bg-[#f8f6fc] px-2 py-3"><p className="text-lg font-semibold text-[#201b2d]">{criticalCount}</p><p className="text-[10px] text-[#9692a0]">Critical</p></div>
                <div className="rounded-2xl bg-[#fff8ec] px-2 py-3"><p className="text-lg font-semibold text-[#201b2d]">{warningCount}</p><p className="text-[10px] text-[#9692a0]">Warnings</p></div>
                <div className="rounded-2xl bg-[#f1f3f8] px-2 py-3"><p className="text-lg font-semibold text-[#201b2d]">{infoCount}</p><p className="text-[10px] text-[#9692a0]">Info</p></div>
              </div>
            </div>
          </Card>

          <Card className="xl:col-span-4" title="Segment contribution" subtitle={dimensionColumn ? `Top groups by ${metricLabel}` : 'No categorical field detected'}>
            {segmentDonut.length > 0 && segmentTotal > 0 ? (
              <>
                <div className="relative h-[190px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={segmentDonut} dataKey="value" nameKey="name" innerRadius={57} outerRadius={80} paddingAngle={3} stroke="none">
                        {segmentDonut.map((entry) => <Cell key={entry.name} fill={entry.color} />)}
                      </Pie>
                      <Tooltip formatter={(value) => formatTooltipValue(value, metricLabel)} contentStyle={{ border: '1px solid #eeecf2', borderRadius: 12, fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-2xl font-semibold tracking-[-0.05em] text-[#201b2d]">{segmentData.length}</span>
                    <span className="text-[10px] text-[#9692a0]">segments</span>
                  </div>
                </div>
                <div className="mt-1 space-y-2">
                  {segmentDonut.slice(0, 4).map((item) => (
                    <div key={item.name} className="flex items-center justify-between gap-3 text-[11px]">
                      <span className="flex min-w-0 items-center gap-2 text-[#777382]"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><span className="truncate">{item.name}</span></span>
                      <span className="shrink-0 font-semibold text-[#353141]">{segmentTotal > 0 ? percent((item.value / segmentTotal) * 100) : '—'}</span>
                    </div>
                  ))}
                </div>
              </>
            ) : <EmptyChart message={hasNegativeSegment ? "Part-to-whole donut chart is unavailable when segments contain negative values. See 'Top performing groups' instead." : 'A categorical field and numeric measure with positive total are required for contribution analysis.'} />}
          </Card>

          <Card className="xl:col-span-4" title="Top performing groups" subtitle={dimensionColumn ? `${dimensionColumn} ranked by ${metricLabel}` : 'Categorical breakdown unavailable'}>
            {segmentData.length > 0 ? (
              <div className="h-[260px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={segmentData.slice(0, 6)} layout="vertical" margin={{ top: 2, right: 12, left: 4, bottom: 2 }}>
                    <CartesianGrid horizontal={false} stroke="#f0eef4" />
                    <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#a19eaa', fontSize: 10 }} tickFormatter={compactNumber} />
                    <YAxis type="category" dataKey="label" width={86} axisLine={false} tickLine={false} tick={{ fill: '#797584', fontSize: 10 }} tickFormatter={(v) => truncateAxisLabel(v, 12)} />
                    <Tooltip formatter={(value) => formatTooltipValue(value, metricLabel)} contentStyle={{ border: '1px solid #eeecf2', borderRadius: 12, fontSize: 11 }} />
                    <Bar dataKey="value" radius={[0, 8, 8, 0]}>
                      {segmentData.slice(0, 6).map((entry, index) => <Cell key={entry.label} fill={PALETTE[index % PALETTE.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : <EmptyChart message="No segment data available yet." />}
            <div className="mt-3 border-t border-[#f0eef4] pt-3 text-[11px] text-[#9692a0]">
              {segmentData.reduce((sum, point) => sum + point.count, 0).toLocaleString()} records across the displayed groups
            </div>
          </Card>

          <Card className="xl:col-span-4" title="Column profile" subtitle="Detected field types in this dataset">
            {typeData.length > 0 ? (
              <>
                <div className="flex flex-wrap items-center gap-4 sm:flex-nowrap">
                  <div className="mx-auto h-[150px] w-[150px] shrink-0 sm:mx-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie data={typeData} dataKey="value" nameKey="name" innerRadius={42} outerRadius={65} paddingAngle={3} stroke="none">
                          {typeData.map((item) => <Cell key={item.name} fill={item.color} />)}
                        </Pie>
                        <Tooltip contentStyle={{ border: '1px solid #eeecf2', borderRadius: 12, fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    {typeData.map((item) => (
                      <div key={item.name} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="flex min-w-0 items-center gap-2 text-[#777382]"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} /><span className="truncate">{item.name}</span></span>
                        <span className="shrink-0 font-semibold text-[#353141]">{item.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="mt-4 rounded-2xl bg-[#f8f7fb] px-4 py-3 text-[11px] text-[#888493]">
                  {dataset.columnProfiles.length} fields profiled · {numericColumns.length} numeric measures
                </div>
              </>
            ) : <EmptyChart message="Column profiling will appear after data ingestion." />}
          </Card>

          <Card className="xl:col-span-6" title="Quality findings" subtitle="Highest-priority observations from the current quality audit" action={<button type="button" onClick={() => onNavigateTab('quality')} className="shrink-0 cursor-pointer rounded-full bg-[#f3edff] px-3 py-2 text-[11px] font-semibold text-[#6d28d9] hover:bg-[#ebe1ff]">Full audit</button>}>
            {issueSummary.length > 0 ? (
              <div className="space-y-3">
                {issueSummary.map((issue) => (
                  <div key={issue.id} className="flex items-start gap-3 rounded-2xl bg-[#faf9fc] p-3.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: `${SEVERITY_COLORS[issue.severity]}16`, color: SEVERITY_COLORS[issue.severity] }}>
                      {issue.severity === 'CRITICAL' ? <TriangleAlert className="h-4 w-4" /> : issue.severity === 'WARNING' ? <Activity className="h-4 w-4" /> : <CircleHelp className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-semibold text-[#353141]" title={issue.column}>{issue.column}</p>
                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide" style={{ backgroundColor: `${SEVERITY_COLORS[issue.severity]}14`, color: SEVERITY_COLORS[issue.severity] }}>{issue.severity}</span>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#8b8795]">{issue.description}</p>
                      <p className="mt-1 text-[10px] text-[#aaa6b2]">{issue.affectedRowsCount.toLocaleString()} affected rows · {issue.type.replaceAll('_', ' ').toLowerCase()}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex min-h-[180px] flex-col items-center justify-center rounded-2xl bg-[#f5faef] px-5 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#65a331]" />
                <p className="mt-3 text-sm font-semibold text-[#3f6927]">No quality findings recorded</p>
                <p className="mt-1 text-xs text-[#829875]">AURA did not report any data quality issues for this dataset.</p>
              </div>
            )}
            {onDeleteDuplicates && duplicateCount > 0 && (
              <button type="button" onClick={() => onDeleteDuplicates('exact')} className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#eadde2] px-4 py-2 text-[11px] font-semibold text-[#b13d62] transition hover:bg-[#fff4f6]">
                Review duplicate rows <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </Card>

          <Card className="xl:col-span-6" title="Field-level profile" subtitle="Null rate and cardinality for the first six detected columns" action={<button type="button" onClick={() => onNavigateTab('data')} className="shrink-0 cursor-pointer rounded-full bg-[#f3edff] px-3 py-2 text-[11px] font-semibold text-[#6d28d9] hover:bg-[#ebe1ff]">Explore data</button>}>
            {profileSummary.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[360px] text-left">
                  <thead><tr className="border-b border-[#efedf3] text-[10px] uppercase tracking-[0.1em] text-[#aaa6b2]"><th className="pb-3 font-semibold">Field</th><th className="pb-3 font-semibold">Type</th><th className="pb-3 text-right font-semibold">Unique</th><th className="pb-3 text-right font-semibold">Null rate</th></tr></thead>
                  <tbody>
                    {profileSummary.map((column) => (
                      <tr key={column.name} className="border-b border-[#f4f2f6] last:border-0">
                        <td className="max-w-[160px] truncate py-3 pr-3 text-xs font-semibold text-[#4a4656]" title={column.name}>{column.name}</td>
                        <td className="py-3 pr-3"><span className="rounded-full bg-[#f4f2f8] px-2.5 py-1 text-[10px] text-[#777382]">{column.inferredType}</span></td>
                        <td className="py-3 text-right text-xs text-[#777382]">{column.uniqueCount.toLocaleString()}</td>
                        <td className="py-3 text-right text-xs font-semibold text-[#4a4656]">{percent(column.nullPercentage)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <EmptyChart message="No field profile is available." />}
          </Card>
        </div>

        {/* Footer call-to-action */}
        <div className="flex flex-col justify-between gap-4 rounded-[26px] bg-[#211c2d] px-6 py-6 text-white sm:flex-row sm:items-center sm:px-8">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-[#c4a7ff]"><Sparkles className="h-5 w-5" /></div>
            <div>
              <p className="text-sm font-semibold">Go deeper with AURA</p>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/55">Ask questions about this dataset, inspect the semantic model, or open the full dashboard workspace.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigateTab('ask')} className="cursor-pointer rounded-full bg-[#c4a7ff] px-4 py-2.5 text-xs font-semibold text-[#251c34] transition hover:bg-[#d2bdff]">Ask AURA</button>
            <button type="button" onClick={() => onNavigateTab('dashboard')} className="cursor-pointer rounded-full border border-white/20 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-white/10">Open dashboard</button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OverviewTab;
