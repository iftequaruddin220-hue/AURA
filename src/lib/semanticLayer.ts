import { ColumnProfile, SemanticMetric } from '../types';
import { formatNumber, classifyProfitMarginSemantics } from './metricEngine';
import {
  aggregateMetricColumn,
  computeSafeRatio,
  FORMULA_REGISTER,
} from './analyticalContract';
import { parseInternationalNumber, detectColumnCurrencies } from './numberParser';
import { detectExplicitCurrency } from './dashboard/semanticProfile';

export interface SemanticFieldMetadata {
  name: string;
  physicalType: 'string' | 'number' | 'date' | 'boolean';
  semanticType:
    | 'identifier'
    | 'date'
    | 'datetime'
    | 'measure'
    | 'dimension'
    | 'categorical'
    | 'currency'
    | 'percentage'
    | 'ratio'
    | 'geographic'
    | 'text'
    | 'status'
    | 'unknown';
  role: 'dimension' | 'measure' | 'key' | 'temporal' | 'attribute';
  domain: string;
  aggregation: 'sum' | 'avg' | 'count' | 'min' | 'max' | 'ratio' | 'none';
  additiveBehavior: 'fully_additive' | 'semi_additive' | 'non_additive';
  nullable: boolean;
  cardinality: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number;
  description: string;
}

function getColumnCurrencySymbol(rows: Record<string, any>[], colName: string): string {
  const cellAudit = detectColumnCurrencies(rows, colName);
  if (cellAudit.hasMixedCurrencies) return '';
  if (cellAudit.currencies.length === 1) return cellAudit.currencies[0];
  return detectExplicitCurrency(colName, rows.slice(0, 25).map((r) => r[colName])).currencySymbol || '';
}

/**
 * Builds a formal semantic catalog of fields and metrics from column profiles.
 * Enforces non-additive rules (ratios are never summed, AOV respects verified key grain,
 * mixed currencies are flagged, and missing values are never coerced to 0).
 */
