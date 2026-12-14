import React, { useState } from 'react';
import {
  Info,
  Sparkles,
  TrendingUp,
  TrendingDown,
  Minus,
  ChevronRight,
  SlidersHorizontal,
  Edit3,
  Printer,
  LayoutDashboard,
  BookOpen,
  Microscope,
  Activity,
  Landmark,
  Check,
} from 'lucide-react';
import type { DatasetState, RawRow } from '../../types';
import type { CrossFilterState, VisualConfig } from './types';
import type { DatasetSemanticProfile } from '../../lib/dashboard/semanticProfile';
import type { DashboardFactBundle } from '../../lib/dashboard/dashboardFactEngine';
import {
  DASHBOARD_PRESETS,
  type DashboardPresetId,
  type DashboardSpec,
} from '../../lib/dashboard/spec';
import { ChartRenderer } from './ChartRenderer';
import { InfographicDashboardView } from './InfographicDashboardView';

const PRESET_ICONS: Record<DashboardPresetId, React.ComponentType<{ className?: string }>> = {
  EXECUTIVE_BENTO: LayoutDashboard,
  STORY_INFOGRAPHIC: BookOpen,
  ANALYST_EXPLORER: Microscope,
  OPERATIONS_MONITOR: Activity,
  FINANCE_REVIEW: Landmark,
};

interface DashboardSpecRendererProps {
  dataset: DatasetState;
  filteredRows: RawRow[];
  profile: DatasetSemanticProfile;
  factBundle: DashboardFactBundle;
  spec: DashboardSpec;
  activePreset: DashboardPresetId;
  activeCrossFilter: CrossFilterState | null;
  onSelectPreset: (preset: DashboardPresetId) => void;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string, metricCol?: string) => void;
  onOpenExplain: (config: VisualConfig) => void;
  onOpenEditor: () => void;
  onOpenAiPlanner: () => void;
}

