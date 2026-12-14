/**
 * AURA Dashboard Calculation, Filter, Chart & CSV Export Test Suite
 * Verifies deterministic date sorting, calendar-month KPI comparisons,
 * template differentiation, scatter/histogram/stacked-bar engines,
 * filter normalization, invalid-date handling, and CSV formula sanitization.
 */

import {
  computeVisualData,
  computeKpiMetrics,
  generateAutoDashboard,
  filterDashboardRows,
  buildSanitizedCsv,
  detectCurrencySymbol,
  RECORD_COUNT_METRIC,
} from '../src/lib/dashboardVisualEngine.ts';
import { computeInfographicDashboard } from '../src/lib/infographicEngine.ts';
import { computeDashboardEngine } from '../src/lib/dashboardEngine.ts';
import {
  buildDatasetSemanticProfile,
  detectExplicitCurrency,
  parseNumericOrNull,
} from '../src/lib/dashboard/semanticProfile.ts';
import { buildDashboardFacts } from '../src/lib/dashboard/dashboardFactEngine.ts';
import { checkVisualFitness } from '../src/lib/dashboard/visualFitnessEngine.ts';
import { SUPPORTED_VISUAL_TYPES, VISUAL_CATALOG } from '../src/lib/dashboard/visualCatalog.ts';
import {
  buildDeterministicDashboardSpec,
  validateDashboardSpec,
} from '../src/lib/dashboard/spec.ts';
import type { DatasetState, RawRow } from '../src/types.ts';
import type { VisualConfig } from '../src/components/dashboard/types.ts';

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, name: string, details?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [PASS] ${name}`);
  } else {
    failedTests++;
    console.error(`  ✗ [FAIL] ${name}`);
    if (details) console.error(`    Details: ${details}`);
  }
}

console.log('\n==========================================================');
console.log('  AURA DASHBOARD CALCULATION & FILTER ENGINE TEST SUITE');
console.log('==========================================================\n');

// ---------------------------------------------------------------------------
// SUITE 1: Chronological Date Chart Sorting & Latest-N Windowing
// ---------------------------------------------------------------------------
console.log('▶ SUITE 1: Chronological Date Chart Sorting & Windowing');
{
  // Deliberately unsorted dates whose metric values are inversely ordered
  const rows: RawRow[] = [
    { order_date: '2025-01-04', revenue: 10 },
    { order_date: '2025-01-01', revenue: 500 },
    { order_date: '2025-01-05', revenue: 5 },
    { order_date: '2025-01-02', revenue: 400 },
    { order_date: '2025-01-03', revenue: 300 },
  ];
  const cfg: VisualConfig = {
    id: 'v-date',
    title: 'Revenue Trend',
    type: 'area',
    metricCol: 'revenue',
    dimensionCol: 'order_date',
    aggregation: 'SUM',
    sort: 'ASC',
    sortBy: 'DATE',
    limit: 3,
    width: 2,
    showLegend: false,
    showDataLabels: false,
  };

  const res = computeVisualData(rows, cfg);
  const dates = res.data.map((d) => d.name);
  assert(
    JSON.stringify(dates) === JSON.stringify(['2025-01-03', '2025-01-04', '2025-01-05']),
    'Date chart sorts chronologically and keeps latest N periods (not smallest metric values)',
    `got=${JSON.stringify(dates)}`
  );
  assert(
    res.data[0].value === 300 && res.data[1].value === 10 && res.data[2].value === 5,
    'Date chart preserves exact metric values for each chronological period'
  );
}

// ---------------------------------------------------------------------------
// SUITE 2: Strict Calendar-Month KPI Comparisons (No Row-Half Splitting)
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 2: Calendar-Month KPI Computation');
{
  // 10 small rows in Jan totaling 100; 2 large rows in Feb totaling 200 -> true MoM = +100%
  const unevenRows: RawRow[] = [
    ...Array.from({ length: 10 }, (_, i) => ({
      order_date: `2025-01-${String(i + 1).padStart(2, '0')}`,
      revenue: 10,
    })),
    { order_date: '2025-02-05', revenue: 120 },
    { order_date: '2025-02-18', revenue: 80 },
  ];

  const kpi = computeKpiMetrics(unevenRows, 'revenue', 'order_date', '$');
  assert(
    kpi.currentValue === 300,
    'KPI total reflects exact sum across all rows (300)',
    `got=${kpi.currentValue}`
  );
  assert(
    kpi.hasComparison === true && kpi.changePct === 100,
    'KPI computes +100% calendar-month growth instead of row-half split',
    `hasComparison=${kpi.hasComparison}, changePct=${kpi.changePct}, label=${kpi.comparisonLabel}`
  );
  assert(
    kpi.previousValue === 100 && kpi.latestPeriodValue === 200,
    'KPI tracks prior month (100) and latest month (200) accurately'
  );
  assert(
    kpi.sparkline.length === 2 && kpi.sparkline[0] === 100 && kpi.sparkline[1] === 200,
    'KPI sparkline matches calendar monthly buckets',
    `sparkline=${JSON.stringify(kpi.sparkline)}`
  );

  // Zero prior-month baseline
  const zeroBaselineRows: RawRow[] = [
    { order_date: '2025-01-10', revenue: 0 },
    { order_date: '2025-02-10', revenue: 250 },
  ];
  const zeroKpi = computeKpiMetrics(zeroBaselineRows, 'revenue', 'order_date');
  assert(
    zeroKpi.changePct === null && zeroKpi.hasComparison === false,
    'Zero prior-month baseline returns changePct=null instead of fabricated +100%',
    `changePct=${zeroKpi.changePct}`
  );

  // Missing immediately preceding month (gap: Jan -> Mar)
  const gapRows: RawRow[] = [
    { order_date: '2025-01-15', revenue: 100 },
    { order_date: '2025-03-15', revenue: 300 },
  ];
  const gapKpi = computeKpiMetrics(gapRows, 'revenue', 'order_date');
  assert(
    gapKpi.changePct === null && gapKpi.hasComparison === false && gapKpi.comparisonLabel.includes('2025-02'),
    'Missing prior calendar month reports explicit no-prior-month state',
    `label=${gapKpi.comparisonLabel}`
  );

  // Single calendar month / no date column
  const singleMonthKpi = computeKpiMetrics(
    [{ order_date: '2025-04-01', revenue: 500 }],
    'revenue',
    'order_date'
  );
  assert(
    singleMonthKpi.changePct === null && singleMonthKpi.hasComparison === false,
    'Single calendar month returns changePct=null'
  );
  const noDateKpi = computeKpiMetrics([{ revenue: 500 }], 'revenue');
  assert(
    noDateKpi.changePct === null && noDateKpi.sparkline.length === 0,
    'No date column returns changePct=null and empty sparkline'
  );
}

// ---------------------------------------------------------------------------
// SUITE 3: Currency Metadata Detection & Template Differentiation
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 3: Currency Metadata & Dashboard Templates');
{
  assert(detectCurrencySymbol('revenue') === '', 'Unitless revenue column does not default to ₹');
  assert(detectCurrencySymbol('revenue_usd') === '$', 'Detects $ from USD column name');
  assert(detectCurrencySymbol('price_eur') === '€', 'Detects € from EUR column name');
  assert(detectCurrencySymbol('total_inr') === '₹', 'Detects ₹ only when explicitly indicated');

  // Text-only dataset (zero numeric columns) falls back to RECORD_COUNT_METRIC
  const textOnlyDataset = {
    filename: 'tickets.csv',
    cleanedRows: [
      { created_date: '2025-01-01', status: 'Open', team: 'Core' },
      { created_date: '2025-01-02', status: 'Closed', team: 'Core' },
      { created_date: '2025-02-01', status: 'Open', team: 'Platform' },
    ],
    columnProfiles: [
      { name: 'created_date', inferredType: 'date', semanticCategory: 'DATE', sampleValues: ['2025-01-01'] },
      { name: 'status', inferredType: 'string', semanticCategory: 'CATEGORY', sampleValues: ['Open'] },
      { name: 'team', inferredType: 'string', semanticCategory: 'DIMENSION', sampleValues: ['Core'] },
    ],
  } as unknown as DatasetState;

  const textDash = generateAutoDashboard(textOnlyDataset, 'Executive');
  assert(
    textDash.kpiMetrics[0] === RECORD_COUNT_METRIC,
    'Datasets without numeric columns fall back cleanly to RECORD_COUNT_METRIC'
  );
  assert(
    textDash.dateCol === 'created_date',
    'Auto-generated dashboard propagates detected dateCol'
  );
  const textCountKpi = computeKpiMetrics(textOnlyDataset.cleanedRows, RECORD_COUNT_METRIC, 'created_date');
  assert(
    textCountKpi.currentValue === 3 && textCountKpi.changePct === -50,
    'RECORD_COUNT_METRIC counts rows accurately (2 in Jan -> 1 in Feb = -50%)',
    `current=${textCountKpi.currentValue}, changePct=${textCountKpi.changePct}`
  );

  // Differentiated templates
  const salesDataset = {
    filename: 'orders.csv',
    cleanedRows: [
      { order_date: '2025-01-10', category: 'Cloud', region: 'North', segment: 'Enterprise', revenue_usd: 1000, profit_usd: 300 },
      { order_date: '2025-02-10', category: 'AI', region: 'South', segment: 'SMB', revenue_usd: 1500, profit_usd: 450 },
    ],
    columnProfiles: [
      { name: 'order_date', inferredType: 'date', semanticCategory: 'DATE', sampleValues: ['2025-01-10'] },
      { name: 'category', inferredType: 'string', semanticCategory: 'CATEGORY', sampleValues: ['Cloud'] },
      { name: 'region', inferredType: 'string', semanticCategory: 'LOCATION', sampleValues: ['North'] },
      { name: 'segment', inferredType: 'string', semanticCategory: 'DIMENSION', sampleValues: ['Enterprise'] },
      { name: 'revenue_usd', inferredType: 'number', semanticCategory: 'CURRENCY', sampleValues: [1000] },
      { name: 'profit_usd', inferredType: 'number', semanticCategory: 'CURRENCY', sampleValues: [300] },
    ],
  } as unknown as DatasetState;

  const execDash = generateAutoDashboard(salesDataset, 'Executive');
  const salesDash = generateAutoDashboard(salesDataset, 'Sales');
  const opsDash = generateAutoDashboard(salesDataset, 'Operations');
  assert(
    execDash.visuals.map((v) => v.type).join(',') !== salesDash.visuals.map((v) => v.type).join(',') &&
      salesDash.visuals.map((v) => v.type).join(',') !== opsDash.visuals.map((v) => v.type).join(','),
    'Executive, Sales, and Operations templates produce distinct visual layouts'
  );
  assert(
    salesDash.currencySymbol === '$',
    'Propagates detected $ currency symbol without hardcoding ₹'
  );
}

// ---------------------------------------------------------------------------
// SUITE 4: Scatter Stratified Sampling, Histogram & Stacked-Bar Engines
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 4: Scatter, Histogram & Stacked-Bar Aggregation');
{
  const bigRows: RawRow[] = Array.from({ length: 1000 }, (_, i) => ({
    x_metric: i,
    y_metric: i * 2,
    category: i % 2 === 0 ? 'Alpha' : 'Beta',
    region: i % 3 === 0 ? 'East' : 'West',
  }));

  const scatterRes = computeVisualData(bigRows, {
    id: 'v-scatter',
    title: 'Dispersion',
    type: 'scatter',
    dimensionCol: 'x_metric',
    metricCol: 'y_metric',
    secondaryDimensionCol: 'category',
    aggregation: 'SUM',
    sort: 'DESC',
    width: 4,
    showLegend: false,
    showDataLabels: false,
  });
  const maxSampledX = Math.max(...scatterRes.data.map((d) => Number(d.x)));
  assert(
    scatterRes.data.length === 300 && maxSampledX > 900,
    'Scatter uses stratified sampling across full 1000-row range (not just first 300 rows)',
    `len=${scatterRes.data.length}, maxX=${maxSampledX}`
  );
  assert(
    scatterRes.data.every((d) => !d.name.startsWith('Point ') && d.categoryCol === 'category'),
    'Scatter attaches real category metadata and never emits synthetic "Point N" labels'
  );

  const histRes = computeVisualData(bigRows, {
    id: 'v-hist',
    title: 'Distribution',
    type: 'histogram',
    dimensionCol: 'y_metric',
    metricCol: 'y_metric',
    aggregation: 'COUNT',
    sort: 'ASC',
    width: 2,
    showLegend: false,
    showDataLabels: false,
  });
  const totalFreq = histRes.data.reduce((s, d) => s + d.value, 0);
  assert(
    histRes.hasData && histRes.data.length >= 5 && totalFreq === 1000,
    'Histogram bins cover all 1000 observations exactly',
    `bins=${histRes.data.length}, totalFreq=${totalFreq}`
  );

  const stackedRes = computeVisualData(bigRows.slice(0, 12), {
    id: 'v-stack',
    title: 'Stacked',
    type: 'stacked-bar',
    dimensionCol: 'category',
    secondaryDimensionCol: 'region',
    metricCol: 'y_metric',
    aggregation: 'SUM',
    sort: 'DESC',
    width: 2,
    showLegend: true,
    showDataLabels: false,
  });
  assert(
    stackedRes.hasData &&
      Array.isArray(stackedRes.seriesKeys) &&
      stackedRes.seriesKeys.includes('East') &&
      stackedRes.seriesKeys.includes('West'),
    'Stacked bar pivots secondary dimension into explicit seriesKeys'
  );
}

// ---------------------------------------------------------------------------
// SUITE 5: Filter Normalization, Invalid-Date Handling & CSV Injection Safety
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 5: Filter Normalization, Invalid Dates & CSV Safety');
{
  const messyRows: RawRow[] = [
    { region: ' North ', order_date: 'not-a-date', sales: 100 },
    { region: 'north', order_date: 'also-invalid', sales: 200 },
    { region: 'South', order_date: 'invalid', sales: 300 },
  ];

  const dimFiltered = filterDashboardRows(
    messyRows,
    [{ id: 'f1', column: 'region', label: 'Region', type: 'dimension', selectedValues: ['North'] }],
    null
  );
  assert(
    dimFiltered.rows.length === 2,
    'Dimension filter matches whitespace-padded and differently-cased values (" North ", "north")',
    `matched=${dimFiltered.rows.length}`
  );

  const crossFiltered = filterDashboardRows(messyRows, [], {
    dimensionCol: 'region',
    value: 'NORTH',
    sourceVisualId: 'v1',
  });
  assert(
    crossFiltered.rows.length === 2,
    'Cross-filter normalizes whitespace and case consistently'
  );

  const invalidDateFiltered = filterDashboardRows(
    messyRows,
    [{ id: 'f-date', column: 'order_date', label: 'Date', type: 'date', selectedValues: [], datePreset: 'LAST_30' }],
    null
  );
  assert(
    invalidDateFiltered.rows.length === 0 && invalidDateFiltered.dateFilterNotice !== null,
    'Invalid date column under date preset returns 0 rows and explicit warning notice (never silently bypassed)'
  );

  const dangerousCsv = buildSanitizedCsv([
    { '=Header': '=CMD|"/C calc"!A0', normal: '+1+1', minus: '-2+3', at: '@SUM(A1:A5)' },
  ]);
  const lines = dangerousCsv.split('\n');
  assert(
    lines[0].startsWith(`"'=Header"`),
    'CSV header starting with "=" is neutralized with leading apostrophe',
    `header=${lines[0]}`
  );
  assert(
    lines[1].includes(`"'=CMD`) &&
      lines[1].includes(`"'+1+1"`) &&
      lines[1].includes(`"'-2+3"`) &&
      lines[1].includes(`"'@SUM(A1:A5)"`),
    'CSV cells starting with =, +, -, @ are neutralized against spreadsheet formula injection',
    `row=${lines[1]}`
  );
}

