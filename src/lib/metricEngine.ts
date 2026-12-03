import { MetricKPI, ColumnProfile } from '../types';
import {
  extractDatasetDateBounds,
  computeCalendarTimeIntelligence,
  parseDateDeterministic,
  formatMonthKey,
} from './calendarEngine';

export function formatNumber(
  val: number,
  isCurrency = false,
  isPercent = false,
  unit = ''
): string {
  if (val === undefined || val === null || isNaN(val)) return '0';

  if (isPercent) {
    return `${(val * 100).toFixed(1)}%`;
  }

  const abs = Math.abs(val);
  const prefix = isCurrency ? '$' : '';
  const sign = val < 0 ? '-' : '';
  const suffix = unit ? ` ${unit}` : '';

  if (abs >= 1_000_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(2)}B${suffix}`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M${suffix}`;
  }
  if (abs >= 1_000) {
    return `${sign}${prefix}${(abs / 1_000).toFixed(1)}K${suffix}`;
  }
  return `${sign}${prefix}${abs.toLocaleString(undefined, { maximumFractionDigits: 2 })}${suffix}`;
}

/**
 * Computes deterministic KPIs across the dataset using true calendar time intelligence.
 * Eliminates dataset-halving and row-position heuristics.
 */
export function computeKpis(
  rows: Record<string, any>[],
  profiles: ColumnProfile[]
): MetricKPI[] {
  if (!rows || rows.length === 0) return [];

  const kpis: MetricKPI[] = [];
  const colNames = Object.keys(rows[0]);
  const totalRecords = rows.length;

  const isNumericMeasure = (column: string) => {
    const profile = profiles.find((item) => item.name === column);
    return profile?.inferredType === 'number' || rows.slice(0, 100).some((row) => typeof row[column] === 'number');
  };

  // Extract date column and calendar bounds
  const { dateCol, minDate, maxDate } = extractDatasetDateBounds(rows);

  // Column identification via semantic analysis
  const revenueCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      isNumericMeasure(c) && (
      l === 'sales' ||
      l === 'revenue' ||
      l === 'amount' ||
      l === 'arr' ||
      l === 'mrr' ||
      l === 'turnover' ||
      l.includes('revenue') ||
      l.includes('sales') ||
      l.includes('amount')
      )
    );
  });

  const profitCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      isNumericMeasure(c) && (
      l === 'profit' ||
      l === 'net_profit' ||
      l === 'net_income' ||
      l === 'operating_income' ||
      l === 'gross_profit' ||
      l.includes('profit')
      )
    );
  });

  const costCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return isNumericMeasure(c) && (l === 'cost' || l === 'cogs' || l === 'expense' || l.includes('cost'));
  });

  const quantityCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      isNumericMeasure(c) && (
      l === 'quantity' ||
      l === 'units' ||
      l === 'seats' ||
      l === 'volume' ||
      l === 'order_quantity'
      )
    );
  });

  // Generate calendar-based sparkline for a measure
  const generateSparkline = (measure: string): number[] => {
    if (!dateCol) {
      // Chunk into 8 chronological buckets
      const bucketSize = Math.max(1, Math.floor(rows.length / 8));
      const spark: number[] = [];
      for (let i = 0; i < 8; i++) {
        const slice = rows.slice(i * bucketSize, (i + 1) * bucketSize);
        const sum = slice.reduce((acc, r) => acc + (Number(r[measure]) || 0), 0);
        spark.push(Math.round(sum));
      }
      return spark;
    }

    // Group by MonthKey (YYYY-MM)
    const monthMap = new Map<string, number>();
    for (const r of rows) {
      const d = parseDateDeterministic(r[dateCol]);
      if (d) {
        const k = formatMonthKey(d);
        monthMap.set(k, (monthMap.get(k) || 0) + (Number(r[measure]) || 0));
      }
    }
    const sorted = Array.from(monthMap.keys()).sort();
    if (sorted.length === 0) return [];
    return sorted.map((k) => Math.round(monthMap.get(k) || 0));
  };

  // 1. Primary Volume / Revenue / Value KPI
  if (revenueCol) {
    const totalRev = rows.reduce((acc, r) => acc + (Number(r[revenueCol]) || 0), 0);
    const avgRev = totalRecords > 0 ? totalRev / totalRecords : 0;

    // True calendar time intelligence (YoY / QoQ / MoM)
    const timeTrend = dateCol
      ? computeCalendarTimeIntelligence(rows, revenueCol, dateCol, 'AUTO')
      : {
          percentageChange: 0,
          direction: 'neutral' as const,
          formulaLineage: 'No date dimension available',
          comparisonPeriodLabel: 'Baseline',
        };

    const isArr = revenueCol.toUpperCase().includes('ARR');
    const isMrr = revenueCol.toUpperCase().includes('MRR');

    kpis.push({
      id: 'kpi-revenue',
      name: isArr ? 'Total ARR' : isMrr ? 'Total MRR' : 'Total Gross Revenue',
      category: 'Financial Performance',
      value: Number(totalRev.toFixed(2)),
      formattedValue: formatNumber(totalRev, true),
      periodChangePct: timeTrend.percentageChange,
      trendDirection: timeTrend.direction,
      sparkline: generateSparkline(revenueCol),
      formula: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      description: `Aggregate sum of gross economic volume recorded in ${revenueCol}. ${timeTrend.formulaLineage}`,
    });

    // Average Deal / Order Value
    kpis.push({
      id: 'kpi-aov',
      name: isArr
        ? 'Average ARR / Account'
        : isMrr
        ? 'Average MRR / Account'
        : 'Average Order Value (AOV)',
      category: 'Efficiency',
      value: Number(avgRev.toFixed(2)),
      formattedValue: formatNumber(avgRev, true),
      periodChangePct: timeTrend.percentageChange,
      trendDirection: timeTrend.direction,
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), COUNTROWS('Fact_Transactions'), 0 )`,
      description: `Average revenue generated per transaction or account record.`,
    });
  }

  // 2. Net Profit & Gross Margin % (Strictly calculated as ratio of sums)
  if (profitCol && revenueCol) {
    const totalProfit = rows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0);
    const totalRev = rows.reduce((acc, r) => acc + (Number(r[revenueCol]) || 0), 0);
    // Non-additive ratio: SUM(Profit) / SUM(Revenue)
    const marginPct = totalRev > 0 ? totalProfit / totalRev : 0;

    const profitTrend = dateCol
      ? computeCalendarTimeIntelligence(rows, profitCol, dateCol, 'AUTO')
      : { percentageChange: 0, direction: 'neutral' as const };

    kpis.push({
      id: 'kpi-profit',
      name: 'Total Net Profit',
      category: 'Profitability',
      value: Number(totalProfit.toFixed(2)),
      formattedValue: formatNumber(totalProfit, true),
      periodChangePct: profitTrend.percentageChange,
      trendDirection: profitTrend.direction,
      sparkline: generateSparkline(profitCol),
      formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      description: `Total net profit margin retained following costs and deductions.`,
    });

    kpis.push({
      id: 'kpi-margin-pct',
      name: 'Gross Margin %',
      category: 'Profitability',
      value: Number(marginPct.toFixed(4)),
      formattedValue: formatNumber(marginPct, false, true),
      periodChangePct: profitTrend.percentageChange,
      trendDirection: profitTrend.direction,
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${profitCol}] ), SUM( 'Fact_Transactions'[${revenueCol}] ), 0 )`,
      description: `Mathematically computed as SUM(${profitCol}) / SUM(${revenueCol}). Never summed row-level ratios.`,
    });
  } else if (costCol && revenueCol) {
    const totalCost = rows.reduce((acc, r) => acc + (Number(r[costCol]) || 0), 0);
    const totalRev = rows.reduce((acc, r) => acc + (Number(r[revenueCol]) || 0), 0);
    const calculatedProfit = totalRev - totalCost;
    const marginPct = totalRev > 0 ? calculatedProfit / totalRev : 0;

    kpis.push({
      id: 'kpi-calculated-profit',
      name: 'Operating Profit (Derived)',
      category: 'Profitability',
      value: Number(calculatedProfit.toFixed(2)),
      formattedValue: formatNumber(calculatedProfit, true),
      periodChangePct: 0,
      trendDirection: 'neutral',
      formula: `SUM( 'Fact_Transactions'[${revenueCol}] ) - SUM( 'Fact_Transactions'[${costCol}] )`,
      description: `Derived operating income from Revenue minus Cost.`,
    });

    kpis.push({
      id: 'kpi-margin-pct',
      name: 'Operating Margin %',
      category: 'Profitability',
      value: Number(marginPct.toFixed(4)),
      formattedValue: formatNumber(marginPct, false, true),
      periodChangePct: 0,
      trendDirection: 'neutral',
      formula: `DIVIDE( SUM(${revenueCol}) - SUM(${costCol}), SUM(${revenueCol}), 0 )`,
      description: `Calculated operating margin percentage.`,
    });
  }

  // 3. Operational Volume / Transaction Records Count
  const timeTrendCount = dateCol
    ? computeCalendarTimeIntelligence(
        rows.map((r) => ({ ...r, _unit_record: 1 })),
        '_unit_record',
        dateCol,
        'AUTO'
      )
    : { percentageChange: 0, direction: 'neutral' as const };

  kpis.push({
    id: 'kpi-orders',
    name: 'Total Transaction Volume',
    category: 'Operations',
    value: totalRecords,
    formattedValue: totalRecords.toLocaleString(),
    periodChangePct: timeTrendCount.percentageChange,
    trendDirection: timeTrendCount.direction,
    formula: `COUNTROWS('Fact_Transactions')`,
    description: `Total count of distinct validated business records in dataset.`,
  });

  // 4. Units / Quantity Distributed
  if (quantityCol) {
    const totalUnits = rows.reduce((acc, r) => acc + (Number(r[quantityCol]) || 0), 0);
    const unitTrend = dateCol
      ? computeCalendarTimeIntelligence(rows, quantityCol, dateCol, 'AUTO')
      : { percentageChange: 0, direction: 'neutral' as const };

    kpis.push({
      id: 'kpi-units',
      name: 'Total Units Distributed',
      category: 'Volume',
      value: totalUnits,
      formattedValue: totalUnits.toLocaleString(),
      periodChangePct: unitTrend.percentageChange,
      trendDirection: unitTrend.direction,
      sparkline: generateSparkline(quantityCol),
      formula: `SUM( 'Fact_Transactions'[${quantityCol}] )`,
      description: `Total physical or digital units distributed across ${quantityCol}.`,
    });
  }

  // 5. Fallback for Generic / Unknown domain datasets if no revenue column exists
  if (!revenueCol && !profitCol) {
    // Find first two numeric columns
    const numericCols = colNames.filter((c) => {
      let numCount = 0;
      for (let i = 0; i < Math.min(rows.length, 20); i++) {
        const v = rows[i][c];
        if (typeof v === 'number' || (!isNaN(Number(v)) && v !== null && v !== '')) {
          numCount++;
        }
      }
      return numCount >= Math.min(rows.length, 20) * 0.8;
    });

    if (numericCols.length > 0) {
      const primaryMeasure = numericCols[0];
      const total = rows.reduce((s, r) => s + (Number(r[primaryMeasure]) || 0), 0);
      const avg = totalRecords > 0 ? total / totalRecords : 0;

      kpis.push({
        id: `kpi-${primaryMeasure.toLowerCase()}`,
        name: `Total ${primaryMeasure.replace(/_/g, ' ')}`,
        category: 'Core Metric',
        value: Number(total.toFixed(2)),
        formattedValue: formatNumber(total, false),
        periodChangePct: 0,
        trendDirection: 'neutral',
        sparkline: generateSparkline(primaryMeasure),
        formula: `SUM( 'Fact_Transactions'[${primaryMeasure}] )`,
        description: `Aggregate sum of primary measure [${primaryMeasure}].`,
      });

      kpis.push({
        id: `kpi-avg-${primaryMeasure.toLowerCase()}`,
        name: `Average ${primaryMeasure.replace(/_/g, ' ')}`,
        category: 'Efficiency',
        value: Number(avg.toFixed(2)),
        formattedValue: formatNumber(avg, false),
        periodChangePct: 0,
        trendDirection: 'neutral',
        formula: `AVERAGE( 'Fact_Transactions'[${primaryMeasure}] )`,
        description: `Arithmetic mean of [${primaryMeasure}] per record.`,
      });
    }
  }

  return kpis;
}

