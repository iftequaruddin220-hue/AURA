import { DatasetState, RawRow } from '../types';
import { parseDateDeterministic } from './calendarEngine';
import { detectExplicitCurrency, parseNumericOrNull } from './dashboard/semanticProfile';

export type InfographicHeroStyle =
  | 'auto'
  | 'aviation'
  | 'retail'
  | 'finance'
  | 'logistics'
  | 'saas';

export type InfographicPaletteId =
  | 'sunset-crimson'
  | 'ocean-cobalt'
  | 'emerald-executive'
  | 'obsidian-gold';

export interface InfographicPalette {
  id: InfographicPaletteId;
  name: string;
  accent: string;
  accentDark: string;
  accentSoft: string;
  accentBorder: string;
  ramp: [string, string, string, string, string];
  trendStops: [string, string, string, string];
  heroPrimary: string;
  heroSecondary: string;
  heroAccent: string;
}

export const INFOGRAPHIC_PALETTES: Record<InfographicPaletteId, InfographicPalette> = {
  'sunset-crimson': {
    id: 'sunset-crimson',
    name: 'Sunset Crimson',
    accent: '#E85D26',
    accentDark: '#B91C1C',
    accentSoft: '#FFF1EB',
    accentBorder: '#FCD5C3',
    ramp: ['#B30E0E', '#C92B0C', '#F29F05', '#F9AA4B', '#F9B886'],
    trendStops: ['#F5A623', '#B91C1C', '#F7B088', '#F29F05'],
    heroPrimary: '#1D4ED8',
    heroSecondary: '#DC2626',
    heroAccent: '#E85D26',
  },
  'ocean-cobalt': {
    id: 'ocean-cobalt',
    name: 'Ocean Cobalt',
    accent: '#1D4ED8',
    accentDark: '#1E3A8A',
    accentSoft: '#EFF6FF',
    accentBorder: '#BFDBFE',
    ramp: ['#1E3A8A', '#1D4ED8', '#0284C7', '#38BDF8', '#93C5FD'],
    trendStops: ['#38BDF8', '#1E3A8A', '#60A5FA', '#0284C7'],
    heroPrimary: '#0F172A',
    heroSecondary: '#1D4ED8',
    heroAccent: '#0EA5E9',
  },
  'emerald-executive': {
    id: 'emerald-executive',
    name: 'Emerald Executive',
    accent: '#0F766E',
    accentDark: '#115E59',
    accentSoft: '#F0FDFA',
    accentBorder: '#99F6E4',
    ramp: ['#115E59', '#0F766E', '#059669', '#34D399', '#86EFAC'],
    trendStops: ['#34D399', '#115E59', '#6EE7B7', '#059669'],
    heroPrimary: '#134E4A',
    heroSecondary: '#059669',
    heroAccent: '#14B8A6',
  },
  'obsidian-gold': {
    id: 'obsidian-gold',
    name: 'Obsidian Gold',
    accent: '#B45309',
    accentDark: '#78350F',
    accentSoft: '#FFFBEB',
    accentBorder: '#FDE68A',
    ramp: ['#1F2937', '#78350F', '#B45309', '#D97706', '#FBBF24'],
    trendStops: ['#FBBF24', '#78350F', '#F59E0B', '#B45309'],
    heroPrimary: '#18181B',
    heroSecondary: '#B45309',
    heroAccent: '#D97706',
  },
};

export interface InfographicColumnMapping {
  entityCol: string;
  filter1Col: string;
  filter2Col: string;
  dateCol: string;
  spotlightMetricCol: string;
  calloutCols: string[];
  ratingCol: string;
  volumeCol: string;
  shareCol: string;
}

export interface InfographicCalloutMetric {
  id: string;
  column: string;
  label: string;
  value: number;
  formattedValue: string;
  aggregation: 'sum' | 'avg';
  iconKey: 'capacity' | 'emissions' | 'efficiency' | 'duration' | 'revenue' | 'users' | 'target' | 'activity';
}

export interface RankedEntityBar {
  name: string;
  value: number;
  formattedValue: string;
  sharePct?: number;
  count: number;
  isOther?: boolean;
}

export interface TrendPoint {
  periodKey: string;
  label: string;
  shortLabel: string;
  value: number;
  formattedValue: string;
  order: number;
}

export interface InfographicComputedData {
  detectedHeroStyle: Exclude<InfographicHeroStyle, 'auto'>;
  isSyntheticDemo?: boolean;
  shareUnavailableReason?: string;
  brandTitle: string;
  brandSubtitle: string;
  headlinePrefix: string;
  headlinePrimary: string;
  headlineAccent: string;
  description: string;
  currencyNotice?: string;
  mapping: InfographicColumnMapping;
  availableCategoricalCols: string[];
  availableNumericCols: string[];
  availableDateCols: string[];
  entities: string[];
  allEntities: string[];
  filter1Options: string[];
  filter2Options: string[];
  activeRowCount: number;
  totalRowCount: number;
  spotlightLabel: string;
  spotlightValue: number;
  spotlightFormatted: string;
  callouts: InfographicCalloutMetric[];
  ratingTitle: string;
  ratingSubtitle: string;
  ratingBars: RankedEntityBar[];
  trendTitle: string;
  trendSubtitle: string;
  trendPoints: TrendPoint[];
  volumeTitle: string;
  volumeSubtitle: string;
  volumeBars: RankedEntityBar[];
  shareTitle: string;
  shareSubtitle: string;
  shareTotalFormatted: string;
  shareSlices: RankedEntityBar[];
}