// ---------------------------------------------------------------------------
// SUITE 6: Infographic Engine Correctness (Multi-Year, Full-Denominator, Callouts, Currency)
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 6: Infographic Engine Correctness');
{
  const multiYearEntities = [
    'Entity_A', 'Entity_B', 'Entity_C', 'Entity_D',
    'Entity_E', 'Entity_F', 'Entity_G', 'Entity_H',
  ];
  const rows: RawRow[] = multiYearEntities.map((ent, idx) => ({
    order_date: idx % 2 === 0 ? '2024-01-15' : '2025-01-15',
    brand: ent,
    region: idx < 4 ? 'North' : 'South',
    revenue: (idx + 1) * 100, // 100..800 -> total 3600
    rating: 4 + (idx % 2) * 0.5,
  }));

  const ds = {
    filename: 'multiyear_sales.csv',
    cleanedRows: rows,
    columnProfiles: [
      { name: 'order_date', inferredType: 'date', semanticCategory: 'DATE', sampleValues: ['2024-01-15', '2025-01-15'] },
      { name: 'brand', inferredType: 'string', semanticCategory: 'CATEGORY', sampleValues: ['Entity_A'] },
      { name: 'region', inferredType: 'string', semanticCategory: 'LOCATION', sampleValues: ['North'] },
      { name: 'revenue', inferredType: 'number', semanticCategory: 'MEASURE', sampleValues: [100, 800] },
      { name: 'rating', inferredType: 'number', semanticCategory: 'MEASURE', sampleValues: [4, 4.5] },
    ],
  } as unknown as DatasetState;

  const info = computeInfographicDashboard(ds, {}, {
    selectedEntity: 'ALL',
    filter1Value: 'ALL',
    filter2Value: 'ALL',
  });

  // Multi-year January buckets must stay separate (YYYY-MM), never merged into one "Jan"
  const trendLabels = info.trendPoints.map((t) => t.label);
  assert(
    info.trendPoints.length === 2 &&
      trendLabels.some((l) => l.includes('2024')) &&
      trendLabels.some((l) => l.includes('2025')),
    'Multi-year dates (2024-01 vs 2025-01) stay in separate YYYY-MM buckets',
    `labels=${JSON.stringify(trendLabels)}`
  );

  // Full-denominator donut share + Other collapse across 8 entities
  const otherSlice = info.shareSlices.find((s) => s.name.startsWith('Other'));
  const shareSum = info.shareSlices.reduce((s, x) => s + x.sharePct, 0);
  const topSlice = info.shareSlices[0];
  assert(
    Boolean(otherSlice) &&
      Math.abs(shareSum - 100) <= 0.6 &&
      Math.abs(topSlice.sharePct - (800 / 3600) * 100) < 0.5,
    'Donut shares compute against the full denominator across 8 entities and collapse tail into Other',
    `slices=${JSON.stringify(info.shareSlices.map((s) => ({ name: s.name, sharePct: s.sharePct })))}`
  );

  // Full ranked entity selector (not truncated to 6 alphabetically)
  assert(
    info.allEntities.length === 8 && info.allEntities[0] === 'Entity_H',
    'allEntities includes all 8 entities sorted by primary metric descending',
    `allEntities=${JSON.stringify(info.allEntities)}`
  );

  // Only 2 numeric columns exist -> must produce <= 2 unique callouts (never padded to 4 duplicates)
  const calloutCols = info.callouts.map((c) => c.column);
  assert(
    info.callouts.length === 2 && new Set(calloutCols).size === 2,
    'Dataset with 2 numeric columns produces 2 unique callouts (never padded with duplicates)',
    `callouts=${JSON.stringify(calloutCols)}`
  );

  // Unitless revenue column must not fabricate "$"
  assert(
    !info.spotlightFormatted.includes('$') &&
      !detectExplicitCurrency('revenue').currencySymbol &&
      detectExplicitCurrency('revenue_usd').currencySymbol === '$',
    'Unitless revenue avoids fabricated "$" while explicit revenue_usd detects "$"',
    `spotlight=${info.spotlightFormatted}`
  );
}