export function buildSemanticCatalog(
  profiles: ColumnProfile[],
  rows: Record<string, any>[],
  _filename: string
): SemanticMetric[] {
  const metrics: SemanticMetric[] = [];
  if (!rows || rows.length === 0) return metrics;

  const colNames = Object.keys(rows[0]);
  const totalRowCount = rows.length;

  const dimensionCols = profiles
    .filter(
      (p) =>
        p.semanticCategory === 'DIMENSION' ||
        p.semanticCategory === 'CATEGORY' ||
        p.semanticCategory === 'LOCATION' ||
        p.semanticCategory === 'CUSTOMER' ||
        p.semanticCategory === 'PRODUCT'
    )
    .map((p) => p.name);

  // Identify core measures
  const revenueCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      l === 'sales' ||
      l === 'revenue' ||
      l === 'amount' ||
      l === 'arr' ||
      l === 'mrr' ||
      l.includes('revenue') ||
      l.includes('sales_amount')
    );
  });

  const profitCol =
    colNames.find((c) => /^(net_income|net_profit)$/i.test(c.trim())) ||
    colNames.find((c) => /^(operating_income|operating_profit|ebit)$/i.test(c.trim())) ||
    colNames.find((c) => /^(gross_profit)$/i.test(c.trim())) ||
    colNames.find((c) => {
      const l = c.toLowerCase();
      return !l.includes('margin') && !l.includes('pct') && (l === 'profit' || l.includes('profit') || l.includes('income'));
    });

  const quantityCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return l === 'quantity' || l === 'units' || l === 'seats' || l === 'volume';
  });

  const discountCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return l.includes('discount') || l.includes('concession');
  });

  const orderKeyCol = colNames.find((c) =>
    /^(order_id|transaction_id|txn_id|invoice_id|deal_id|ticket_id)$/i.test(c.trim())
  );
  const accountKeyCol = colNames.find((c) =>
    /^(customer_id|account_id|client_id|subscriber_id|org_id)$/i.test(c.trim())
  );

  // 1. Gross Volume / Revenue
  if (revenueCol) {
    const revAgg = aggregateMetricColumn(rows, revenueCol, 'SUM');
    const revSym = getColumnCurrencySymbol(rows, revenueCol);
    const totalRev = revAgg.value ?? 0;
    const isArr = revenueCol.toUpperCase().includes('ARR');
    const isMrr = revenueCol.toUpperCase().includes('MRR');
    const hasMixedCurrency = revAgg.status === 'MIXED_CURRENCY';

    metrics.push({
      id: 'sm-gross-revenue',
      name: isArr ? 'Annual Recurring Revenue (ARR)' : isMrr ? 'Monthly Recurring Revenue (MRR)' : 'Total Revenue',
      description: 'Total economic transaction volume recognized across valid finite rows (Fully Additive).',
      formula: hasMixedCurrency
        ? `SUM( '${revenueCol}' ) [BLOCKED: MIXED_CURRENCY]`
        : `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      format: 'currency',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Office of the CFO / Global FP&A',
      validationStatus: revAgg.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: revenueCol,
      lineageId: `lin-${revenueCol}`,
      calculatedValue: revAgg.value !== null ? Number(totalRev.toFixed(2)) : undefined,
      formattedValue: hasMixedCurrency
        ? 'Mixed Currencies (FX Required)'
        : revAgg.status === 'AVAILABLE'
        ? formatNumber(totalRev, Boolean(revSym), false, '', 'ratio', revSym)
        : '—',
      tier: 'TIER_1_CORE',
      dependencies: [revenueCol],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'fully_additive',
      formulaId: FORMULA_REGISTER.SUM.id,
      formulaVersion: FORMULA_REGISTER.SUM.version,
      analyticalStatus: revAgg.status,
      populationAccounting: revAgg,
      limitations: revAgg.limitations,
    });

    // 2. Average Order / Deal Value (Grain-aware derived ratio)
    let denom = revAgg.validRows;
    let aovName = isArr
      ? 'Average ARR per Valid Record'
      : isMrr
      ? 'Average MRR per Valid Record'
      : 'Average Revenue per Valid Record';
    let aovDenomFormula = `${revAgg.validRows} valid rows`;
    let aovFormulaId: string = FORMULA_REGISTER.AVG.id;

    if ((isArr || isMrr) && accountKeyCol) {
      const acctDistinct = aggregateMetricColumn(
        rows.filter((r) => parseInternationalNumber(r[revenueCol]).isValid),
        accountKeyCol,
        'DISTINCT_COUNT'
      );
      if ((acctDistinct.value ?? 0) > 0) {
        denom = acctDistinct.value!;
        aovName = isArr ? 'Average ARR / Account' : 'Average MRR / Account';
        aovDenomFormula = `DISTINCTCOUNT('${accountKeyCol}')`;
        aovFormulaId = FORMULA_REGISTER.ARR_PER_ACCOUNT.id;
      }
    } else if (!isArr && !isMrr && orderKeyCol) {
      const orderDistinct = aggregateMetricColumn(
        rows.filter((r) => parseInternationalNumber(r[revenueCol]).isValid),
        orderKeyCol,
        'DISTINCT_COUNT'
      );
      if ((orderDistinct.value ?? 0) > 0) {
        denom = orderDistinct.value!;
        aovName = 'Average Order Value (AOV)';
        aovDenomFormula = `DISTINCTCOUNT('${orderKeyCol}')`;
        aovFormulaId = FORMULA_REGISTER.AOV.id;
      }
    }

    const aovRatio = hasMixedCurrency
      ? { value: null, status: 'MIXED_CURRENCY' as const }
      : computeSafeRatio(revAgg.value, denom);

    metrics.push({
      id: 'sm-aov',
      name: aovName,
      description: 'Mean economic volume per verified grain unit (Non-Additive Ratio).',
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), ${aovDenomFormula} )`,
      numerator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      denominator: aovDenomFormula,
      format: 'currency',
      aggregation: 'derived',
      dimensions: dimensionCols,
      owner: 'Commercial Strategy & Revenue Operations',
      validationStatus: aovRatio.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: revenueCol,
      lineageId: `lin-aov`,
      calculatedValue: aovRatio.value !== null ? Number(aovRatio.value.toFixed(2)) : undefined,
      formattedValue:
        aovRatio.status === 'AVAILABLE' && aovRatio.value !== null
          ? formatNumber(aovRatio.value, Boolean(revSym), false, '', 'ratio', revSym)
          : hasMixedCurrency
          ? 'Mixed Currencies (FX Required)'
          : '—',
      tier: 'TIER_2_OPERATIONAL',
      dependencies: ['sm-gross-revenue', 'sm-order-count'],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'non_additive_ratio',
      formulaId: aovFormulaId,
      formulaVersion: '2.0.0',
      analyticalStatus: aovRatio.status,
      populationAccounting: revAgg,
    });
  }

  // 3. Profit & Classified Margin % (Strict Ratio of Aggregations)
  if (profitCol && revenueCol) {
    const profitAgg = aggregateMetricColumn(rows, profitCol, 'SUM');
    const revAgg = aggregateMetricColumn(rows, revenueCol, 'SUM');
    const profitSym = getColumnCurrencySymbol(rows, profitCol);
    const marginSemantics = classifyProfitMarginSemantics(profitCol);

    const hasMixed = profitAgg.status === 'MIXED_CURRENCY' || revAgg.status === 'MIXED_CURRENCY';
    const marginRatio = hasMixed
      ? { value: null, status: 'MIXED_CURRENCY' as const, limitation: 'Currency mismatch.' }
      : computeSafeRatio(profitAgg.value, revAgg.value);

    const totalProfit = profitAgg.value ?? 0;

    metrics.push({
      id: 'sm-net-profit',
      name: marginSemantics.totalName.replace(/^Total /, ''),
      description: `Aggregate ${marginSemantics.totalName.toLowerCase()} across ${profitAgg.validRows.toLocaleString()} valid observations (Fully Additive).`,
      formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      format: 'currency',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Corporate FP&A',
      validationStatus: profitAgg.status === 'AVAILABLE' && totalProfit >= 0 ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: profitCol,
      lineageId: `lin-${profitCol}`,
      calculatedValue: profitAgg.value !== null ? Number(totalProfit.toFixed(2)) : undefined,
      formattedValue: hasMixed
        ? 'Mixed Currencies (FX Required)'
        : profitAgg.status === 'AVAILABLE'
        ? formatNumber(totalProfit, Boolean(profitSym), false, '', 'ratio', profitSym)
        : '—',
      tier: 'TIER_1_CORE',
      dependencies: [profitCol],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'fully_additive',
      formulaId: FORMULA_REGISTER.SUM.id,
      formulaVersion: FORMULA_REGISTER.SUM.version,
      analyticalStatus: profitAgg.status,
      populationAccounting: profitAgg,
    });

    metrics.push({
      id: 'sm-gross-margin-pct',
      name: marginSemantics.marginName,
      description: `Ratio of ${marginSemantics.totalName.toLowerCase()} relative to revenue: SUM(${profitCol}) / SUM(${revenueCol}).`,
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${profitCol}] ), SUM( 'Fact_Transactions'[${revenueCol}] ) )`,
      numerator: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      denominator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      format: 'percentage',
      aggregation: 'derived',
      dimensions: dimensionCols,
      owner: 'Corporate FP&A',
      validationStatus:
        marginRatio.status === 'AVAILABLE' && (marginRatio.value ?? 0) >= 0 ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: `${profitCol}, ${revenueCol}`,
      lineageId: `lin-margin`,
      calculatedValue: marginRatio.value !== null ? Number(marginRatio.value.toFixed(4)) : undefined,
      formattedValue:
        marginRatio.status === 'AVAILABLE' && marginRatio.value !== null
          ? formatNumber(marginRatio.value, false, true, '%', 'ratio', '')
          : '—',
      tier: 'TIER_1_CORE',
      dependencies: ['sm-net-profit', 'sm-gross-revenue'],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'non_additive_ratio',
      formulaId: marginSemantics.formulaSpec.id,
      formulaVersion: marginSemantics.formulaSpec.version,
      analyticalStatus: marginRatio.status,
      percentScale: 'ratio',
      limitations: marginRatio.limitation ? [marginRatio.limitation] : undefined,
    });
  } else if (profitCol) {
    const profitAgg = aggregateMetricColumn(rows, profitCol, 'SUM');
    const profitSym = getColumnCurrencySymbol(rows, profitCol);
    const marginSemantics = classifyProfitMarginSemantics(profitCol);
    const hasMixed = profitAgg.status === 'MIXED_CURRENCY';
    const totalProfit = profitAgg.value ?? 0;
    const prettyProfitName =
      marginSemantics.kind === 'PROFIT'
        ? `Total ${profitCol.replace(/_/g, ' ')}`
        : marginSemantics.totalName;

    metrics.push({
      id: 'sm-net-profit',
      name: prettyProfitName,
      description: `Aggregate ${prettyProfitName.toLowerCase()} across ${profitAgg.validRows.toLocaleString()} valid observations (Fully Additive).`,
      formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      format: profitSym ? 'currency' : 'number',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Corporate FP&A',
      validationStatus: profitAgg.status === 'AVAILABLE' && totalProfit >= 0 ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: profitCol,
      lineageId: `lin-${profitCol}`,
      calculatedValue: profitAgg.value !== null ? Number(totalProfit.toFixed(2)) : undefined,
      formattedValue: hasMixed
        ? 'Mixed Currencies (FX Required)'
        : profitAgg.status === 'AVAILABLE'
        ? formatNumber(totalProfit, Boolean(profitSym), false, '', 'ratio', profitSym)
        : '—',
      tier: 'TIER_1_CORE',
      dependencies: [profitCol],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'fully_additive',
      formulaId: FORMULA_REGISTER.SUM.id,
      formulaVersion: FORMULA_REGISTER.SUM.version,
      analyticalStatus: profitAgg.status,
      populationAccounting: profitAgg,
    });
  }

  // 4. Operational Volume
  metrics.push({
    id: 'sm-order-count',
    name: 'Validated Transaction Count',
    description: 'Total count of analytical records in store.',
    formula: `COUNTROWS( 'Fact_Transactions' )`,
    numerator: `COUNTROWS( 'Fact_Transactions' )`,
    format: 'integer',
    aggregation: 'count',
    dimensions: dimensionCols,
    owner: 'Data Governance & Engineering',
    validationStatus: 'VALIDATED',
    sourceTable: 'Fact_Transactions',
    sourceColumn: '*',
    lineageId: 'lin-records',
    calculatedValue: totalRowCount,
    formattedValue: totalRowCount.toLocaleString(),
    tier: 'TIER_1_CORE',
    dependencies: [],
    lastCalculatedAt: new Date().toISOString(),
    additivity: 'fully_additive',
    formulaId: FORMULA_REGISTER.COUNT.id,
    formulaVersion: FORMULA_REGISTER.COUNT.version,
    analyticalStatus: 'AVAILABLE',
  });

  // 5. Units Sold / Quantity
  if (quantityCol) {
    const unitAgg = aggregateMetricColumn(rows, quantityCol, 'SUM');
    const totalUnits = unitAgg.value ?? 0;
    metrics.push({
      id: 'sm-units-sold',
      name: 'Total Units Distributed',
      description: 'Physical or digital volume delivered (Fully Additive).',
      formula: `SUM( 'Fact_Transactions'[${quantityCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${quantityCol}] )`,
      format: 'integer',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Supply Chain Operations',
      validationStatus: unitAgg.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: quantityCol,
      lineageId: `lin-${quantityCol}`,
      calculatedValue: unitAgg.value !== null ? totalUnits : undefined,
      formattedValue: unitAgg.status === 'AVAILABLE' ? totalUnits.toLocaleString() : '—',
      tier: 'TIER_2_OPERATIONAL',
      dependencies: [quantityCol],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'fully_additive',
      formulaId: FORMULA_REGISTER.SUM.id,
      formulaVersion: FORMULA_REGISTER.SUM.version,
      analyticalStatus: unitAgg.status,
      populationAccounting: unitAgg,
    });
  }

  // 6. Discount Ratio (Non-additive, metadata-driven percentScale — never magnitude guessing)
  if (discountCol) {
    const discAgg = aggregateMetricColumn(rows, discountCol, 'AVG');
    let pctStrings = 0;
    let nonMissing = 0;
    for (const r of rows) {
      const v = r[discountCol];
      if (v === null || v === undefined || String(v).trim() === '') continue;
      nonMissing++;
      if (typeof v === 'string' && v.trim().endsWith('%')) pctStrings++;
    }
    const discLower = discountCol.toLowerCase();
    const isPctCol =
      pctStrings >= nonMissing * 0.5 ||
      discLower.includes('pct') ||
      discLower.includes('percent') ||
      discLower.includes('rate');
    const percentScale: 'ratio' | 'points' =
      pctStrings >= nonMissing * 0.5 || discLower.includes('rate') || discLower.includes('discount')
        ? 'ratio'
        : 'points';

    const avgDiscount = discAgg.value ?? 0;
    const isCurrencyDiscount = !isPctCol && Boolean(getColumnCurrencySymbol(rows, discountCol));

    metrics.push({
      id: 'sm-avg-discount',
      name: 'Average Commercial Discount',
      description: 'Mean discount or concession across valid records (Non-Additive).',
      formula: `AVERAGE( 'Fact_Transactions'[${discountCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${discountCol}] )`,
      denominator: `${discAgg.validRows} valid observations`,
      format: isPctCol ? 'percentage' : isCurrencyDiscount ? 'currency' : 'number',
      aggregation: 'avg',
      dimensions: dimensionCols,
      owner: 'Pricing & Commercial Strategy',
      validationStatus: discAgg.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: discountCol,
      lineageId: `lin-${discountCol}`,
      calculatedValue: discAgg.value !== null ? Number(avgDiscount.toFixed(4)) : undefined,
      formattedValue:
        discAgg.status === 'AVAILABLE'
          ? isPctCol
            ? formatNumber(avgDiscount, false, true, '%', percentScale, '')
            : formatNumber(avgDiscount, isCurrencyDiscount, false, '', 'ratio', getColumnCurrencySymbol(rows, discountCol))
          : '—',
      tier: 'TIER_3_DIAGNOSTIC',
      dependencies: [discountCol],
      lastCalculatedAt: new Date().toISOString(),
      additivity: 'non_additive_ratio',
      formulaId: FORMULA_REGISTER.AVG.id,
      formulaVersion: FORMULA_REGISTER.AVG.version,
      analyticalStatus: discAgg.status,
      populationAccounting: discAgg,
      percentScale: isPctCol ? percentScale : undefined,
    });
  }

  // 7. Generic Fallback for datasets without an explicit revenue column
  if (!revenueCol) {
    const numProfiles = profiles.filter(
      (p) =>
        p.inferredType === 'number' &&
        p.semanticCategory !== 'ID' &&
        p.name !== profitCol &&
        p.name !== quantityCol &&
        p.name !== discountCol
    );
    if (numProfiles.length > 0) {
      const p = numProfiles[0];
      const sumAgg = aggregateMetricColumn(rows, p.name, 'SUM');
      const avgAgg = aggregateMetricColumn(rows, p.name, 'AVG');
      const sym = getColumnCurrencySymbol(rows, p.name);

      metrics.push({
        id: `sm-${p.name.toLowerCase()}-total`,
        name: `Total ${p.name.replace(/_/g, ' ')}`,
        description: `Sum of valid numerical observations in [${p.name}].`,
        formula: `SUM( 'Fact_Transactions'[${p.name}] )`,
        numerator: `SUM( 'Fact_Transactions'[${p.name}] )`,
        format: 'number',
        aggregation: 'sum',
        dimensions: dimensionCols,
        owner: 'Data Governance',
        validationStatus: sumAgg.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
        sourceTable: 'Fact_Transactions',
        sourceColumn: p.name,
        lineageId: `lin-${p.name}`,
        calculatedValue: sumAgg.value !== null ? Number(sumAgg.value.toFixed(2)) : undefined,
        formattedValue:
          sumAgg.status === 'AVAILABLE' && sumAgg.value !== null
            ? formatNumber(sumAgg.value, Boolean(sym), false, '', 'ratio', sym)
            : '—',
        tier: 'TIER_1_CORE',
        dependencies: [p.name],
        lastCalculatedAt: new Date().toISOString(),
        additivity: 'fully_additive',
        formulaId: FORMULA_REGISTER.SUM.id,
        formulaVersion: FORMULA_REGISTER.SUM.version,
        analyticalStatus: sumAgg.status,
        populationAccounting: sumAgg,
      });

      metrics.push({
        id: `sm-${p.name.toLowerCase()}-avg`,
        name: `Average ${p.name.replace(/_/g, ' ')}`,
        description: `Arithmetic mean of [${p.name}] per valid record.`,
        formula: `AVERAGE( 'Fact_Transactions'[${p.name}] )`,
        numerator: `SUM( 'Fact_Transactions'[${p.name}] )`,
        denominator: `${avgAgg.validRows} valid observations`,
        format: 'number',
        aggregation: 'avg',
        dimensions: dimensionCols,
        owner: 'Data Governance',
        validationStatus: avgAgg.status === 'AVAILABLE' ? 'VALIDATED' : 'WARNING',
        sourceTable: 'Fact_Transactions',
        sourceColumn: p.name,
        lineageId: `lin-${p.name}-avg`,
        calculatedValue: avgAgg.value !== null ? Number(avgAgg.value.toFixed(2)) : undefined,
        formattedValue:
          avgAgg.status === 'AVAILABLE' && avgAgg.value !== null
            ? formatNumber(avgAgg.value, Boolean(sym), false, '', 'ratio', sym)
            : '—',
        tier: 'TIER_2_OPERATIONAL',
        dependencies: [p.name],
        lastCalculatedAt: new Date().toISOString(),
        additivity: 'non_additive_ratio',
        formulaId: FORMULA_REGISTER.AVG.id,
        formulaVersion: FORMULA_REGISTER.AVG.version,
        analyticalStatus: avgAgg.status,
        populationAccounting: avgAgg,
      });
    }
  }

  return metrics;
}
