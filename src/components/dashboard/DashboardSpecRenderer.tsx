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
      {/* Preset Switcher Strip */}
      <div className="bg-white border border-slate-200/90 rounded-2xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Dashboard presentation presets">
          {DASHBOARD_PRESETS.map((preset) => {
            const isActive = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectPreset(preset.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAiPlanner}
            className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-black flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            <span>Re-plan with AI</span>
          </button>
          <button
            type="button"
            onClick={onOpenEditor}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Customize in Editor</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print / PDF</span>
          </button>
        </div>
      </div>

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
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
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

              const spanClass = {
                1: 'lg:col-span-1',
                2: 'lg:col-span-2',
                3: 'lg:col-span-3',
                4: 'lg:col-span-4',
              }[visual.width || 2];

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