// ---------------------------------------------------------------------------
// SUITE 7: International Parsing, Data Completeness & Advanced Filters
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 7: International Parsing, Completeness & Advanced Filters');
{
  assert(parseNumericOrNull('$1,250.50') === 1250.5, 'Parses US currency "$1,250.50" -> 1250.5');
  assert(parseNumericOrNull('1.250,50') === 1250.5, 'Parses EU format "1.250,50" -> 1250.5');
  assert(parseNumericOrNull('(420.25)') === -420.25, 'Parses accounting negative "(420.25)" -> -420.25');
  assert(parseNumericOrNull('') === null && parseNumericOrNull('N/A') === null, 'Blank and "N/A" return null instead of 0');

  const engineData = computeDashboardEngine(
    [
      { order_date: '2025-01-10', category: 'A', sales: 100, profit: 30 },
      { order_date: '2025-02-10', category: 'B', sales: 200, profit: 50 },
    ],
    'sales',
    'profit',
    'order_date',
    'category'
  );
  assert(
    engineData.strategic.completenessLabel === 'Data completeness' &&
      engineData.strategic.completenessPct === 100,
    'Dashboard engine reports honest "Data completeness" instead of fabricated executive health score',
    `label=${engineData.strategic.completenessLabel}, pct=${engineData.strategic.completenessPct}`
  );

  // Numeric range + custom date range filters
  const filterRows: RawRow[] = [
    { order_date: '2025-01-05', amount: 50, region: 'North' },
    { order_date: '2025-02-15', amount: 150, region: 'North' },
    { order_date: '2025-03-25', amount: 300, region: 'South' },
  ];
  const numericFiltered = filterDashboardRows(
    filterRows,
    [{ id: 'f-num', column: 'amount', label: 'Amount', type: 'numeric', selectedValues: [], numericRange: { min: 100, max: 250 } }],
    null
  );
  assert(
    numericFiltered.rows.length === 1 && numericFiltered.rows[0].amount === 150,
    'Numeric range filter enforces min/max bounds accurately'
  );

  const dateRangeFiltered = filterDashboardRows(
    filterRows,
    [{ id: 'f-dr', column: 'order_date', label: 'Date', type: 'date', selectedValues: [], dateRange: { start: '2025-02-01', end: '2025-03-31' } }],
    null
  );
  assert(
    dateRangeFiltered.rows.length === 2,
    'Custom dateRange filter enforces start/end bounds accurately',
    `matched=${dateRangeFiltered.rows.length}`
  );
}