const MONTH_ORDER: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function prettifyColumnName(col: string): string {
  if (!col) return 'Metric';
  return col
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\bco2\b/gi, 'CO₂')
    .replace(/\bavg\b/gi, 'Avg.')
    .replace(/\bkg\b/gi, '(kg)')
    .replace(/\bmin\b/gi, '(min)')
    .replace(/\bpct\b/gi, '(%)')
    .replace(/\b(m|usd|inr)\b/gi, (m) => m.toUpperCase())
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/(^|\s)([a-z])/g, (match) => match.toUpperCase());
}

function shouldUseAverage(colName: string): boolean {
  const lower = colName.toLowerCase();
  return (
    lower.includes('rating') ||
    lower.includes('score') ||
    lower.includes('avg') ||
    lower.includes('average') ||
    lower.includes('capacity') ||
    lower.includes('duration') ||
    lower.includes('efficiency') ||
    lower.includes('co2') ||
    lower.includes('emission') ||
    lower.includes('rate') ||
    lower.includes('margin') ||
    lower.includes('pct') ||
    lower.includes('percent') ||
    lower.includes('price') ||
    lower.includes('cost_per') ||
    lower.includes('per_') ||
    lower.includes('latency') ||
    lower.includes('nps') ||
    lower.includes('age') ||
    lower.includes('load_factor')
  );
}

function pickIconKey(colName: string): InfographicCalloutMetric['iconKey'] {
  const lower = colName.toLowerCase();
  if (lower.includes('capacity') || lower.includes('seat')) return 'capacity';
  if (lower.includes('co2') || lower.includes('carbon') || lower.includes('emission')) return 'emissions';
  if (lower.includes('fuel') || lower.includes('efficiency') || lower.includes('energy')) return 'efficiency';
  if (lower.includes('duration') || lower.includes('time') || lower.includes('flight') || lower.includes('delay')) return 'duration';
  if (lower.includes('profit') || lower.includes('revenue') || lower.includes('sales') || lower.includes('price') || lower.includes('cost')) return 'revenue';
  if (lower.includes('passenger') || lower.includes('customer') || lower.includes('user')) return 'users';
  if (lower.includes('rating') || lower.includes('score') || lower.includes('target')) return 'target';
  return 'activity';
}

