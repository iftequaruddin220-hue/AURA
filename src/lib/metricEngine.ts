import { MetricKPI, ColumnProfile } from '../types';
import {
  extractDatasetDateBounds,
  computeCalendarTimeIntelligence,
  parseDateDeterministic,
  formatMonthKey,
} from './calendarEngine';
import {
  parseInternationalNumber,
  detectColumnCurrencies,
} from './numberParser';
import {
  FORMULA_REGISTER,
  aggregateMetricColumn,
  computeSafeRatio,
  isCellMissing,
} from './analyticalContract';
import { detectExplicitCurrency } from './dashboard/semanticProfile';

export function formatNumber(
  val: number | null | undefined,
  isCurrency = false,
  isPercent = false,
  unit = '',
  percentScale: 'ratio' | 'points' = 'ratio',
  currencySymbol?: string
): string {
  if (val === undefined || val === null || !Number.isFinite(val)) return '—';

  if (isPercent) {
    const pctVal = percentScale === 'ratio' ? val * 100 : val;
    return `${pctVal.toFixed(1)}%`;
  }

  const abs = Math.abs(val);
  const prefix = currencySymbol !== undefined ? currencySymbol : (isCurrency ? '$' : '');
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

export type MarginSemantics = {
  kind: 'GROSS' | 'OPERATING' | 'NET' | 'PROFIT';
  marginName: 'Gross Margin %' | 'Operating Margin %' | 'Net Margin %' | 'Profit Margin %';
  totalName: string;
  formulaSpec: typeof FORMULA_REGISTER[keyof Pick<typeof FORMULA_REGISTER, 'MARGIN_GROSS' | 'MARGIN_OPERATING' | 'MARGIN_NET' | 'MARGIN_PROFIT'>];
};

export function classifyProfitMarginSemantics(colName: string): MarginSemantics {
  const l = colName.toLowerCase().trim();
  if (l === 'gross_profit' || l.includes('gross_profit') || l.includes('gross_margin')) {
    return {
      kind: 'GROSS',
      marginName: 'Gross Margin %',
      totalName: 'Total Gross Profit',
      formulaSpec: FORMULA_REGISTER.MARGIN_GROSS,
    };
  }
  if (l === 'operating_income' || l === 'operating_profit' || l === 'ebit' || l.includes('operating_income') || l.includes('operating_profit')) {
    return {
      kind: 'OPERATING',
      marginName: 'Operating Margin %',
      totalName: 'Total Operating Income',
      formulaSpec: FORMULA_REGISTER.MARGIN_OPERATING,
    };
  }
  if (l === 'net_income' || l === 'net_profit' || l.includes('net_income') || l.includes('net_profit')) {
    return {
      kind: 'NET',
      marginName: 'Net Margin %',
      totalName: 'Total Net Profit',
      formulaSpec: FORMULA_REGISTER.MARGIN_NET,
    };
  }
  return {
    kind: 'PROFIT',
    marginName: 'Profit Margin %',
    totalName: 'Total Profit',
    formulaSpec: FORMULA_REGISTER.MARGIN_PROFIT,
  };
}

function resolveCurrencyPrefix(rows: Record<string, any>[], colName: string): { symbol: string; hasMixed: boolean; currencies: string[] } {
  const cellAudit = detectColumnCurrencies(rows, colName);
  if (cellAudit.hasMixedCurrencies) {
    return { symbol: '', hasMixed: true, currencies: cellAudit.currencies };
  }
  if (cellAudit.currencies.length === 1) {
    return { symbol: cellAudit.currencies[0], hasMixed: false, currencies: cellAudit.currencies };
  }
  const meta = detectExplicitCurrency(colName, rows.slice(0, 25).map((r) => r[colName]));
  return {
    symbol: meta.currencySymbol || '',
    hasMixed: false,
    currencies: meta.currencySymbol ? [meta.currencySymbol] : [],
  };
}

/**
 * Computes deterministic KPIs across the dataset using true calendar time intelligence,
 * canonical international numeric parsing, explicit grain checks, and nullable zero-baseline comparisons.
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
    if (profile?.semanticCategory === 'ID' || profile?.semanticCategory === 'DATE') return false;
    return (
      profile?.inferredType === 'number' ||
      rows.slice(0, 100).some((row) => parseInternationalNumber(row[column]).isValid)
    );
  };

  // Extract date column and calendar bounds
  const { dateCol } = extractDatasetDateBounds(rows);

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

  // Prioritize explicit profit hierarchy cleanly before falling back to generic profit column
  const profitCol =
    colNames.find((c) => isNumericMeasure(c) && /^(net_income|net_profit)$/i.test(c.trim())) ||
    colNames.find((c) => isNumericMeasure(c) && /^(operating_income|operating_profit|ebit)$/i.test(c.trim())) ||
    colNames.find((c) => isNumericMeasure(c) && /^(gross_profit)$/i.test(c.trim())) ||
    colNames.find((c) => {
      const l = c.toLowerCase();
      return (
        isNumericMeasure(c) &&
        !l.includes('margin') &&
        !l.includes('pct') &&
        (l === 'profit' || l.includes('profit') || l.includes('income'))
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

  // Explicit transaction / account grain keys (AUR-004)
  const orderKeyCol = colNames.find((c) =>
    /^(order_id|transaction_id|txn_id|invoice_id|deal_id|ticket_id)$/i.test(c.trim())
  );
  const accountKeyCol = colNames.find((c) =>
    /^(customer_id|account_id|client_id|subscriber_id|org_id)$/i.test(c.trim())
  );

  // Generate calendar-based sparkline using canonical parser (skipping invalid/missing rows rather than coercing to 0)
  const generateSparkline = (measure: string): number[] => {
    if (!dateCol) return [];

    const monthMap = new Map<string, number>();
    for (const r of rows) {
      const d = parseDateDeterministic(r[dateCol]);
      if (!d) continue;
      const parsed = parseInternationalNumber(r[measure]);
      if (!parsed.isValid) continue;
      const k = formatMonthKey(d);
      monthMap.set(k, (monthMap.get(k) || 0) + parsed.value);
    }
    const sorted = Array.from(monthMap.keys()).sort();
    if (sorted.length === 0) return [];
    return sorted.map((k) => Number((monthMap.get(k) || 0).toFixed(2)));
  };

  // 1. Primary Volume / Revenue / Value KPI
  if (revenueCol) {
    const revAgg = aggregateMetricColumn(rows, revenueCol, 'SUM');
    const revCurrency = resolveCurrencyPrefix(rows, revenueCol);
    const totalRev = revAgg.value ?? 0;

    const timeTrend = dateCol
      ? computeCalendarTimeIntelligence(rows, revenueCol, dateCol, 'AUTO')
      : {
          percentageChange: null,
          signedPercentageChange: null,
          direction: 'neutral' as const,
          formulaLineage: 'No date dimension available',
          comparisonPeriodLabel: 'Baseline',
        };

    const isArr = revenueCol.toUpperCase().includes('ARR');
    const isMrr = revenueCol.toUpperCase().includes('MRR');

    if (revAgg.status === 'MIXED_CURRENCY' || revCurrency.hasMixed) {
      kpis.push({
        id: 'kpi-revenue',
        name: isArr ? 'Total ARR' : isMrr ? 'Total MRR' : 'Total Revenue',
        category: 'Financial Performance',
        value: 0,
        formattedValue: 'Mixed Currencies (FX Required)',
        periodChangePct: null,
        trendDirection: 'neutral',
        formula: `SUM( '${revenueCol}' ) [BLOCKED: MIXED_CURRENCY]`,
        description: `Detected multiple currencies (${revCurrency.currencies.join(', ')}) in ${revenueCol}. Explicit FX conversion is required before summing.`,
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: 'MIXED_CURRENCY',
        populationAccounting: revAgg,
        limitations: revAgg.limitations,
      });
    } else {
      const signedPct =
        timeTrend.signedPercentageChange ?? timeTrend.percentageChange;

      kpis.push({
        id: 'kpi-revenue',
        name: isArr ? 'Total ARR' : isMrr ? 'Total MRR' : 'Total Revenue',
        category: 'Financial Performance',
        value: Number(totalRev.toFixed(2)),
        formattedValue:
          revAgg.status === 'AVAILABLE'
            ? formatNumber(totalRev, Boolean(revCurrency.symbol), false, '', 'ratio', revCurrency.symbol)
            : '—',
        periodChangePct: signedPct,
        trendDirection: timeTrend.direction,
        sparkline: generateSparkline(revenueCol),
        unit: revCurrency.symbol || undefined,
        formula: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
        description: `Sum of ${revAgg.validRows.toLocaleString()} valid observations in ${revenueCol} (${revAgg.excludedRows} excluded). ${timeTrend.formulaLineage}`,
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: revAgg.status,
        populationAccounting: revAgg,
        limitations: revAgg.limitations,
      });

      // AUR-004: Explicit grain-aware AOV / ARR-per-Account vs Average Revenue per Valid Record
      let avgDenominator = revAgg.validRows;
      let avgLabel = isArr
        ? 'Average ARR per Valid Record'
        : isMrr
        ? 'Average MRR per Valid Record'
        : 'Average Revenue per Valid Record';
      let avgFormula = `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), ${revAgg.validRows} valid rows )`;
      let avgDesc = `Mean ${revenueCol} across ${revAgg.validRows.toLocaleString()} valid records (no distinct order/account key verified).`;
      let avgFormulaMeta: { id: string; version: string } = FORMULA_REGISTER.AVG;

      if ((isArr || isMrr) && accountKeyCol) {
        const acctDistinct = aggregateMetricColumn(
          rows.filter((r) => parseInternationalNumber(r[revenueCol]).isValid),
          accountKeyCol,
          'DISTINCT_COUNT'
        );
        if ((acctDistinct.value ?? 0) > 0) {
          avgDenominator = acctDistinct.value!;
          avgLabel = isArr ? 'Average ARR / Account' : 'Average MRR / Account';
          avgFormula = `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), DISTINCTCOUNT( '${accountKeyCol}' ) )`;
          avgDesc = `Mean recurring revenue across ${avgDenominator.toLocaleString()} distinct [${accountKeyCol}] accounts.`;
          avgFormulaMeta = FORMULA_REGISTER.ARR_PER_ACCOUNT;
        }
      } else if (!isArr && !isMrr && orderKeyCol) {
        const orderDistinct = aggregateMetricColumn(
          rows.filter((r) => parseInternationalNumber(r[revenueCol]).isValid),
          orderKeyCol,
          'DISTINCT_COUNT'
        );
        if ((orderDistinct.value ?? 0) > 0) {
          avgDenominator = orderDistinct.value!;
          avgLabel = 'Average Order Value (AOV)';
          avgFormula = `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), DISTINCTCOUNT( '${orderKeyCol}' ) )`;
          avgDesc = `Revenue divided across ${avgDenominator.toLocaleString()} distinct [${orderKeyCol}] orders.`;
          avgFormulaMeta = FORMULA_REGISTER.AOV;
        }
      }

      const avgRatio = computeSafeRatio(revAgg.value, avgDenominator);
      const avgRev = avgRatio.value ?? 0;

      kpis.push({
        id: 'kpi-aov',
        name: avgLabel,
        category: 'Efficiency',
        value: avgRatio.value !== null ? Number(avgRev.toFixed(2)) : 0,
        formattedValue:
          avgRatio.status === 'AVAILABLE'
            ? formatNumber(avgRev, Boolean(revCurrency.symbol), false, '', 'ratio', revCurrency.symbol)
            : '—',
        periodChangePct: signedPct,
        trendDirection: timeTrend.direction,
        unit: revCurrency.symbol || undefined,
        formula: avgFormula,
        description: avgDesc,
        formulaId: avgFormulaMeta.id,
        formulaVersion: avgFormulaMeta.version,
        analyticalStatus: avgRatio.status,
        populationAccounting: revAgg,
      });
    }
  }

  // 2. Profit & Classified Margin % (AUR-005 & AUR-006)
  if (profitCol && revenueCol) {
    const profitAgg = aggregateMetricColumn(rows, profitCol, 'SUM');
    const revAgg = aggregateMetricColumn(rows, revenueCol, 'SUM');
    const profitCurrency = resolveCurrencyPrefix(rows, profitCol);
    const revCurrency = resolveCurrencyPrefix(rows, revenueCol);
    const marginSemantics = classifyProfitMarginSemantics(profitCol);

    if (
      profitAgg.status === 'MIXED_CURRENCY' ||
      revAgg.status === 'MIXED_CURRENCY' ||
      profitCurrency.hasMixed ||
      revCurrency.hasMixed
    ) {
      kpis.push({
        id: 'kpi-profit',
        name: marginSemantics.totalName,
        category: 'Profitability',
        value: 0,
        formattedValue: 'Mixed Currencies (FX Required)',
        periodChangePct: null,
        trendDirection: 'neutral',
        formula: `SUM( '${profitCol}' ) [BLOCKED: MIXED_CURRENCY]`,
        description: 'Currency mismatch prevents reliable profit/margin aggregation without FX rates.',
        analyticalStatus: 'MIXED_CURRENCY',
      });
    } else {
      const totalProfit = profitAgg.value ?? 0;
      const ratio = computeSafeRatio(profitAgg.value, revAgg.value);
      const marginPct = ratio.value ?? 0;

      const profitTrend = dateCol
        ? computeCalendarTimeIntelligence(rows, profitCol, dateCol, 'AUTO')
        : {
            percentageChange: null,
            signedPercentageChange: null,
            direction: 'neutral' as const,
          };

      const signedProfitPct =
        profitTrend.signedPercentageChange ?? profitTrend.percentageChange;

      kpis.push({
        id: 'kpi-profit',
        name: marginSemantics.totalName,
        category: 'Profitability',
        value: profitAgg.value !== null ? Number(totalProfit.toFixed(2)) : 0,
        formattedValue:
          profitAgg.status === 'AVAILABLE'
            ? formatNumber(totalProfit, Boolean(profitCurrency.symbol), false, '', 'ratio', profitCurrency.symbol)
            : '—',
        periodChangePct: signedProfitPct,
        trendDirection: profitTrend.direction,
        sparkline: generateSparkline(profitCol),
        unit: profitCurrency.symbol || undefined,
        formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
        description: `Sum of ${profitAgg.validRows.toLocaleString()} valid observations in ${profitCol}.`,
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: profitAgg.status,
        populationAccounting: profitAgg,
      });

      kpis.push({
        id: 'kpi-margin-pct',
        name: marginSemantics.marginName,
        category: 'Profitability',
        value: ratio.value !== null ? Number(marginPct.toFixed(4)) : 0,
        formattedValue:
          ratio.status === 'AVAILABLE'
            ? formatNumber(marginPct, false, true, '%', 'ratio', '')
            : '—',
        periodChangePct: null,
        trendDirection: 'neutral',
        unit: '%',
        formula: `DIVIDE( SUM( 'Fact_Transactions'[${profitCol}] ), SUM( 'Fact_Transactions'[${revenueCol}] ) )`,
        description:
          ratio.status === 'AVAILABLE'
            ? `Computed strictly as SUM(${profitCol}) / SUM(${revenueCol}) (${marginSemantics.marginName}).`
            : ratio.limitation || 'Margin percentage is unavailable when revenue total is zero.',
        formulaId: marginSemantics.formulaSpec.id,
        formulaVersion: marginSemantics.formulaSpec.version,
        analyticalStatus: ratio.status,
      });
    }
  } else if (costCol && revenueCol) {
    const costAgg = aggregateMetricColumn(rows, costCol, 'SUM');
    const revAgg = aggregateMetricColumn(rows, revenueCol, 'SUM');
    const revCurrency = resolveCurrencyPrefix(rows, revenueCol);
    const calculatedProfit =
      revAgg.value !== null && costAgg.value !== null ? revAgg.value - costAgg.value : null;
    const ratio = computeSafeRatio(calculatedProfit, revAgg.value);

    kpis.push({
      id: 'kpi-calculated-profit',
      name: 'Derived Profit (Revenue − Cost)',
      category: 'Profitability',
      value: calculatedProfit !== null ? Number(calculatedProfit.toFixed(2)) : 0,
      formattedValue:
        calculatedProfit !== null
          ? formatNumber(calculatedProfit, Boolean(revCurrency.symbol), false, '', 'ratio', revCurrency.symbol)
          : '—',
      periodChangePct: null,
      trendDirection: 'neutral',
      unit: revCurrency.symbol || undefined,
      formula: `SUM( 'Fact_Transactions'[${revenueCol}] ) - SUM( 'Fact_Transactions'[${costCol}] )`,
      description: `Derived surplus from Revenue minus Cost (${costCol}).`,
      analyticalStatus: calculatedProfit !== null ? 'AVAILABLE' : 'INSUFFICIENT_DATA',
    });

    kpis.push({
      id: 'kpi-margin-pct',
      name: 'Derived Profit Margin %',
      category: 'Profitability',
      value: ratio.value !== null ? Number(ratio.value.toFixed(4)) : 0,
      formattedValue:
        ratio.status === 'AVAILABLE'
          ? formatNumber(ratio.value, false, true, '%', 'ratio', '')
          : '—',
      periodChangePct: null,
      trendDirection: 'neutral',
      unit: '%',
      formula: `DIVIDE( SUM(${revenueCol}) - SUM(${costCol}), SUM(${revenueCol}) )`,
      description:
        ratio.status === 'AVAILABLE'
          ? 'Calculated margin ratio over total revenue.'
          : ratio.limitation || 'Unavailable when revenue total is zero.',
      formulaId: FORMULA_REGISTER.MARGIN_PROFIT.id,
      formulaVersion: FORMULA_REGISTER.MARGIN_PROFIT.version,
      analyticalStatus: ratio.status,
    });
  } else if (profitCol) {
    const profitAgg = aggregateMetricColumn(rows, profitCol, 'SUM');
    const profitCurrency = resolveCurrencyPrefix(rows, profitCol);
    const marginSemantics = classifyProfitMarginSemantics(profitCol);
    const prettyProfitName =
      marginSemantics.kind === 'PROFIT'
        ? `Total ${profitCol.replace(/_/g, ' ')}`
        : marginSemantics.totalName;

    if (profitAgg.status === 'MIXED_CURRENCY' || profitCurrency.hasMixed) {
      kpis.push({
        id: 'kpi-profit',
        name: prettyProfitName,
        category: 'Profitability',
        value: 0,
        formattedValue: 'Mixed Currencies (FX Required)',
        periodChangePct: null,
        trendDirection: 'neutral',
        formula: `SUM( '${profitCol}' ) [BLOCKED: MIXED_CURRENCY]`,
        description: 'Currency mismatch prevents reliable profit aggregation without FX rates.',
        analyticalStatus: 'MIXED_CURRENCY',
      });
    } else {
      const totalProfit = profitAgg.value ?? 0;
      const profitTrend = dateCol
        ? computeCalendarTimeIntelligence(rows, profitCol, dateCol, 'AUTO')
        : {
            percentageChange: null,
            signedPercentageChange: null,
            direction: 'neutral' as const,
          };
      const signedProfitPct =
        profitTrend.signedPercentageChange ?? profitTrend.percentageChange;

      kpis.push({
        id: 'kpi-profit',
        name: prettyProfitName,
        category: 'Profitability',
        value: profitAgg.value !== null ? Number(totalProfit.toFixed(2)) : 0,
        formattedValue:
          profitAgg.status === 'AVAILABLE'
            ? formatNumber(totalProfit, Boolean(profitCurrency.symbol), false, '', 'ratio', profitCurrency.symbol)
            : '—',
        periodChangePct: signedProfitPct,
        trendDirection: profitTrend.direction,
        sparkline: generateSparkline(profitCol),
        unit: profitCurrency.symbol || undefined,
        formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
        description: `Sum of ${profitAgg.validRows.toLocaleString()} valid observations in ${profitCol}.`,
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: profitAgg.status,
        populationAccounting: profitAgg,
      });
    }
  }

  // 3. Operational Volume / Transaction Records Count
  const timeTrendCount = dateCol
    ? computeCalendarTimeIntelligence(
        rows.map((r) => ({ ...r, _unit_record: 1 })),
        '_unit_record',
        dateCol,
        'AUTO'
      )
    : { percentageChange: null, signedPercentageChange: null, direction: 'neutral' as const };

  kpis.push({
    id: 'kpi-orders',
    name: 'Total Records',
    category: 'Operations',
    value: totalRecords,
    formattedValue: totalRecords.toLocaleString(),
    periodChangePct:
      timeTrendCount.signedPercentageChange ?? timeTrendCount.percentageChange,
    trendDirection: timeTrendCount.direction,
    formula: `COUNTROWS('Fact_Transactions')`,
    description: `Total count of rows in dataset (${orderKeyCol ? `distinct ${orderKeyCol} tracked separately` : 'row grain'}).`,
    formulaId: FORMULA_REGISTER.COUNT.id,
    formulaVersion: FORMULA_REGISTER.COUNT.version,
    analyticalStatus: 'AVAILABLE',
  });

  // 4. Units / Quantity Distributed
  if (quantityCol) {
    const unitAgg = aggregateMetricColumn(rows, quantityCol, 'SUM');
    const unitTrend = dateCol
      ? computeCalendarTimeIntelligence(rows, quantityCol, dateCol, 'AUTO')
      : { percentageChange: null, signedPercentageChange: null, direction: 'neutral' as const };

    const totalUnits = unitAgg.value ?? 0;
    kpis.push({
      id: 'kpi-units',
      name: 'Total Units Distributed',
      category: 'Volume',
      value: totalUnits,
      formattedValue: unitAgg.status === 'AVAILABLE' ? totalUnits.toLocaleString() : '—',
      periodChangePct:
        unitTrend.signedPercentageChange ?? unitTrend.percentageChange,
      trendDirection: unitTrend.direction,
      sparkline: generateSparkline(quantityCol),
      formula: `SUM( 'Fact_Transactions'[${quantityCol}] )`,
      description: `Sum across ${unitAgg.validRows.toLocaleString()} valid observations in ${quantityCol}.`,
      formulaId: FORMULA_REGISTER.SUM.id,
      formulaVersion: FORMULA_REGISTER.SUM.version,
      analyticalStatus: unitAgg.status,
      populationAccounting: unitAgg,
    });
  }

  // 5. Fallback for datasets without an explicit revenue column
  if (!revenueCol) {
    const numericCols = colNames.filter(
      (c) => isNumericMeasure(c) && c !== profitCol && c !== quantityCol
    );

    if (numericCols.length > 0) {
      const primaryMeasure = numericCols[0];
      const sumAgg = aggregateMetricColumn(rows, primaryMeasure, 'SUM');
      const avgAgg = aggregateMetricColumn(rows, primaryMeasure, 'AVG');
      const mCurrency = resolveCurrencyPrefix(rows, primaryMeasure);
      const timeTrendPrimary = dateCol
        ? computeCalendarTimeIntelligence(rows, primaryMeasure, dateCol, 'AUTO')
        : { percentageChange: null, signedPercentageChange: null, direction: 'neutral' as const };
      const signedPct =
        timeTrendPrimary.signedPercentageChange ?? timeTrendPrimary.percentageChange;

      kpis.push({
        id: `kpi-${primaryMeasure.toLowerCase()}`,
        name: `Total ${primaryMeasure.replace(/_/g, ' ')}`,
        category: 'Core Metric',
        value: sumAgg.value !== null ? Number(sumAgg.value.toFixed(2)) : 0,
        formattedValue:
          sumAgg.status === 'AVAILABLE'
            ? formatNumber(sumAgg.value, Boolean(mCurrency.symbol), false, '', 'ratio', mCurrency.symbol)
            : '—',
        periodChangePct: signedPct,
        trendDirection: timeTrendPrimary.direction,
        sparkline: generateSparkline(primaryMeasure),
        formula: `SUM( 'Fact_Transactions'[${primaryMeasure}] )`,
        description: `Aggregate sum across ${sumAgg.validRows.toLocaleString()} valid observations in [${primaryMeasure}].`,
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: sumAgg.status,
        populationAccounting: sumAgg,
      });

      kpis.push({
        id: `kpi-avg-${primaryMeasure.toLowerCase()}`,
        name: `Average ${primaryMeasure.replace(/_/g, ' ')}`,
        category: 'Efficiency',
        value: avgAgg.value !== null ? Number(avgAgg.value.toFixed(2)) : 0,
        formattedValue:
          avgAgg.status === 'AVAILABLE'
            ? formatNumber(avgAgg.value, Boolean(mCurrency.symbol), false, '', 'ratio', mCurrency.symbol)
            : '—',
        periodChangePct: null,
        trendDirection: 'neutral',
        formula: `AVERAGE( 'Fact_Transactions'[${primaryMeasure}] )`,
        description: `Arithmetic mean of [${primaryMeasure}] across ${avgAgg.validRows.toLocaleString()} valid observations.`,
        formulaId: FORMULA_REGISTER.AVG.id,
        formulaVersion: FORMULA_REGISTER.AVG.version,
        analyticalStatus: avgAgg.status,
        populationAccounting: avgAgg,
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
): { name: string; value: number; value2?: number; count: number; validCount: number }[] {
  const map = new Map<string, { value: number; value2: number; count: number; validCount: number }>();

  for (const r of rows) {
    const rawDim = r[dimensionCol];
    const dimVal = isCellMissing(rawDim)
      ? 'Unassigned'
      : String(typeof rawDim === 'number' && Object.is(rawDim, -0) ? 0 : rawDim).trim();

    const parsed1 = parseInternationalNumber(r[measureCol]);
    const parsed2 = measureCol2 ? parseInternationalNumber(r[measureCol2]) : null;

    const cur = map.get(dimVal) || { value: 0, value2: 0, count: 0, validCount: 0 };
    if (parsed1.isValid) {
      cur.value += parsed1.value;
      cur.validCount += 1;
    }
    if (parsed2 && parsed2.isValid) {
      cur.value2 += parsed2.value;
    }
    cur.count += 1;
    map.set(dimVal, cur);
  }

  const result: { name: string; value: number; value2?: number; count: number; validCount: number }[] = [];
  map.forEach((item, name) => {
    if (item.validCount === 0 && !measureCol2) return;
    result.push({
      name,
      value: Number(item.value.toFixed(2)),
      value2: measureCol2 ? Number(item.value2.toFixed(2)) : undefined,
      count: item.count,
      validCount: item.validCount,
    });
  });

  return result.sort((a, b) => b.value - a.value);
}

export function aggregateTimeSeries(
  rows: Record<string, any>[],
  dateCol: string,
  measureCol: string,
  measureCol2?: string
): { date: string; value: number; value2?: number; count: number; validCount: number }[] {
  const map = new Map<string, { value: number; value2: number; count: number; validCount: number }>();

  for (const r of rows) {
    const d = parseDateDeterministic(r[dateCol]);
    if (!d) continue;

    const dateKey = formatMonthKey(d);
    const parsed1 = parseInternationalNumber(r[measureCol]);
    const parsed2 = measureCol2 ? parseInternationalNumber(r[measureCol2]) : null;

    const cur = map.get(dateKey) || { value: 0, value2: 0, count: 0, validCount: 0 };
    if (parsed1.isValid) {
      cur.value += parsed1.value;
      cur.validCount += 1;
    }
    if (parsed2 && parsed2.isValid) {
      cur.value2 += parsed2.value;
    }
    cur.count += 1;
    map.set(dateKey, cur);
  }

  const result = Array.from(map.entries())
    .filter(([, item]) => item.validCount > 0)
    .map(([date, item]) => ({
      date,
      value: Number(item.value.toFixed(2)),
      value2: measureCol2 ? Number(item.value2.toFixed(2)) : undefined,
      count: item.count,
      validCount: item.validCount,
    }));

  return result.sort((a, b) => a.date.localeCompare(b.date));
}
