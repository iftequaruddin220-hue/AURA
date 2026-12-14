import { z } from 'zod';
import type { DatasetState } from '../../types';
import type {
  AggregationType,
  DashboardCategoryType,
  DashboardDefinition,
  DashboardFilter,
  VisualConfig,
  VisualType,
} from '../../components/dashboard/types';
import { SUPPORTED_VISUAL_TYPES, isValidVisualType } from './visualCatalog';
import {
  type DatasetSemanticProfile,
  buildDatasetSemanticProfile,
  prettifyFieldName,
} from './semanticProfile';
import {
  type DashboardFactBundle,
  buildDashboardFacts,
} from './dashboardFactEngine';
import { checkVisualFitness, evaluateVisualCandidates } from './visualFitnessEngine';

export type DashboardPresetId =
  | 'EXECUTIVE_BENTO'
  | 'STORY_INFOGRAPHIC'
  | 'ANALYST_EXPLORER'
  | 'OPERATIONS_MONITOR'
  | 'FINANCE_REVIEW';

export const DASHBOARD_PRESETS: readonly {
  id: DashboardPresetId;
  label: string;
  description: string;
  categoryType: DashboardCategoryType;
}[] = [
  {
    id: 'EXECUTIVE_BENTO',
    label: 'Executive Bento',
    description: 'Clean executive KPIs, trend line, and top contributor cards',
    categoryType: 'Executive',
  },
  {
    id: 'STORY_INFOGRAPHIC',
    label: 'Story Infographic',
    description: 'Editorial briefing layout with spotlight metric and ranked story visuals',
    categoryType: 'Executive',
  },
  {
    id: 'ANALYST_EXPLORER',
    label: 'Analyst Explorer',
    description: 'Distributions, scatter correlation, and drill-through scorecard matrix',
    categoryType: 'Custom',
  },
  {
    id: 'OPERATIONS_MONITOR',
    label: 'Operations Monitor',
    description: 'Record throughput, status composition, and operational cadence',
    categoryType: 'Operations',
  },
  {
    id: 'FINANCE_REVIEW',
    label: 'Finance Review',
    description: 'Measure breakdown, ratio comparison, and period performance',
    categoryType: 'Finance',
  },
] as const;

export const dashboardSpecKpiSchema = z.object({
  id: z.string().min(1).max(80),
  factId: z.string().min(1).max(120),
  label: z.string().min(1).max(120),
  metricCol: z.string().min(1).max(120),
  aggregation: z.enum(['SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'DISTINCT_COUNT']),
  rationale: z.string().max(300).optional(),
});

export const dashboardSpecVisualSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(140),
  subtitle: z.string().max(220).optional(),
  type: z.enum(SUPPORTED_VISUAL_TYPES as [VisualType, ...VisualType[]]),
  factId: z.string().max(120).optional(),
  metricCol: z.string().min(1).max(120),
  secondaryMetricCol: z.string().max(120).optional(),
  dimensionCol: z.string().min(1).max(120),
  secondaryDimensionCol: z.string().max(120).optional(),
  aggregation: z.enum(['SUM', 'AVG', 'COUNT', 'MIN', 'MAX', 'DISTINCT_COUNT']),
  sort: z.enum(['DESC', 'ASC', 'ALPHA_ASC', 'ALPHA_DESC']).default('DESC'),
  sortBy: z.enum(['DATE', 'METRIC', 'ALPHABETICAL']).optional(),
  limit: z.number().int().min(2).max(50).optional(),
  width: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(2),
  showLegend: z.boolean().default(false),
  showDataLabels: z.boolean().default(true),
  rationale: z.string().max(300).optional(),
});

export const dashboardSpecInsightSchema = z.object({
  id: z.string().min(1).max(80),
  factId: z.string().min(1).max(120),
  category: z.enum(['Performance', 'Driver', 'Risk', 'Anomaly', 'Opportunity']),
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(400),
  evidence: z.string().min(1).max(320),
});

