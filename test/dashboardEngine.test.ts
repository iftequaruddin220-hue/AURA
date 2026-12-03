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

console.log('\n==========================================================');
console.log(`  DASHBOARD ENGINE SUITE COMPLETE: ${passedTests}/${totalTests} PASSED (${failedTests} FAILED)`);
console.log('==========================================================\n');

if (failedTests > 0) {
  process.exit(1);
}