const SHORT_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatInfographicNumber(
  value: number,
  colName = '',
  compact = false,
  explicitCurrencySymbol?: string,
  percentScale: 'ratio' | 'points' = 'points'
): string {
  if (!Number.isFinite(value)) return '—';
  const lower = colName.toLowerCase();
  const currencyMeta = detectExplicitCurrency(colName);
  const isMillionsCol = lower.endsWith('_m') || lower.includes('(m)') || lower.includes('millions');
  const isPercent = lower.includes('pct') || lower.includes('percent') || lower.includes('margin_pct');

  // Never infer "$" from generic words like revenue/sales/amount; require explicit currency metadata.
  const symbol = explicitCurrencySymbol !== undefined ? explicitCurrencySymbol : (currencyMeta.currencySymbol || '');
  const prefix = symbol && !isMillionsCol ? symbol : '';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (isPercent) {
    const pctVal = percentScale === 'ratio' ? value * 100 : value;
    return `${pctVal.toFixed(1)}%`;
  }

  if (isMillionsCol) {
    return `${sign}${symbol}${abs.toFixed(2)}M`;
  }

  if (compact) {
    if (abs >= 1_000_000_000) return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 10_000) return `${sign}${prefix}${(abs / 1_000).toFixed(1)}K`;
    if (abs >= 1_000) return `${sign}${prefix}${(abs / 1_000).toFixed(2)}K`;
  } else {
    if (abs >= 1_000_000_000) return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(2)}B`;
    if (abs >= 1_000_000) return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
  }

  if (lower.includes('rating') || lower.includes('score')) {
    return value.toFixed(2);
  }
  if (lower.includes('capacity')) {
    return value.toFixed(1);
  }
  if (abs < 1000) {
    return `${sign}${prefix}${abs.toFixed(2)}`;
  }
  return `${sign}${prefix}${abs.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

export function formatShortAxisTick(value: number): string {
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${Math.round(value / 1_000)}K`;
  return String(Math.round(value));
}

function getNumericValue(row: RawRow, col: string): number | null {
  if (!col) return null;
  return parseNumericOrNull(row[col]);
}

function aggregateRows(rows: RawRow[], col: string, mode?: 'sum' | 'avg'): number {
  if (!col || rows.length === 0) return 0;
  const agg = mode || (shouldUseAverage(col) ? 'avg' : 'sum');
  let sum = 0;
  let count = 0;
  for (const r of rows) {
    const val = getNumericValue(r, col);
    if (val !== null) {
      sum += val;
      count++;
    }
  }
  if (count === 0) return 0;
  return agg === 'avg' ? sum / count : sum;
}

function detectHeroStyleFromDataset(dataset: DatasetState, columns: string[]): Exclude<InfographicHeroStyle, 'auto'> {
  const haystack = `${dataset.filename} ${dataset.domain?.inferredDomain || ''} ${columns.join(' ')}`.toLowerCase();
  if (
    haystack.includes('airline') ||
    haystack.includes('flight') ||
    haystack.includes('aviation') ||
    haystack.includes('aircraft') ||
    haystack.includes('passenger') ||
    haystack.includes('airport') ||
    haystack.includes('carrier')
  ) {
    return 'aviation';
  }
  if (
    haystack.includes('shipment') ||
    haystack.includes('freight') ||
    haystack.includes('logistics') ||
    haystack.includes('supply') ||
    haystack.includes('warehouse') ||
    haystack.includes('fleet') ||
    haystack.includes('delivery')
  ) {
    return 'logistics';
  }
  if (
    haystack.includes('saas') ||
    haystack.includes('mrr') ||
    haystack.includes('arr') ||
    haystack.includes('subscription') ||
    haystack.includes('churn') ||
    haystack.includes('cloud') ||
    haystack.includes('server')
  ) {
    return 'saas';
  }
  if (
    haystack.includes('bank') ||
    haystack.includes('finance') ||
    haystack.includes('portfolio') ||
    haystack.includes('investment') ||
    haystack.includes('ledger') ||
    haystack.includes('equity')
  ) {
    return 'finance';
  }
  return 'retail';
}

function parseMonthOrPeriod(
  val: unknown
): { key: string; label: string; shortLabel: string; order: number } | null {
  if (val === null || val === undefined) return null;
  const str = String(val).trim();
  if (!str) return null;

  const lower = str.toLowerCase();
  if (MONTH_ORDER[lower]) {
    const m = MONTH_ORDER[lower];
    return {
      key: `M-${String(m).padStart(2, '0')}`,
      label: FULL_MONTH_NAMES[m - 1],
      shortLabel: SHORT_MONTH_NAMES[m - 1],
      order: m,
    };
  }

  // ISO or YYYY-MM / YYYY/MM date string — preserve year in key & label so multi-year months never merge
  const isoMatch = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/.exec(str);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    if (month >= 1 && month <= 12) {
      const mm = String(month).padStart(2, '0');
      return {
        key: `${year}-${mm}`,
        label: `${SHORT_MONTH_NAMES[month - 1]} ${year}`,
        shortLabel: `${SHORT_MONTH_NAMES[month - 1]} '${String(year).slice(2)}`,
        order: year * 100 + month,
      };
    }
  }

  const parsedDate = parseDateDeterministic(str);
  if (parsedDate) {
    const m = parsedDate.getUTCMonth();
    const y = parsedDate.getUTCFullYear();
    const mm = String(m + 1).padStart(2, '0');
    return {
      key: `${y}-${mm}`,
      label: `${SHORT_MONTH_NAMES[m]} ${y}`,
      shortLabel: `${SHORT_MONTH_NAMES[m]} '${String(y).slice(2)}`,
      order: y * 100 + (m + 1),
    };
  }

  return null;
}