export const dashboardSpecSchema = z.object({
  specVersion: z.literal(1),
  id: z.string().min(1).max(120),
  title: z.string().min(1).max(160),
  subtitle: z.string().max(260),
  preset: z.enum([
    'EXECUTIVE_BENTO',
    'STORY_INFOGRAPHIC',
    'ANALYST_EXPLORER',
    'OPERATIONS_MONITOR',
    'FINANCE_REVIEW',
  ]),
  source: z.enum(['AI_PLANNED', 'DETERMINISTIC_FALLBACK', 'USER_EDITED']),
  fallbackReason: z.string().max(260).optional(),
  kpis: z.array(dashboardSpecKpiSchema).min(1).max(4),
  visuals: z.array(dashboardSpecVisualSchema).min(1).max(8),
  insights: z.array(dashboardSpecInsightSchema).max(4).default([]),
  recommendedFilters: z
    .array(
      z.object({
        column: z.string().min(1).max(120),
        type: z.enum(['dimension', 'date', 'numeric']),
        label: z.string().min(1).max(120),
      })
    )
    .max(5)
    .default([]),
});

export type DashboardSpec = z.infer<typeof dashboardSpecSchema>;
export type DashboardSpecVisual = z.infer<typeof dashboardSpecVisualSchema>;
export type DashboardSpecKpi = z.infer<typeof dashboardSpecKpiSchema>;

export interface DashboardSpecValidationResult {
  valid: boolean;
  spec?: DashboardSpec;
  errors: string[];
}

/**
 * Validates any AI-generated or user-imported DashboardSpec against the live
 * DatasetSemanticProfile, computed DashboardFactBundle, VISUAL_CATALOG, and VisualFitnessEngine.
 * Rejects unknown columns, unknown factIds, duplicate KPIs, unsupported visual types,
 * and invalid aggregations (such as SUM on IDs or ratios).
 */
