export type DashboardTheme =
  | 'aura-light'
  | 'executive-navy'
  | 'midnight-modern'
  | 'minimal-contrast';

export type DashboardWorkspaceView =
  | 'WORKSPACE_HOME'
  | 'CANVAS'
  | 'PRESENTATION';

export type VisualType =
  | 'kpi'
  | 'line'
  | 'area'
  | 'bar'
  | 'horizontal-bar'
  | 'stacked-bar'
  | 'donut'
  | 'scatter'
  | 'histogram'
  | 'table'
  | 'ai-insight';

export type AggregationType =
  | 'SUM'
  | 'AVG'
  | 'COUNT'
  | 'MIN'
  | 'MAX'
  | 'DISTINCT_COUNT';

export type DashboardCategoryType =
  | 'Executive'
  | 'Sales'
  | 'Finance'
  | 'Marketing'
  | 'Operations'
  | 'Customer Analytics'
  | 'Product Analytics'
  | 'Custom';

export type DashboardType = DashboardCategoryType;

export interface VisualConfig {
  id: string;
  title: string;
  subtitle?: string;
  type: VisualType;
  metricCol: string;
  secondaryMetricCol?: string;
  dimensionCol: string;
  secondaryDimensionCol?: string;
  aggregation: AggregationType;
  sort: 'DESC' | 'ASC' | 'ALPHA_ASC' | 'ALPHA_DESC';
  sortBy?: 'DATE' | 'METRIC' | 'ALPHABETICAL';
  limit?: number;
  width: 1 | 2 | 3 | 4; // 1 = 25% (1/4), 2 = 50% (1/2), 3 = 75% (3/4), 4 = 100% full width
  showLegend: boolean;
  showDataLabels: boolean;
  unit?: string;
  currencySymbol?: string;
  colorPalette?: string;
  drillHierarchy?: string[];
  currentDrillIndex?: number;
  currentDrillValue?: string;
  rationale?: string;
  factId?: string;
}

export interface DashboardFilter {
  id: string;
  column: string;
  label: string;
  type: 'dimension' | 'date' | 'numeric';
  selectedValues: string[];
  datePreset?: string;
  dateRange?: { start: string; end: string };
  numericRange?: { min?: number; max?: number };
}

export interface DashboardVersion {
  versionId?: string;
  versionNumber?: number;
  timestamp: string;
  comment?: string;
  savedBy?: string;
  visualCount?: number;
  id?: string;
  versionName?: string;
  description?: string;
  definition?: DashboardDefinition;
}

export interface DashboardDefinition {
  id: string;
  name: string;
  description: string;
  datasetFilename: string;
  type: DashboardCategoryType;
  preset?:
    | 'EXECUTIVE_BENTO'
    | 'STORY_INFOGRAPHIC'
    | 'ANALYST_EXPLORER'
    | 'OPERATIONS_MONITOR'
    | 'FINANCE_REVIEW';
  specSource?: 'AI_PLANNED' | 'DETERMINISTIC_FALLBACK' | 'USER_EDITED';
  fallbackReason?: string;
  owner: string;
  lastUpdated?: string;
  updatedAt?: string;
  status: 'Draft' | 'Saved' | 'Published' | 'Live' | 'Verified';
  version?: number;
  isFavorite?: boolean;
  theme: DashboardTheme;
  filters: DashboardFilter[];
  visuals: VisualConfig[];
  kpiMetrics: string[]; // List of metric column names to display in the top KPI band
  versions?: DashboardVersion[];
  dateCol?: string;
  currencySymbol?: string;
  insights?: AiInsightCardData[];
}

export interface CrossFilterState {
  sourceVisualId: string;
  dimensionCol: string;
  value: string;
  label?: string;
}

export interface DrillThroughData {
  isOpen: boolean;
  dimensionCol: string;
  dimensionValue: string;
  metricCol?: string;
  records: Record<string, any>[];
  totalRecords: number;
  aggregatedValue: number;
  metricLabel: string;
}

export interface ContextualTooltipItem {
  name: string;
  value: number;
  formattedValue: string;
  percentage?: number;
  shareOfTotal?: number;
  growthPct?: number;
  secondaryValue?: string;
  secondaryLabel?: string;
  itemCount?: number;
}

export interface AiInsightCardData {
  id: string;
  category: 'Performance' | 'Driver' | 'Risk' | 'Anomaly' | 'Opportunity';
  title: string;
  summary: string;
  metricImpact: string;
  direction: 'positive' | 'negative' | 'neutral';
  evidence: string;
}