export function inferInfographicMapping(dataset: DatasetState): {
  mapping: InfographicColumnMapping;
  categoricalCols: string[];
  numericCols: string[];
  dateCols: string[];
} {
  const rows = dataset.cleanedRows;
  const allCols = rows.length > 0 ? Object.keys(rows[0]) : [];

  const categoricalCols: string[] = [];
  const numericCols: string[] = [];
  const dateCols: string[] = [];

  for (const col of allCols) {
    if (col.startsWith('_')) continue;
    const lower = col.toLowerCase();
    const profile = dataset.columnProfiles.find((p) => p.name === col);
    const sampleValues = rows.slice(0, 60).map((r) => r[col]).filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    if (sampleValues.length === 0) continue;

    // Check date / month
    const monthHits = sampleValues.filter((v) => parseMonthOrPeriod(v) !== null).length;
    const isDateName =
      lower.includes('date') ||
      lower.includes('month') ||
      lower.includes('period') ||
      lower.includes('quarter') ||
      lower.includes('time');

    if (
      profile?.inferredType === 'date' ||
      (isDateName && monthHits / sampleValues.length >= 0.6) ||
      (!isDateName && monthHits === sampleValues.length && sampleValues.every((v) => typeof v === 'string' && MONTH_ORDER[v.trim().toLowerCase()]))
    ) {
      dateCols.push(col);
      continue;
    }

    // Check numeric
    const numHits = sampleValues.filter((v) => {
      if (typeof v === 'number') return Number.isFinite(v);
      return parseNumericOrNull(v) !== null;
    }).length;
    const isIdCol = lower === 'id' || lower.endsWith('_id') || lower.includes('zip') || lower.includes('postal');

    if ((profile?.inferredType === 'number' || numHits / sampleValues.length >= 0.8) && !isIdCol) {
      numericCols.push(col);
      continue;
    }

    if (!isIdCol) {
      categoricalCols.push(col);
    }
  }

  // Score categorical columns for primary entity (prefer 2..10 distinct values + domain keywords)
  const distinctCounts = new Map<string, number>();
  for (const c of categoricalCols) {
    const set = new Set(rows.map((r) => String(r[c] ?? '').trim()).filter(Boolean));
    distinctCounts.set(c, set.size);
  }

  const pickByKeywords = (candidates: string[], keywords: string[], exclude: string[] = []): string => {
    const pool = candidates.filter((c) => !exclude.includes(c));
    for (const kw of keywords) {
      const hit = pool.find((c) => c.toLowerCase().includes(kw));
      if (hit) return hit;
    }
    return '';
  };

  const entityCandidates = [...categoricalCols].sort((a, b) => {
    const ca = distinctCounts.get(a) || 999;
    const cb = distinctCounts.get(b) || 999;
    const idealA = ca >= 2 && ca <= 10 ? 0 : 1;
    const idealB = cb >= 2 && cb <= 10 ? 0 : 1;
    if (idealA !== idealB) return idealA - idealB;
    return ca - cb;
  });

  const entityCol =
    pickByKeywords(entityCandidates, [
      'airline', 'carrier', 'brand', 'company', 'product_category', 'category',
      'segment', 'region', 'department', 'store', 'channel', 'vertical', 'team',
    ]) || entityCandidates[0] || '';

  const filter1Col =
    pickByKeywords(categoricalCols, ['route', 'region', 'country', 'state', 'channel', 'tier', 'category'], [entityCol]) ||
    categoricalCols.find((c) => c !== entityCol) ||
    '';

  const filter2Col =
    pickByKeywords(categoricalCols, ['destination', 'city', 'hub', 'segment', 'market', 'status', 'location', 'origin'], [entityCol, filter1Col]) ||
    categoricalCols.find((c) => c !== entityCol && c !== filter1Col) ||
    '';

  const dateCol =
    pickByKeywords(dateCols, ['month', 'order_date', 'flight_date', 'date', 'period']) ||
    dateCols[0] ||
    '';

  // Pick numeric measures cleanly
  const spotlightMetricCol =
    pickByKeywords(numericCols, ['passenger', 'revenue', 'sales', 'order', 'volume', 'units', 'amount', 'arr', 'mrr']) ||
    numericCols[0] ||
    '';

  const ratingCol =
    pickByKeywords(numericCols, ['rating', 'score', 'satisfaction', 'nps', 'margin', 'quality', 'efficiency']) ||
    numericCols.find((c) => c !== spotlightMetricCol) ||
    spotlightMetricCol;

  const shareCol =
    pickByKeywords(numericCols, ['profit', 'net_income', 'ebitda', 'revenue', 'sales', 'value', 'margin']) ||
    numericCols.find((c) => c !== spotlightMetricCol && c !== ratingCol) ||
    spotlightMetricCol;

  const volumeCol = spotlightMetricCol;

  // 4 Hero callouts: prefer capacity, co2/emissions, efficiency, duration — else top distinct numeric columns
  const calloutPriority = [
    pickByKeywords(numericCols, ['capacity', 'seat', 'headcount', 'inventory', 'avg_order', 'aov', 'quantity']),
    pickByKeywords(numericCols, ['co2', 'emission', 'carbon', 'cost', 'cogs', 'expense', 'churn', 'discount']),
    pickByKeywords(numericCols, ['efficiency', 'fuel', 'utilization', 'conversion', 'margin', 'roi', 'yield']),
    pickByKeywords(numericCols, ['duration', 'flight_time', 'lead_time', 'cycle', 'latency', 'price', 'distance']),
  ].filter(Boolean);

  const calloutPool: string[] = [];
  for (const c of calloutPriority) {
    if (c && !calloutPool.includes(c)) calloutPool.push(c);
  }
  for (const c of numericCols) {
    if (calloutPool.length >= 4) break;
    if (!calloutPool.includes(c) && c !== spotlightMetricCol) {
      calloutPool.push(c);
    }
  }
  for (const c of numericCols) {
    if (calloutPool.length >= 4) break;
    if (!calloutPool.includes(c)) {
      calloutPool.push(c);
    }
  }
  // Never duplicate existing columns to pad 4 callouts; render only unique supported metrics.
  const uniqueCalloutCols = calloutPool.filter(Boolean).slice(0, 4);

  return {
    mapping: {
      entityCol,
      filter1Col,
      filter2Col,
      dateCol,
      spotlightMetricCol,
      calloutCols: uniqueCalloutCols,
      ratingCol,
      volumeCol,
      shareCol,
    },
    categoricalCols,
    numericCols,
    dateCols,
  };
}