export function aggregateByDimension(
  rows: Record<string, any>[],
  dimensionCol: string,
  measureCol: string,
  measureCol2?: string
): { name: string; value: number; value2?: number; count: number }[] {
  const map = new Map<string, { value: number; value2: number; count: number }>();

  for (const r of rows) {
    const dimVal = String(r[dimensionCol] || 'Unassigned').trim();
    const val = Number(r[measureCol]) || 0;
    const val2 = measureCol2 ? Number(r[measureCol2]) || 0 : 0;

    const cur = map.get(dimVal) || { value: 0, value2: 0, count: 0 };
    cur.value += val;
    cur.value2 += val2;
    cur.count += 1;
    map.set(dimVal, cur);
  }

  const result: { name: string; value: number; value2?: number; count: number }[] = [];
  map.forEach((item, name) => {
    result.push({
      name,
      value: Number(item.value.toFixed(2)),
      value2: measureCol2 ? Number(item.value2.toFixed(2)) : undefined,
      count: item.count,
    });
  });

  return result.sort((a, b) => b.value - a.value);
}

export function aggregateTimeSeries(
  rows: Record<string, any>[],
  dateCol: string,
  measureCol: string,
  measureCol2?: string
): { date: string; value: number; value2?: number; count: number }[] {
  const map = new Map<string, { value: number; value2: number; count: number }>();

  for (const r of rows) {
    const d = parseDateDeterministic(r[dateCol]);
    if (!d) continue;

    const dateKey = formatMonthKey(d);
    const val = Number(r[measureCol]) || 0;
    const val2 = measureCol2 ? Number(r[measureCol2]) || 0 : 0;

    const cur = map.get(dateKey) || { value: 0, value2: 0, count: 0 };
    cur.value += val;
    cur.value2 += val2;
    cur.count += 1;
    map.set(dateKey, cur);
  }

  const result = Array.from(map.entries()).map(([date, item]) => ({
    date,
    value: Number(item.value.toFixed(2)),
    value2: measureCol2 ? Number(item.value2.toFixed(2)) : undefined,
    count: item.count,
  }));

  return result.sort((a, b) => a.date.localeCompare(b.date));
}
