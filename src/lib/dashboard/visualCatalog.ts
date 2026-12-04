import type { VisualType } from '../../components/dashboard/types';

export interface VisualCatalogEntry {
  type: VisualType;
  label: string;
  shortLabel: string;
  description: string;
  requiresDimension: boolean;
  requiresNumericMetric: boolean;
  requiresSecondaryDimension?: boolean;
  requiresSecondaryMetric?: boolean;
  supportsLegend: boolean;
  supportsDataLabels: boolean;
  supportsSorting: boolean;
  defaultWidth: 1 | 2 | 3 | 4;
  maxRecommendedCategories?: number;
  iconKey:
    | 'kpi'
    | 'bar'
    | 'horizontal-bar'
    | 'stacked-bar'
    | 'line'
    | 'area'
    | 'donut'
    | 'scatter'
    | 'histogram'
    | 'table'
    | 'ai-insight';
}

/**
 * Single authoritative visual catalog shared by:
 * - AI dashboard planner & spec validator
 * - AddVisualModal
 * - PropertiesPanel
 * - ChartRenderer & DashboardSpecRenderer
 */
export const VISUAL_CATALOG: readonly VisualCatalogEntry[] = [
  {
    type: 'kpi',
    label: 'KPI Metric Card',
    shortLabel: 'KPI',
    description: 'Single headline measure with period comparison and lineage',
    requiresDimension: false,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: false,
    supportsSorting: false,
    defaultWidth: 1,
    iconKey: 'kpi',
  },
  {
    type: 'bar',
    label: 'Vertical Column',
    shortLabel: 'Column',
    description: 'Ranked comparisons across discrete categories',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    maxRecommendedCategories: 12,
    iconKey: 'bar',
  },
  {
    type: 'horizontal-bar',
    label: 'Horizontal Bar',
    shortLabel: 'Bar',
    description: 'Long category labels and ranked contributors',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    maxRecommendedCategories: 12,
    iconKey: 'horizontal-bar',
  },
  {
    type: 'stacked-bar',
    label: 'Stacked Bar',
    shortLabel: 'Stacked',
    description: 'Category breakdown split across a secondary dimension',
    requiresDimension: true,
    requiresNumericMetric: false,
    requiresSecondaryDimension: true,
    supportsLegend: true,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    maxRecommendedCategories: 8,
    iconKey: 'stacked-bar',
  },
  {
    type: 'line',
    label: 'Line Trend',
    shortLabel: 'Line',
    description: 'Chronological trends across 4+ time periods',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    iconKey: 'line',
  },
  {
    type: 'area',
    label: 'Area Trend',
    shortLabel: 'Area',
    description: 'Cumulative volume or trajectory over time',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    iconKey: 'area',
  },
  {
    type: 'donut',
    label: 'Donut Composition',
    shortLabel: 'Donut',
    description: 'Part-to-whole share across 2-5 non-negative categories',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: true,
    supportsDataLabels: true,
    supportsSorting: true,
    defaultWidth: 2,
    maxRecommendedCategories: 5,
    iconKey: 'donut',
  },
  {
    type: 'scatter',
    label: 'Scatter Relationship',
    shortLabel: 'Scatter',
    description: 'Bivariate correlation between two numeric measures',
    requiresDimension: true,
    requiresNumericMetric: true,
    supportsLegend: false,
    supportsDataLabels: false,
    supportsSorting: false,
    defaultWidth: 2,
    iconKey: 'scatter',
  },
  {
    type: 'histogram',
    label: 'Distribution Histogram',
    shortLabel: 'Histogram',
    description: 'Equal-width frequency distribution of a numeric column',
    requiresDimension: false,
    requiresNumericMetric: true,
    supportsLegend: false,
    supportsDataLabels: true,
    supportsSorting: false,
    defaultWidth: 2,
    iconKey: 'histogram',
  },
  {
    type: 'table',
    label: 'Scorecard Matrix',
    shortLabel: 'Table',
    description: 'High-density ranked table with drill-through rows',
    requiresDimension: true,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: false,
    supportsSorting: true,
    defaultWidth: 2,
    iconKey: 'table',
  },
  {
    type: 'ai-insight',
    label: 'Grounded Takeaway',
    shortLabel: 'Takeaway',
    description: 'Deterministic insight card backed by computed evidence',
    requiresDimension: false,
    requiresNumericMetric: false,
    supportsLegend: false,
    supportsDataLabels: false,
    supportsSorting: false,
    defaultWidth: 2,
    iconKey: 'ai-insight',
  },
] as const;

export const SUPPORTED_VISUAL_TYPES: readonly VisualType[] = VISUAL_CATALOG.map((entry) => entry.type);

const CATALOG_MAP = new Map<VisualType, VisualCatalogEntry>(
  VISUAL_CATALOG.map((entry) => [entry.type, entry])
);

export function isValidVisualType(value: unknown): value is VisualType {
  return typeof value === 'string' && CATALOG_MAP.has(value as VisualType);
}

export function getVisualCatalogEntry(type: VisualType): VisualCatalogEntry {
  return CATALOG_MAP.get(type) ?? VISUAL_CATALOG[1];
}