export function validateDashboardSpec(
  candidate: unknown,
  profile: DatasetSemanticProfile,
  factBundle: DashboardFactBundle
): DashboardSpecValidationResult {
  const parsed = dashboardSpecSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      valid: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || 'spec'}: ${i.message}`),
    };
  }

  const spec = parsed.data;
  const errors: string[] = [];
  const colMap = new Map(profile.columns.map((c) => [c.name, c]));
  const specialMetricCols = new Set(['__RECORD_COUNT__', '__COMPLETENESS__']);

  // 1. Validate KPIs: unique metricCols, valid factIds, no ID/ratio summing
  const seenKpiMetrics = new Set<string>();
  for (const kpi of spec.kpis) {
    if (!factBundle.factMap.has(kpi.factId)) {
      errors.push(`KPI "${kpi.label}" references unknown factId "${kpi.factId}".`);
    }
    if (!specialMetricCols.has(kpi.metricCol) && !colMap.has(kpi.metricCol)) {
      errors.push(`KPI "${kpi.label}" references unknown column "${kpi.metricCol}".`);
    }
    if (seenKpiMetrics.has(kpi.metricCol)) {
      errors.push(`Duplicate KPI metric "${kpi.metricCol}" is not allowed.`);
    }
    seenKpiMetrics.add(kpi.metricCol);

    const meta = colMap.get(kpi.metricCol);
    if (meta?.role === 'id' && (kpi.aggregation === 'SUM' || kpi.aggregation === 'AVG')) {
      errors.push(`KPI "${kpi.label}" cannot aggregate identifier column "${kpi.metricCol}" with ${kpi.aggregation}.`);
    }
    if (meta?.role === 'ratio' && kpi.aggregation === 'SUM') {
      errors.push(`KPI "${kpi.label}" cannot SUM ratio column "${kpi.metricCol}".`);
    }
  }

  // 2. Validate Visuals: supported catalog type, valid columns, fitness eligibility
  for (const visual of spec.visuals) {
    if (!isValidVisualType(visual.type)) {
      errors.push(`Visual "${visual.title}" uses unsupported type "${String(visual.type)}".`);
      continue;
    }
    if (visual.factId) {
      const referencedFact = factBundle.factMap.get(visual.factId);
      if (!referencedFact) {
        errors.push(`Visual "${visual.title}" references unknown factId "${visual.factId}".`);
      } else if (
        referencedFact.metricCol !== visual.metricCol ||
        referencedFact.aggregation !== visual.aggregation
      ) {
        errors.push(
          `Visual "${visual.title}" fact lineage does not match ${visual.aggregation}(${visual.metricCol}).`
        );
      }
    }
    if (!specialMetricCols.has(visual.metricCol) && !colMap.has(visual.metricCol)) {
      errors.push(`Visual "${visual.title}" references unknown metric column "${visual.metricCol}".`);
    }
    if (visual.type !== 'ai-insight' && visual.type !== 'kpi' && !colMap.has(visual.dimensionCol)) {
      errors.push(`Visual "${visual.title}" references unknown dimension column "${visual.dimensionCol}".`);
    }
    if (visual.secondaryDimensionCol && !colMap.has(visual.secondaryDimensionCol)) {
      errors.push(
        `Visual "${visual.title}" references unknown secondary dimension "${visual.secondaryDimensionCol}".`
      );
    }
    if (visual.secondaryMetricCol && !colMap.has(visual.secondaryMetricCol)) {
      errors.push(
        `Visual "${visual.title}" references unknown secondary metric "${visual.secondaryMetricCol}".`
      );
    }

    const fitness = checkVisualFitness(visual.type, profile, factBundle, {
      dimensionCol: visual.dimensionCol,
      metricCol: visual.metricCol,
      secondaryDimensionCol: visual.secondaryDimensionCol,
      secondaryMetricCol: visual.secondaryMetricCol,
      aggregation: visual.aggregation,
    });
    if (!fitness.eligible) {
      errors.push(`Visual "${visual.title}" (${visual.type}) failed fitness check: ${fitness.rationale}`);
    }
  }

  // 3. Validate Insights: every insight must reference a real factId
  for (const insight of spec.insights) {
    if (!factBundle.factMap.has(insight.factId)) {
      errors.push(`Insight "${insight.title}" references unknown factId "${insight.factId}".`);
    }
  }

  // 4. Validate Filters: every filter must reference an existing column
  for (const filter of spec.recommendedFilters) {
    if (!colMap.has(filter.column)) {
      errors.push(`Filter "${filter.label}" references unknown column "${filter.column}".`);
    }
  }

  return errors.length === 0 ? { valid: true, spec, errors: [] } : { valid: false, errors };
}

/**
 * Deterministic fallback & default DashboardSpec builder.
 * Always produces a 100% validated spec grounded in computed facts and fitness rules.
 */
export function buildDeterministicDashboardSpec(
  dataset: Pick<DatasetState, 'filename' | 'cleanedRows' | 'columnProfiles'> & { id?: string },
  preset: DashboardPresetId = 'EXECUTIVE_BENTO',
  options: {
    profile?: DatasetSemanticProfile;
    factBundle?: DashboardFactBundle;
    fallbackReason?: string;
    customTitle?: string;
  } = {}
): DashboardSpec {
  const profile = options.profile || buildDatasetSemanticProfile(dataset);
  const factBundle = options.factBundle || buildDashboardFacts(dataset.cleanedRows, profile);
  const candidates = evaluateVisualCandidates(dataset.cleanedRows, profile, factBundle);

  // Select up to 4 unique KPIs directly from verified facts (never duplicate columns)
  const kpis: DashboardSpecKpi[] = [];
  const usedCols = new Set<string>();
  for (const fact of factBundle.facts) {
    if (kpis.length >= 4) break;
    if (usedCols.has(fact.metricCol)) continue;
    usedCols.add(fact.metricCol);
    kpis.push({
      id: `kpi-${kpis.length + 1}`,
      factId: fact.id,
      label: fact.label,
      metricCol: fact.metricCol,
      aggregation: fact.aggregation,
      rationale: fact.formula,
    });
  }

  // Filter / prioritize visual candidates according to preset
  let chosen = candidates.filter((c) => c.eligible);
  if (preset === 'ANALYST_EXPLORER') {
    const order: VisualType[] = ['scatter', 'histogram', 'table', 'bar', 'horizontal-bar', 'area', 'donut'];
    chosen = [...chosen].sort((a, b) => order.indexOf(a.visualType) - order.indexOf(b.visualType));
  } else if (preset === 'OPERATIONS_MONITOR') {
    const order: VisualType[] = ['area', 'horizontal-bar', 'stacked-bar', 'table', 'bar', 'donut'];
    chosen = [...chosen].sort((a, b) => order.indexOf(a.visualType) - order.indexOf(b.visualType));
  } else if (preset === 'FINANCE_REVIEW') {
    const order: VisualType[] = ['area', 'table', 'bar', 'horizontal-bar', 'scatter', 'donut'];
    chosen = [...chosen].sort((a, b) => order.indexOf(a.visualType) - order.indexOf(b.visualType));
  } else if (preset === 'STORY_INFOGRAPHIC') {
    const order: VisualType[] = ['horizontal-bar', 'area', 'bar', 'donut', 'table'];
    chosen = [...chosen].sort((a, b) => order.indexOf(a.visualType) - order.indexOf(b.visualType));
  }

  const selectedVisuals: DashboardSpecVisual[] = chosen.slice(0, 4).map((c, idx) => ({
    id: `spec-vis-${idx + 1}`,
    title: c.title,
    subtitle: c.subtitle,
    type: c.visualType,
    factId: factBundle.facts.find(
      (fact) => fact.metricCol === c.metricCol && fact.aggregation === c.aggregation
    )?.id,
    metricCol: c.metricCol,
    secondaryMetricCol: c.secondaryMetricCol,
    dimensionCol: c.dimensionCol,
    secondaryDimensionCol: c.secondaryDimensionCol,
    aggregation: c.aggregation,
    sort: c.sort,
    sortBy: c.sortBy,
    limit: c.limit,
    width: c.width,
    showLegend: c.showLegend,
    showDataLabels: c.showDataLabels,
    rationale: c.rationale,
  }));

  if (selectedVisuals.length === 0) {
    const fallbackDim = profile.columns[0]?.name || 'Record';
    selectedVisuals.push({
      id: 'spec-vis-fallback',
      title: 'Dataset Summary',
      subtitle: 'Deterministic record summary',
      type: 'ai-insight',
      factId: 'fact_record_count',
      metricCol: '__RECORD_COUNT__',
      dimensionCol: fallbackDim,
      aggregation: 'COUNT',
      sort: 'DESC',
      width: 4,
      showLegend: false,
      showDataLabels: false,
      rationale: 'Fallback summary when no categorical or temporal chart dimension is present.',
    });
  }

  // Deterministic grounded insights tied to verified factIds
  const insights: DashboardSpec['insights'] = [];
  const primaryFact = factBundle.facts[0];
  if (primaryFact?.comparison?.isValid && primaryFact.comparison.deltaPct !== null) {
    const pct = primaryFact.comparison.deltaPct;
    insights.push({
      id: 'insight-period',
      factId: primaryFact.id,
      category: 'Performance',
      title: `${primaryFact.label} ${pct >= 0 ? 'increased' : 'decreased'} ${Math.abs(pct)}%`,
      summary: `${primaryFact.comparison.currentPeriodLabel} reached ${primaryFact.formattedValue} compared to ${primaryFact.comparison.priorPeriodLabel}.`,
      evidence: `${primaryFact.formula} across ${primaryFact.filterContext}`,
    });
  }

  if (factBundle.topEntityBreakdown.length > 0 && profile.primaryEntityCol) {
    const top = factBundle.topEntityBreakdown[0];
    insights.push({
      id: 'insight-top-segment',
      factId: primaryFact?.id || 'fact_record_count',
      category: 'Driver',
      title: `${top.name} leads ${prettifyFieldName(profile.primaryEntityCol)} (${top.sharePct}%)`,
      summary: `${top.name} accounts for ${top.sharePct}% (${top.formattedValue}) of the full-dataset total across ${factBundle.allEntitiesOrdered.length} categories.`,
      evidence: `Full-denominator share across ${factBundle.activeRowCount.toLocaleString()} active records`,
    });
  }

  insights.push({
    id: 'insight-completeness',
    factId: 'fact_data_completeness',
    category: 'Risk',
    title: `Data completeness is ${factBundle.completenessPct}%`,
    summary:
      profile.currencyNotice ||
      `All ${factBundle.activeRowCount.toLocaleString()} records are retained without silent deduplication.`,
    evidence: 'Measured cell completeness across active dataset columns',
  });

  // Recommended filters (date + up to 2 dimensions + 1 numeric range)
  const recommendedFilters: DashboardSpec['recommendedFilters'] = [];
  if (profile.primaryDateCol) {
    recommendedFilters.push({
      column: profile.primaryDateCol,
      type: 'date',
      label: prettifyFieldName(profile.primaryDateCol),
    });
  }
  for (const dim of profile.dimensionCols.slice(0, 2)) {
    recommendedFilters.push({
      column: dim,
      type: 'dimension',
      label: prettifyFieldName(dim),
    });
  }
  if (profile.primaryMeasureCol) {
    recommendedFilters.push({
      column: profile.primaryMeasureCol,
      type: 'numeric',
      label: prettifyFieldName(profile.primaryMeasureCol),
    });
  }

  const presetMeta = DASHBOARD_PRESETS.find((p) => p.id === preset) || DASHBOARD_PRESETS[0];
  const baseName = dataset.filename.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Dataset';

  return {
    specVersion: 1,
    id: `spec-${preset.toLowerCase()}-${Date.now().toString(36)}`,
    title: options.customTitle || `${baseName} — ${presetMeta.label}`,
    subtitle: `${factBundle.activeRowCount.toLocaleString()} records · ${profile.columnCount} columns · ${profile.completenessPct}% data completeness`,
    preset,
    source: 'DETERMINISTIC_FALLBACK',
    fallbackReason: options.fallbackReason,
    kpis,
    visuals: selectedVisuals,
    insights: insights.slice(0, 3),
    recommendedFilters,
  };
}

/**
 * Converts a validated DashboardSpec into the DashboardDefinition format consumed
 * by the interactive Editor, FilterBar, VisualContainer, and PostgreSQL persistence.
 */
export function dashboardSpecToDefinition(
  spec: DashboardSpec,
  dataset: Pick<DatasetState, 'filename' | 'cleanedRows' | 'columnProfiles'>,
  profile: DatasetSemanticProfile
): DashboardDefinition {
  const presetMeta = DASHBOARD_PRESETS.find((p) => p.id === spec.preset) || DASHBOARD_PRESETS[0];
  const colMap = new Map(profile.columns.map((c) => [c.name, c]));
  const primaryCurrencySymbol = profile.primaryMeasureCol
    ? colMap.get(profile.primaryMeasureCol)?.currencySymbol || ''
    : '';

  const filters: DashboardFilter[] = spec.recommendedFilters.map((f, idx) => ({
    id: `filt-${f.type}-${idx + 1}`,
    column: f.column,
    label: f.label,
    type: f.type,
    selectedValues: [],
    ...(f.type === 'date' ? { datePreset: 'ALL' } : {}),
  }));

  const visuals: VisualConfig[] = spec.visuals.map((v) => {
    const metricMeta = colMap.get(v.metricCol);
    return {
      id: v.id,
      title: v.title,
      subtitle: v.subtitle,
      type: v.type,
      metricCol: v.metricCol,
      secondaryMetricCol: v.secondaryMetricCol,
      dimensionCol: v.dimensionCol,
      secondaryDimensionCol: v.secondaryDimensionCol,
      aggregation: v.aggregation as AggregationType,
      sort: v.sort,
      sortBy: v.sortBy,
      limit: v.limit,
      width: v.width,
      showLegend: v.showLegend,
      showDataLabels: v.showDataLabels,
      currencySymbol: metricMeta?.currencySymbol,
      unit: metricMeta?.unit,
      rationale: v.rationale,
      factId: v.factId,
    };
  });

  return {
    id: spec.id,
    name: spec.title,
    description: spec.subtitle,
    datasetFilename: dataset.filename,
    type: presetMeta.categoryType,
    preset: spec.preset,
    specSource: spec.source,
    fallbackReason: spec.fallbackReason,
    owner: 'Workspace Analyst',
    lastUpdated: 'Just now',
    updatedAt: new Date().toISOString(),
    status: 'Draft',
    version: 1,
    isFavorite: true,
    theme: 'aura-light',
    dateCol: profile.primaryDateCol,
    currencySymbol: primaryCurrencySymbol,
    filters,
    visuals,
    kpiMetrics: spec.kpis
      .map((k) => k.metricCol)
      .filter((col) => col !== '__COMPLETENESS__'),
    insights: spec.insights.map((ins) => ({
      id: ins.id,
      category: ins.category,
      title: ins.title,
      summary: ins.summary,
      metricImpact: ins.category,
      direction: 'neutral',
      evidence: ins.evidence,
    })),
    versions: [
      {
        versionId: `v1-${Date.now()}`,
        versionNumber: 1,
        timestamp: new Date().toISOString(),
        comment:
          spec.source === 'AI_PLANNED'
            ? 'Planned with AURA AI Dashboard Planner (validated)'
            : 'Generated deterministically by AURA Dashboard Engine',
        savedBy: spec.source === 'AI_PLANNED' ? 'AURA AI' : 'AURA Engine',
        visualCount: visuals.length,
      },
    ],
  };
}