export function computeInfographicDashboard(
  dataset: DatasetState,
  overrides: Partial<InfographicColumnMapping>,
  filters: {
    selectedEntity: string; // 'ALL' or entity name
    filter1Value: string; // 'ALL' or value
    filter2Value: string; // 'ALL' or value
  }
): InfographicComputedData {
  const baseRows = dataset.cleanedRows;
  const inferred = inferInfographicMapping(dataset);
  const mapping: InfographicColumnMapping = {
    ...inferred.mapping,
    ...overrides,
    calloutCols: overrides.calloutCols || inferred.mapping.calloutCols,
  };

  const allCols = baseRows.length > 0 ? Object.keys(baseRows[0]) : [];
  const detectedHeroStyle = detectHeroStyleFromDataset(dataset, allCols);

  // Extract ALL entities ordered by primary metric descending (never drop categories alphabetically at 6)
  const entityTotalsForOrder = new Map<string, number>();
  for (const r of baseRows) {
    const name = mapping.entityCol ? String(r[mapping.entityCol] ?? 'Unassigned').trim() || 'Unassigned' : 'All Records';
    const v = mapping.volumeCol ? (getNumericValue(r, mapping.volumeCol) ?? 0) : 1;
    entityTotalsForOrder.set(name, (entityTotalsForOrder.get(name) || 0) + v);
  }

  const allEntities = Array.from(entityTotalsForOrder.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([name]) => name);
  const entities = allEntities;

  const filter1Options = mapping.filter1Col
    ? Array.from(new Set(baseRows.map((r) => String(r[mapping.filter1Col] ?? '').trim()).filter(Boolean))).sort()
    : [];

  const filter2Options = mapping.filter2Col
    ? Array.from(new Set(baseRows.map((r) => String(r[mapping.filter2Col] ?? '').trim()).filter(Boolean))).sort()
    : [];

  // Detect explicit currency metadata from sample values + column names
  const currencySymbolForCol = (col: string): string => {
    if (!col) return '';
    const profile = dataset.columnProfiles.find((p) => p.name === col);
    const samples = [
      ...(profile?.sampleValues || []),
      ...baseRows.slice(0, 25).map((r) => r[col]),
    ];
    return detectExplicitCurrency(col, samples).currencySymbol || '';
  };

  const financialColsMissingCurrency = inferred.numericCols.filter((col) => {
    const profile = dataset.columnProfiles.find((p) => p.name === col);
    const meta = detectExplicitCurrency(col, profile?.sampleValues || []);
    return meta.financialNameWithoutCurrency && !meta.currencySymbol;
  });
  const currencyNotice =
    financialColsMissingCurrency.length > 0
      ? `Currency not specified for ${financialColsMissingCurrency.slice(0, 3).map(prettifyColumnName).join(', ')}; showing unitless values.`
      : undefined;

  // Rows filtered only by secondary slicers (used for cross-entity comparison charts so all entities stay visible)
  const slicerRows = baseRows.filter((r) => {
    if (filters.filter1Value !== 'ALL' && mapping.filter1Col) {
      if (String(r[mapping.filter1Col] ?? '').trim() !== filters.filter1Value) return false;
    }
    if (filters.filter2Value !== 'ALL' && mapping.filter2Col) {
      if (String(r[mapping.filter2Col] ?? '').trim() !== filters.filter2Value) return false;
    }
    return true;
  });

  // Rows filtered by entity + secondary slicers (used for Spotlight, Hero Callouts, and Trend curve)
  const activeRows = slicerRows.filter((r) => {
    if (filters.selectedEntity !== 'ALL' && mapping.entityCol) {
      return (String(r[mapping.entityCol] ?? 'Unassigned').trim() || 'Unassigned') === filters.selectedEntity;
    }
    return true;
  });

  // Spotlight KPI
  const spotlightAgg: 'sum' | 'avg' = shouldUseAverage(mapping.spotlightMetricCol) ? 'avg' : 'sum';
  const spotlightValue = aggregateRows(activeRows, mapping.spotlightMetricCol, spotlightAgg);
  const spotlightBaseLabel = prettifyColumnName(mapping.spotlightMetricCol || 'Records');
  const spotlightLabel =
    spotlightAgg === 'sum' && !spotlightBaseLabel.toLowerCase().startsWith('total')
      ? `Total ${spotlightBaseLabel}`
      : spotlightBaseLabel;
  const spotlightFormatted = mapping.spotlightMetricCol
    ? formatInfographicNumber(
        spotlightValue,
        mapping.spotlightMetricCol,
        false,
        currencySymbolForCol(mapping.spotlightMetricCol)
      )
    : activeRows.length.toLocaleString();

  // Unique Hero Callout KPIs (1..4 unique metrics only; never duplicate columns)
  const uniqueCalloutCols = Array.from(new Set(mapping.calloutCols.filter(Boolean)));
  const callouts: InfographicCalloutMetric[] = uniqueCalloutCols.map((col, idx) => {
    const agg: 'sum' | 'avg' = shouldUseAverage(col) ? 'avg' : 'sum';
    const val = aggregateRows(activeRows, col, agg);
    return {
      id: `callout-${idx}`,
      column: col,
      label: prettifyColumnName(col),
      value: val,
      formattedValue: formatInfographicNumber(val, col, false, currencySymbolForCol(col)),
      aggregation: agg,
      iconKey: pickIconKey(col),
    };
  });

  // Helper to aggregate per entity over slicerRows without negative clipping or AVG share fabrication
  const groupByEntity = (
    col: string,
    mode: 'sum' | 'avg',
    options: { maxVisible?: number; includeOtherBucket?: boolean } = {}
  ): { bars: RankedEntityBar[]; fullTotal: number; hasNegative: boolean } => {
    const maxVisible = options.maxVisible ?? 6;
    const includeOtherBucket = options.includeOtherBucket ?? false;
    const sym = currencySymbolForCol(col);

    const buckets = new Map<string, RawRow[]>();
    for (const r of slicerRows) {
      const name = mapping.entityCol ? String(r[mapping.entityCol] ?? 'Unassigned').trim() || 'Unassigned' : 'Dataset';
      if (!buckets.has(name)) buckets.set(name, []);
      buckets.get(name)!.push(r);
    }

    const rawList = Array.from(buckets.entries()).map(([name, bucketRows]) => ({
      name,
      value: col ? aggregateRows(bucketRows, col, mode) : bucketRows.length,
      count: bucketRows.length,
    }));

    rawList.sort((a, b) => b.value - a.value);

    const hasNegative = rawList.some((item) => item.value < 0);
    const fullTotal = rawList.reduce((acc, item) => acc + item.value, 0);
    const canComputeShare = mode === 'sum' && !hasNegative && fullTotal > 0;

    const formatItem = (item: { name: string; value: number; count: number; isOther?: boolean }): RankedEntityBar => ({
      name: item.name,
      value: item.value,
      formattedValue: col ? formatInfographicNumber(item.value, col, mode === 'sum', sym) : item.count.toLocaleString(),
      sharePct: canComputeShare ? Number(((item.value / fullTotal) * 100).toFixed(2)) : undefined,
      count: item.count,
      isOther: item.isOther,
    });

    if (includeOtherBucket && canComputeShare && rawList.length > maxVisible) {
      const visibleCount = Math.max(1, maxVisible - 1);
      const head = rawList.slice(0, visibleCount);
      const tail = rawList.slice(visibleCount);
      const otherValue = tail.reduce((acc, item) => acc + item.value, 0);
      const otherCount = tail.reduce((acc, item) => acc + item.count, 0);
      return {
        bars: [
          ...head.map(formatItem),
          formatItem({
            name: `Other (${tail.length})`,
            value: otherValue,
            count: otherCount,
            isOther: true,
          }),
        ],
        fullTotal,
        hasNegative,
      };
    }

    return {
      bars: rawList.slice(0, maxVisible).map(formatItem),
      fullTotal,
      hasNegative,
    };
  };

  // Card 1: Ranked horizontal bars (Rating / Score / Secondary KPI)
  const ratingAgg: 'sum' | 'avg' = shouldUseAverage(mapping.ratingCol) ? 'avg' : 'sum';
  const ratingBars = groupByEntity(mapping.ratingCol, ratingAgg, { maxVisible: 6 }).bars;
  const ratingTitle = mapping.entityCol && mapping.ratingCol
    ? `${prettifyColumnName(mapping.entityCol)} ${prettifyColumnName(mapping.ratingCol)}s`.replace(/ss$/i, 's')
    : prettifyColumnName(mapping.ratingCol || 'Performance Score');
  const ratingSubtitle =
    ratingAgg === 'avg'
      ? `Average ${prettifyColumnName(mapping.ratingCol).toLowerCase()} by ${prettifyColumnName(mapping.entityCol || 'segment').toLowerCase()}`
      : `Total ${prettifyColumnName(mapping.ratingCol).toLowerCase()} by ${prettifyColumnName(mapping.entityCol || 'segment').toLowerCase()}`;

  // Card 2: Smooth Gradient Spline Trend — multi-year safe YYYY-MM keys
  const trendMap = new Map<string, { periodKey: string; label: string; shortLabel: string; order: number; rows: RawRow[] }>();
  if (mapping.dateCol) {
    for (const r of activeRows) {
      const parsed = parseMonthOrPeriod(r[mapping.dateCol]);
      const key = parsed ? parsed.key : String(r[mapping.dateCol] ?? 'Period').trim() || 'Period';
      if (!trendMap.has(key)) {
        trendMap.set(key, {
          periodKey: key,
          label: parsed ? parsed.label : key,
          shortLabel: parsed ? parsed.shortLabel : key.slice(0, 10),
          order: parsed ? parsed.order : trendMap.size + 1,
          rows: [],
        });
      }
      trendMap.get(key)!.rows.push(r);
    }
  } else if (mapping.filter1Col) {
    for (const r of activeRows) {
      const key = String(r[mapping.filter1Col] ?? 'Group').trim() || 'Group';
      if (!trendMap.has(key)) {
        trendMap.set(key, {
          periodKey: key,
          label: key,
          shortLabel: key.length > 10 ? `${key.slice(0, 9)}…` : key,
          order: trendMap.size + 1,
          rows: [],
        });
      }
      trendMap.get(key)!.rows.push(r);
    }
  }

  const trendPoints: TrendPoint[] = Array.from(trendMap.values())
    .sort((a, b) => a.order - b.order)
    .slice(-12)
    .map((bucket) => {
      const val = mapping.volumeCol ? aggregateRows(bucket.rows, mapping.volumeCol, spotlightAgg) : bucket.rows.length;
      return {
        periodKey: bucket.periodKey,
        label: bucket.label,
        shortLabel: bucket.shortLabel,
        value: Number(val.toFixed(2)),
        formattedValue: val >= 1000 ? formatShortAxisTick(val) : String(Math.round(val)),
        order: bucket.order,
      };
    });

  const trendTitle = mapping.dateCol
    ? `Monthly ${prettifyColumnName(mapping.volumeCol || 'Activity')} Trend`
    : `${prettifyColumnName(mapping.volumeCol || 'Activity')} by ${prettifyColumnName(mapping.filter1Col || 'Group')}`;
  const trendSubtitle = `${spotlightLabel} across ${mapping.dateCol ? 'observed chronological periods' : prettifyColumnName(mapping.filter1Col || 'segments').toLowerCase()}`;

  // Card 3: Ranked Vertical Columns
  const volumeBars = groupByEntity(mapping.volumeCol, 'sum', { maxVisible: 6 }).bars;
  const volumeTitle = `${prettifyColumnName(mapping.volumeCol || 'Records')} by ${prettifyColumnName(mapping.entityCol || 'Category')}`;
  const volumeSubtitle = `Comparative ${prettifyColumnName(mapping.volumeCol || 'volume').toLowerCase()} across ${prettifyColumnName(mapping.entityCol || 'entities').toLowerCase()}s`;

  // Card 4: Center-Total Ring Donut (true full-dataset total + Other bucket when additive & non-negative)
  const shareGrouped = groupByEntity(mapping.shareCol, 'sum', { maxVisible: 5, includeOtherBucket: true });
  const shareBars = shareGrouped.bars;
  const shareTotal = shareGrouped.fullTotal;
  const shareUnavailableReason = shareGrouped.hasNegative
    ? `Part-to-whole shares are unavailable because ${prettifyColumnName(mapping.shareCol || 'metric')} contains negative values.`
    : shareTotal <= 0
    ? `Part-to-whole shares require a positive net total.`
    : undefined;
  const shareTotalFormatted = formatInfographicNumber(
    shareTotal,
    mapping.shareCol,
    true,
    currencySymbolForCol(mapping.shareCol)
  );
  const shareTitle = `${prettifyColumnName(mapping.shareCol || 'Value')} by ${prettifyColumnName(mapping.entityCol || 'Category')}`;
  const shareSubtitle = shareUnavailableReason
    ? shareUnavailableReason
    : `Full-total share of ${prettifyColumnName(mapping.shareCol || 'total').toLowerCase()} across all ${allEntities.length} ${prettifyColumnName(mapping.entityCol || 'segment').toLowerCase()}s`;

  const isSyntheticDemo = Boolean(dataset.isSyntheticDemo || /synthetic_demo/i.test(dataset.filename));

  // Clean editorial brand & headline generation
  const cleanFileBase = dataset.filename
    .replace(/\.(csv|xlsx|xls|json|tsv)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(analytics|dashboard|data|dataset|report)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  const brandSource = cleanFileBase || dataset.domain?.inferredDomain || 'Enterprise Analytics';
  const words = brandSource.split(' ').filter(Boolean);
  const headlinePrimary = words.length > 1 ? words.slice(0, -1).join(' ') : 'Executive';
  const headlineAccent = words.length > 0 ? words[words.length - 1] : 'Analytics';

  const subtitleParts = [
    isSyntheticDemo ? 'SYNTHETIC DEMO DATA' : 'PERFORMANCE',
    prettifyColumnName(mapping.volumeCol).toUpperCase().split(' ')[0],
    prettifyColumnName(mapping.filter1Col || mapping.entityCol).toUpperCase().split(' ')[0],
    prettifyColumnName(mapping.ratingCol).toUpperCase().split(' ')[0],
  ].filter(Boolean);

  return {
    detectedHeroStyle,
    isSyntheticDemo,
    shareUnavailableReason,
    brandTitle: brandSource.toUpperCase(),
    brandSubtitle: [...new Set(subtitleParts)].slice(0, 4).join(' · '),
    headlinePrefix: 'Explore',
    headlinePrimary,
    headlineAccent,
    description: `Compare performance, ${prettifyColumnName(mapping.volumeCol).toLowerCase()}, ${prettifyColumnName(mapping.ratingCol).toLowerCase()} and more across ${brandSource.toLowerCase()}.`,
    currencyNotice,
    mapping,
    availableCategoricalCols: inferred.categoricalCols,
    availableNumericCols: inferred.numericCols,
    availableDateCols: inferred.dateCols,
    entities,
    allEntities,
    filter1Options,
    filter2Options,
    activeRowCount: activeRows.length,
    totalRowCount: baseRows.length,
    spotlightLabel,
    spotlightValue,
    spotlightFormatted,
    callouts,
    ratingTitle,
    ratingSubtitle,
    ratingBars,
    trendTitle,
    trendSubtitle,
    trendPoints,
    volumeTitle,
    volumeSubtitle,
    volumeBars,
    shareTitle,
    shareSubtitle,
    shareTotalFormatted,
    shareSlices: shareBars,
  };
}

/**
 * Generates a synthetic demonstration Indian Airlines dataset so users can explore
 * the Infographic Studio before uploading their own files. Always tagged as Synthetic Demo Data.
 */
export function createIndianAirlinesShowcaseRows(): { filename: string; rows: RawRow[]; isSyntheticDemo: true } {
  const airlines = [
    { name: 'Air India', capacity: 382.4, co2: 248.6, fuel: 342.8, duration: 156.2, rating: 4.11, paxBase: 480, profitBase: 2.67 },
    { name: 'IndiGo', capacity: 368.0, co2: 214.2, fuel: 358.4, duration: 138.5, rating: 4.07, paxBase: 432, profitBase: 0.83 },
    { name: 'SpiceJet', capacity: 344.5, co2: 229.8, fuel: 318.6, duration: 134.0, rating: 3.75, paxBase: 242, profitBase: 0.45 },
    { name: 'Akasa Air', capacity: 356.2, co2: 218.5, fuel: 349.2, duration: 141.8, rating: 4.06, paxBase: 162, profitBase: 0.40 },
    { name: 'Star Air', capacity: 354.0, co2: 235.37, fuel: 323.29, duration: 142.4, rating: 3.99, paxBase: 15, profitBase: 0.01 },
  ];

  const routes = [
    { route: 'AMD → COK', destination: 'Kochi' },
    { route: 'DEL → BOM', destination: 'Mumbai' },
    { route: 'BLR → GOI', destination: 'Goa' },
    { route: 'HYD → MAA', destination: 'Chennai' },
    { route: 'CCU → DEL', destination: 'Delhi' },
    { route: 'PNQ → BLR', destination: 'Bengaluru' },
  ];

  const months = [
    { name: 'August', date: '2025-08-15', factor: 0.86 },
    { name: 'September', date: '2025-09-15', factor: 1.48 },
    { name: 'October', date: '2025-10-15', factor: 0.72 },
    { name: 'December', date: '2025-12-15', factor: 1.12 },
  ];

  const rows: RawRow[] = [];
  let idCounter = 1001;

  for (let aIdx = 0; aIdx < airlines.length; aIdx++) {
    const airline = airlines[aIdx];
    for (let mIdx = 0; mIdx < months.length; mIdx++) {
      const month = months[mIdx];
      for (let rIdx = 0; rIdx < routes.length; rIdx++) {
        const rt = routes[rIdx];
        // Deterministic wave variation per route/month
        const wave = ((aIdx * 7 + mIdx * 13 + rIdx * 5) % 9 - 4) * 0.018;
        const starMonthMultiplier =
          airline.name === 'Star Air'
            ? mIdx === 0 ? 0.42 : mIdx === 1 ? 1.09 : mIdx === 2 ? 0.0 : 0.44
            : month.factor;

        const passengers = Math.max(
          0,
          Math.round(airline.paxBase * starMonthMultiplier * (1 + wave))
        );
        const estimatedProfitM = Number(
          (airline.profitBase * (0.9 + (mIdx % 2) * 0.2) * (1 + wave)).toFixed(3)
        );

        rows.push({
          Flight_ID: `IA-${idCounter++}`,
          Date: month.date,
          Month: month.name,
          Airline: airline.name,
          Route: rt.route,
          Destination_City: rt.destination,
          Passengers: passengers,
          Passenger_Capacity: Number((airline.capacity * (1 + wave * 0.25)).toFixed(1)),
          CO2_Per_Passenger_kg: Number((airline.co2 * (1 - wave * 0.2)).toFixed(2)),
          Fuel_Efficiency: Number((airline.fuel * (1 + wave * 0.2)).toFixed(2)),
          Avg_Flight_Duration: Number((airline.duration * (1 + wave * 0.3)).toFixed(2)),
          Customer_Rating: Number(Math.min(5, Math.max(3, airline.rating + wave * 0.4)).toFixed(2)),
          Estimated_Profit_M: estimatedProfitM,
        });
      }
    }
  }

  return {
    filename: 'Indian_Airlines_Synthetic_Demo.csv',
    rows,
    isSyntheticDemo: true,
  };
}