// ---------------------------------------------------------------------------
// SUITE 8: Semantic Profile, Fact Engine & Visual Fitness
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 8: Semantic Profile, Fact Engine & Visual Fitness');
{
  const richRows: RawRow[] = [
    { order_id: 1001, order_date: '2025-01-10', region: 'North', revenue: 500, profit: -40, margin_pct: 12 },
    { order_id: 1002, order_date: '2025-02-10', region: 'South', revenue: 700, profit: 120, margin_pct: 17 },
  ];
  const ds = {
    filename: 'orders_semantics.csv',
    cleanedRows: richRows,
    columnProfiles: [
      { name: 'order_id', inferredType: 'number', semanticCategory: 'ID', sampleValues: [1001, 1002] },
      { name: 'order_date', inferredType: 'date', semanticCategory: 'DATE', sampleValues: ['2025-01-10'] },
      { name: 'region', inferredType: 'string', semanticCategory: 'LOCATION', sampleValues: ['North'] },
      { name: 'revenue', inferredType: 'number', semanticCategory: 'MEASURE', sampleValues: [500, 700] },
      { name: 'profit', inferredType: 'number', semanticCategory: 'MEASURE', sampleValues: [-40, 120] },
      { name: 'margin_pct', inferredType: 'number', semanticCategory: 'PERCENTAGE', sampleValues: [12, 17] },
    ],
  } as unknown as DatasetState;

  const profile = buildDatasetSemanticProfile(ds);
  const idCol = profile.columns.find((c) => c.name === 'order_id');
  const ratioCol = profile.columns.find((c) => c.name === 'margin_pct');
  assert(
    idCol?.role === 'id' && idCol.isAdditive === false,
    'Semantic profile classifies order_id as non-additive ID',
    `role=${idCol?.role}, isAdditive=${idCol?.isAdditive}`
  );
  assert(
    ratioCol?.role === 'ratio' && ratioCol.isAdditive === false,
    'Semantic profile classifies margin_pct as non-additive ratio',
    `role=${ratioCol?.role}, isAdditive=${ratioCol?.isAdditive}`
  );

  const facts = buildDashboardFacts(richRows, profile);
  const lineCheck = checkVisualFitness('line', profile, facts, {
    dimensionCol: 'order_date',
    metricCol: 'revenue',
    aggregation: 'SUM',
  });
  assert(
    lineCheck.eligible === false,
    'VisualFitnessEngine rejects line chart when dataset has fewer than 4 chronological periods',
    `rationale=${lineCheck.rationale}`
  );

  const donutCheck = checkVisualFitness('donut', profile, facts, {
    dimensionCol: 'region',
    metricCol: 'profit',
    aggregation: 'SUM',
  });
  assert(
    donutCheck.eligible === false,
    'VisualFitnessEngine rejects donut chart when metric contains negative values',
    `rationale=${donutCheck.rationale}`
  );

  const sumIdCheck = checkVisualFitness('bar', profile, facts, {
    dimensionCol: 'region',
    metricCol: 'order_id',
    aggregation: 'SUM',
  });
  assert(
    sumIdCheck.eligible === false,
    'VisualFitnessEngine rejects SUM aggregation on identifier column'
  );

  assert(
    SUPPORTED_VISUAL_TYPES.length === 11 &&
      VISUAL_CATALOG.some((v) => v.type === 'kpi') &&
      VISUAL_CATALOG.some((v) => v.type === 'stacked-bar') &&
      VISUAL_CATALOG.some((v) => v.type === 'histogram') &&
      VISUAL_CATALOG.some((v) => v.type === 'ai-insight'),
    'VISUAL_CATALOG exposes all 11 supported visual types including kpi, stacked-bar, histogram, and ai-insight',
    `count=${SUPPORTED_VISUAL_TYPES.length}`
  );
}