export const DashboardSpecRenderer: React.FC<DashboardSpecRendererProps> = ({
  dataset,
  filteredRows,
  profile,
  factBundle,
  spec,
  activePreset,
  activeCrossFilter,
  onSelectPreset,
  onSelectDataPoint,
  onDrillThrough,
  onOpenExplain,
  onOpenEditor,
  onOpenAiPlanner,
}) => {
  const [openRationaleId, setOpenRationaleId] = useState<string | null>(null);
  const [openKpiLineageId, setOpenKpiLineageId] = useState<string | null>(null);

  const colMap = new Map(profile.columns.map((c) => [c.name, c]));

  const visualGridClass =
    activePreset === 'ANALYST_EXPLORER'
      ? 'grid-cols-1 xl:grid-cols-2'
      : activePreset === 'OPERATIONS_MONITOR'
      ? 'grid-cols-1 lg:grid-cols-3'
      : activePreset === 'FINANCE_REVIEW'
      ? 'grid-cols-1 lg:grid-cols-2'
      : 'grid-cols-1 lg:grid-cols-4';

  const getVisualSpanClass = (visual: DashboardSpec['visuals'][number]) => {
    if (activePreset === 'ANALYST_EXPLORER') {
      return visual.type === 'scatter' || visual.type === 'table' ? 'xl:col-span-2' : 'xl:col-span-1';
    }
    if (activePreset === 'OPERATIONS_MONITOR') {
      return visual.type === 'table' ? 'lg:col-span-3' : visual.type === 'area' ? 'lg:col-span-2' : 'lg:col-span-1';
    }
    if (activePreset === 'FINANCE_REVIEW') {
      return visual.type === 'area' || visual.type === 'table' ? 'lg:col-span-2' : 'lg:col-span-1';
    }
    return {
      1: 'lg:col-span-1',
      2: 'lg:col-span-2',
      3: 'lg:col-span-3',
      4: 'lg:col-span-4',
    }[visual.width || 2];
  };

  const renderedKpis = spec.kpis
    .map((kpi) => ({
      kpi,
      fact: factBundle.factMap.get(kpi.factId),
    }))
    .filter((item): item is { kpi: DashboardSpec['kpis'][number]; fact: NonNullable<typeof item.fact> } =>
      Boolean(item.fact)
    );

  return (
    <div
      className="space-y-5"
      style={{ fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" }}
    >
      {/* Decision-oriented dashboard preset selector */}
      <section className="overflow-hidden rounded-[26px] border border-slate-200 bg-gradient-to-br from-white via-white to-slate-50 p-4 shadow-[0_8px_30px_rgba(15,23,42,0.04)] sm:p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <div className="mb-1 flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-violet-600" />
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-violet-700">
                AURA · Dashboard lenses
              </p>
            </div>
            <h2 className="text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
              Choose your decision view
            </h2>
            <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-500">
              One dataset, five focused ways to read it. Select the lens that matches the decision you need to make.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenAiPlanner}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
            >
              <Sparkles className="h-4 w-4 text-violet-300" />
              Re-plan with AI
            </button>
            <button
              type="button"
              onClick={onOpenEditor}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Edit3 className="h-4 w-4" />
              Customize
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              <Printer className="h-4 w-4" />
              Export PDF
            </button>
          </div>
        </div>

        <div
          className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-5"
          role="tablist"
          aria-label="Dashboard presentation presets"
        >
          {DASHBOARD_PRESETS.map((preset, index) => {
            const isActive = activePreset === preset.id;
            const PresetIcon = PRESET_ICONS[preset.id];
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`${preset.label}: ${preset.description}`}
                onClick={() => onSelectPreset(preset.id)}
                className={`group relative flex min-h-[142px] flex-col rounded-2xl border p-3.5 text-left transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 ${
                  isActive
                    ? 'border-slate-950 bg-slate-950 text-white shadow-[0_12px_28px_rgba(15,23,42,0.16)]'
                    : 'border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_8px_20px_rgba(15,23,42,0.06)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl ${
                    isActive ? 'bg-white/10 text-violet-200' : 'bg-slate-100 text-slate-600 group-hover:bg-violet-50 group-hover:text-violet-700'
                  }`}>
                    <PresetIcon className="h-[18px] w-[18px]" />
                  </span>
                  <span className={`font-mono text-[10px] font-semibold tracking-widest ${
                    isActive ? 'text-white/45' : 'text-slate-300'
                  }`}>
                    0{index + 1}
                  </span>
                </div>
                <span className="mt-3 text-[13px] font-bold tracking-tight">{preset.label}</span>
                <span className={`mt-1 line-clamp-2 text-[10px] leading-relaxed ${
                  isActive ? 'text-slate-300' : 'text-slate-500'
                }`}>
                  {preset.description}
                </span>
                {isActive && (
                  <span className="mt-auto inline-flex items-center gap-1.5 pt-3 text-[9px] font-bold uppercase tracking-[0.16em] text-violet-200">
                    <Check className="h-3 w-3" />
                    Selected view
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Story Infographic Preset renders the unified editorial canvas over the SAME filteredRows */}
      {activePreset === 'STORY_INFOGRAPHIC' ? (
        <InfographicDashboardView dataset={dataset} filteredRows={filteredRows} />
      ) : (
        /* AURA Soft Bento Neutral Canvas */
        <div className="bg-[#f2f2f5] border border-slate-200/80 rounded-[24px] p-5 sm:p-6 space-y-5">
          {/* Canvas Header Summary */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                {spec.title}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {spec.subtitle}
                {profile.currencyNotice ? ` · ${profile.currencyNotice}` : ''}
              </p>
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums">
              {spec.source === 'AI_PLANNED'
                ? 'Layout planned by AI · Verified by AURA Fact Engine'
                : 'Built with AURA Deterministic Planner'}
            </div>
          </div>

          {/* Verified KPI Bento Strip (1 to 4 unique metrics — never duplicated) */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 ${
              renderedKpis.length >= 4
                ? 'xl:grid-cols-4'
                : renderedKpis.length === 3
                ? 'xl:grid-cols-3'
                : 'xl:grid-cols-2'
            } gap-4`}
          >
            {renderedKpis.map(({ kpi, fact }) => {
              const comp = fact.comparison;
              const isLineageOpen = openKpiLineageId === kpi.id;
              return (
                <div
                  key={kpi.id}
                  className="bg-white rounded-2xl border border-[#e4e4ec] p-5 flex flex-col justify-between transition-colors hover:border-slate-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-slate-500 truncate">{kpi.label}</span>
                    <button
                      type="button"
                      onClick={() => setOpenKpiLineageId(isLineageOpen ? null : kpi.id)}
                      className="text-slate-400 hover:text-violet-600 p-0.5 rounded cursor-pointer"
                      title="Inspect metric formula & lineage"
                      aria-label={`Inspect formula for ${kpi.label}`}
                    >
                      <Info className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-3">
                    <div className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                      {fact.formattedValue}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                      {comp?.isValid && comp.deltaPct !== null ? (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold tabular-nums ${
                            comp.direction === 'up'
                              ? 'text-emerald-700'
                              : comp.direction === 'down'
                              ? 'text-rose-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {comp.direction === 'up' ? (
                            <TrendingUp className="w-3.5 h-3.5" />
                          ) : comp.direction === 'down' ? (
                            <TrendingDown className="w-3.5 h-3.5" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {comp.deltaPct > 0 ? `+${comp.deltaPct}%` : `${comp.deltaPct}%`} vs{' '}
                            {comp.priorPeriodLabel}
                          </span>
                        </span>
                      ) : (
                        <span className="text-slate-400 tabular-nums">
                          {fact.validValueCount.toLocaleString()} valid values
                        </span>
                      )}
                      <span className="text-slate-400 uppercase text-[10px] font-medium">
                        {fact.aggregation}
                      </span>
                    </div>
                  </div>

                  {isLineageOpen && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 space-y-1">
                      <div className="font-mono text-[10px] text-slate-700">{fact.formula}</div>
                      <div>Scope: {fact.filterContext}</div>
                      {fact.limitation && <div className="text-amber-700">{fact.limitation}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Primary Bento Visual Grid */}
          <div className={`grid gap-5 ${visualGridClass}`}>
            {spec.visuals.map((visual) => {
              const metricMeta = colMap.get(visual.metricCol);
              const visualConfig: VisualConfig = {
                id: visual.id,
                title: visual.title,
                subtitle: visual.subtitle,
                type: visual.type,
                metricCol: visual.metricCol,
                secondaryMetricCol: visual.secondaryMetricCol,
                dimensionCol: visual.dimensionCol,
                secondaryDimensionCol: visual.secondaryDimensionCol,
                aggregation: visual.aggregation,
                sort: visual.sort,
                sortBy: visual.sortBy,
                limit: visual.limit,
                width: visual.width,
                showLegend: visual.showLegend,
                showDataLabels: visual.showDataLabels,
                currencySymbol: metricMeta?.currencySymbol,
                unit: metricMeta?.unit,
                rationale: visual.rationale,
                factId: visual.factId,
              };

              const spanClass = getVisualSpanClass(visual);

              const showRationale = openRationaleId === visual.id;

              return (
                <div
                  key={visual.id}
                  className={`bg-white rounded-2xl border border-[#e4e4ec] p-5 flex flex-col justify-between ${spanClass}`}
                >
                  <div className="flex items-start justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900 truncate">{visual.title}</h3>
                      {visual.subtitle && (
                        <p className="text-xs text-slate-400 mt-0.5 truncate">{visual.subtitle}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setOpenRationaleId(showRationale ? null : visual.id)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                          showRationale
                            ? 'bg-violet-50 text-violet-700'
                            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
                        }`}
                        title="Why this visual was chosen"
                      >
                        <Info className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Why?</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenExplain(visualConfig)}
                        className="px-2 py-1 rounded-lg text-[11px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 flex items-center gap-1 transition-colors cursor-pointer"
                        title="Show calculation evidence"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Evidence</span>
                      </button>
                    </div>
                  </div>

                  {showRationale && (
                    <div className="mb-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 space-y-1">
                      <div className="font-semibold text-slate-800">Why this visual?</div>
                      <p>{visual.rationale || 'Selected based on column data type, cardinality, and visual fitness rules.'}</p>
                      <div className="font-mono text-[10px] text-slate-500 pt-1">
                        {visual.aggregation}({visual.metricCol === '__RECORD_COUNT__' ? 'records' : visual.metricCol}) by{' '}
                        {visual.dimensionCol}
                      </div>
                    </div>
                  )}

                  <div className="flex-1 min-h-[260px]">
                    <ChartRenderer
                      config={visualConfig}
                      rows={filteredRows}
                      theme="aura-light"
                      activeCrossFilter={activeCrossFilter}
                      onSelectDataPoint={onSelectDataPoint}
                      onDrillThrough={onDrillThrough}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Grounded Evidence Takeaways */}
          {spec.insights.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {spec.insights.map((ins) => (
                <div
                  key={ins.id}
                  className="bg-white rounded-2xl border border-[#e4e4ec] p-4 flex flex-col justify-between space-y-2"
                >
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-violet-600">
                      {ins.category}
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 mt-1">{ins.title}</h4>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">{ins.summary}</p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-[10px] font-mono text-slate-400 flex items-center justify-between gap-2">
                    <span className="truncate">{ins.evidence}</span>
                    <ChevronRight className="w-3 h-3 shrink-0 text-slate-300" />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