// ---------------------------------------------------------------------------
// SUITE 9: DashboardSpec Validator & Deterministic Fallback
// ---------------------------------------------------------------------------
console.log('\n▶ SUITE 9: DashboardSpec Validator & Deterministic Fallback');
{
  const months = ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05'];
  const rows: RawRow[] = months.flatMap((m, i) => [
    { order_id: i * 2 + 1, order_date: `${m}-10`, category: 'Cloud', region: 'North', revenue_usd: 1000 + i * 200, margin_pct: 25 + i },
    { order_id: i * 2 + 2, order_date: `${m}-20`, category: 'AI', region: 'South', revenue_usd: 800 + i * 150, margin_pct: 30 + i },
  ]);
  const ds = {
    filename: 'saas_metrics.csv',
    cleanedRows: rows,
    columnProfiles: [
      { name: 'order_id', inferredType: 'number', semanticCategory: 'ID', sampleValues: [1, 2] },
      { name: 'order_date', inferredType: 'date', semanticCategory: 'DATE', sampleValues: ['2025-01-10'] },
      { name: 'category', inferredType: 'string', semanticCategory: 'CATEGORY', sampleValues: ['Cloud'] },
      { name: 'region', inferredType: 'string', semanticCategory: 'LOCATION', sampleValues: ['North'] },
      { name: 'revenue_usd', inferredType: 'number', semanticCategory: 'CURRENCY', sampleValues: [1000] },
      { name: 'margin_pct', inferredType: 'number', semanticCategory: 'PERCENTAGE', sampleValues: [25] },
    ],
  } as unknown as DatasetState;

  const profile = buildDatasetSemanticProfile(ds);
  const facts = buildDashboardFacts(rows, profile);
  const detSpec = buildDeterministicDashboardSpec(ds, 'EXECUTIVE_BENTO', {
    profile,
    factBundle: facts,
  });

  const validRes = validateDashboardSpec(detSpec, profile, facts);
  assert(
    validRes.valid === true,
    'validateDashboardSpec accepts buildDeterministicDashboardSpec output',
    `errors=${JSON.stringify(validRes.errors)}`
  );

  // Each visual's optional fact lineage must describe that visual's own measure and aggregation.
  const visualsWithFacts = detSpec.visuals.filter((visual) => Boolean(visual.factId));
  assert(
    visualsWithFacts.every((visual) => {
      const fact = facts.factMap.get(visual.factId!);
      return Boolean(fact && fact.metricCol === visual.metricCol && fact.aggregation === visual.aggregation);
    }),
    'Deterministic visual specs bind fact lineage to the matching metric and aggregation'
  );

  const visualWithLineage = visualsWithFacts[0];
  const unrelatedFact = visualWithLineage
    ? facts.facts.find(
        (fact) =>
          fact.metricCol !== visualWithLineage.metricCol ||
          fact.aggregation !== visualWithLineage.aggregation
      )
    : undefined;
  assert(
    Boolean(visualWithLineage && unrelatedFact),
    'Lineage test fixture contains a visual and a different fact for mismatch validation'
  );
  if (visualWithLineage && unrelatedFact) {
    const mismatchedLineageSpec = {
      ...detSpec,
      visuals: detSpec.visuals.map((visual) =>
        visual.id === visualWithLineage.id ? { ...visual, factId: unrelatedFact.id } : visual
      ),
    };
    assert(
      validateDashboardSpec(mismatchedLineageSpec, profile, facts).valid === false,
      'validateDashboardSpec rejects visual fact lineage pointing at a different metric'
    );
  }

  // Reject unknown factId
  const badFactSpec = {
    ...detSpec,
    kpis: [{ ...detSpec.kpis[0], factId: 'fact_does_not_exist' }],
  };
  assert(
    validateDashboardSpec(badFactSpec, profile, facts).valid === false,
    'validateDashboardSpec rejects unknown factId'
  );

  // Reject unknown column
  const badColSpec = {
    ...detSpec,
    visuals: [{ ...detSpec.visuals[0], metricCol: 'non_existent_col' }],
  };
  assert(
    validateDashboardSpec(badColSpec, profile, facts).valid === false,
    'validateDashboardSpec rejects unknown column'
  );

  // Reject duplicate KPI metricCol
  const dupKpiSpec = {
    ...detSpec,
    kpis: [
      detSpec.kpis[0],
      { ...detSpec.kpis[0], id: 'kpi-dup' },
    ],
  };
  assert(
    validateDashboardSpec(dupKpiSpec, profile, facts).valid === false,
    'validateDashboardSpec rejects duplicate KPI metricCol'
  );

  // Reject unsupported visual type
  const badTypeSpec = {
    ...detSpec,
    visuals: [{ ...detSpec.visuals[0], type: 'radar_3d_unsupported' }],
  };
  assert(
    validateDashboardSpec(badTypeSpec, profile, facts).valid === false,
    'validateDashboardSpec rejects unsupported visual type'
  );

  // Reject SUM on ID or ratio column
  const sumIdSpec = {
    ...detSpec,
    visuals: [{ ...detSpec.visuals[0], metricCol: 'order_id', aggregation: 'SUM' }],
  };
  const sumRatioSpec = {
    ...detSpec,
    visuals: [{ ...detSpec.visuals[0], metricCol: 'margin_pct', aggregation: 'SUM' }],
  };
  assert(
    validateDashboardSpec(sumIdSpec, profile, facts).valid === false &&
      validateDashboardSpec(sumRatioSpec, profile, facts).valid === false,
    'validateDashboardSpec rejects SUM on ID and ratio columns'
  );
}

console.log('\n==========================================================');
console.log(`  DASHBOARD ENGINE SUITE COMPLETE: ${passedTests}/${totalTests} PASSED (${failedTests} FAILED)`);
console.log('==========================================================\n');

if (failedTests > 0) {
  process.exit(1);
}
