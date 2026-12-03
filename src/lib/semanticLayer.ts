import { ColumnProfile, SemanticMetric } from '../types';
import { formatNumber } from './metricEngine';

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

/**
 * Builds a formal semantic catalog of fields and metrics from column profiles.
 * Enforces non-additive rules (e.g. ratios are never summed, unit prices are averaged or weighted).
 */
export function buildSemanticCatalog(
  profiles: ColumnProfile[],
  rows: Record<string, any>[],
  filename: string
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

  const profitCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      l === 'profit' ||
      l === 'net_income' ||
      l === 'operating_income' ||
      l.includes('profit')
    );
  });

  const quantityCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return (
      l === 'quantity' ||
      l === 'units' ||
      l === 'seats' ||
      l === 'volume'
    );
  });

  const discountCol = colNames.find((c) => {
    const l = c.toLowerCase();
    return l.includes('discount') || l.includes('concession');
  });

  // 1. Gross Volume / Revenue
  if (revenueCol) {
    const totalRev = rows.reduce((acc, r) => acc + (Number(r[revenueCol]) || 0), 0);
    const isArr = revenueCol.toUpperCase().includes('ARR');
    const isMrr = revenueCol.toUpperCase().includes('MRR');

    metrics.push({
      id: 'sm-gross-revenue',
      name: isArr ? 'Annual Recurring Revenue (ARR)' : isMrr ? 'Monthly Recurring Revenue (MRR)' : 'Gross Revenue',
      description: 'Total economic transaction volume recognized prior to deductions (Fully Additive).',
      formula: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      format: 'currency',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Office of the CFO / Global FP&A',
      validationStatus: 'VALIDATED',
      sourceTable: 'Fact_Transactions',
      sourceColumn: revenueCol,
      lineageId: `lin-${revenueCol}`,
      calculatedValue: Number(totalRev.toFixed(2)),
      formattedValue: formatNumber(totalRev, true),
      tier: 'TIER_1_CORE',
      dependencies: [revenueCol],
      lastCalculatedAt: new Date().toISOString(),
    });

    // 2. Average Order / Deal Value (Derived ratio)
    const aov = totalRev / Math.max(1, totalRowCount);
    metrics.push({
      id: 'sm-aov',
      name: isArr ? 'Average ARR / Account' : 'Average Order Value (AOV)',
      description: 'Mean economic transaction volume generated per distinct transaction record (Non-Additive Ratio).',
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${revenueCol}] ), COUNTROWS('Fact_Transactions'), 0 )`,
      numerator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      denominator: `COUNTROWS('Fact_Transactions')`,
      format: 'currency',
      aggregation: 'derived',
      dimensions: dimensionCols,
      owner: 'Commercial Strategy & Revenue Operations',
      validationStatus: 'VALIDATED',
      sourceTable: 'Fact_Transactions',
      sourceColumn: revenueCol,
      lineageId: `lin-aov`,
      calculatedValue: Number(aov.toFixed(2)),
      formattedValue: formatNumber(aov, true),
      tier: 'TIER_2_OPERATIONAL',
      dependencies: ['sm-gross-revenue', 'sm-order-count'],
      lastCalculatedAt: new Date().toISOString(),
    });
  }

  // 3. Net Profit & Gross Margin % (Strict Ratio of Aggregations)
  if (profitCol && revenueCol) {
    const totalProfit = rows.reduce((acc, r) => acc + (Number(r[profitCol]) || 0), 0);
    const totalRev = rows.reduce((acc, r) => acc + (Number(r[revenueCol]) || 0), 0);
    const margin = totalRev > 0 ? totalProfit / totalRev : 0;

    metrics.push({
      id: 'sm-net-profit',
      name: 'Net Profit',
      description: 'Aggregate net profitability retained following direct costs and commercial concessions (Fully Additive).',
      formula: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      format: 'currency',
      aggregation: 'sum',
      dimensions: dimensionCols,
      owner: 'Corporate FP&A',
      validationStatus: totalProfit >= 0 ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: profitCol,
      lineageId: `lin-${profitCol}`,
      calculatedValue: Number(totalProfit.toFixed(2)),
      formattedValue: formatNumber(totalProfit, true),
      tier: 'TIER_1_CORE',
      dependencies: [profitCol],
      lastCalculatedAt: new Date().toISOString(),
    });

    metrics.push({
      id: 'sm-gross-margin-pct',
      name: 'Gross Margin %',
      description: 'Ratio of retained net profit relative to gross recognized revenue. Strictly computed as SUM(Profit) / SUM(Revenue).',
      formula: `DIVIDE( SUM( 'Fact_Transactions'[${profitCol}] ), SUM( 'Fact_Transactions'[${revenueCol}] ), 0 )`,
      numerator: `SUM( 'Fact_Transactions'[${profitCol}] )`,
      denominator: `SUM( 'Fact_Transactions'[${revenueCol}] )`,
      format: 'percentage',
      aggregation: 'derived',
      dimensions: dimensionCols,
      owner: 'Corporate FP&A',
      validationStatus: margin >= 0 ? 'VALIDATED' : 'WARNING',
      sourceTable: 'Fact_Transactions',
      sourceColumn: `${profitCol}, ${revenueCol}`,
      lineageId: `lin-margin`,
      calculatedValue: Number(margin.toFixed(4)),
      formattedValue: formatNumber(margin, false, true),
      tier: 'TIER_1_CORE',
      dependencies: ['sm-net-profit', 'sm-gross-revenue'],
      lastCalculatedAt: new Date().toISOString(),
    });
  }

  // 4. Operational Volume
  metrics.push({
    id: 'sm-order-count',
    name: 'Validated Transaction Count',
    description: 'Total count of deduplicated operational records in analytical store.',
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
  });

  // 5. Units Sold / Quantity
  if (quantityCol) {
    const totalUnits = rows.reduce((acc, r) => acc + (Number(r[quantityCol]) || 0), 0);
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
      validationStatus: 'VALIDATED',
      sourceTable: 'Fact_Transactions',
      sourceColumn: quantityCol,
      lineageId: `lin-${quantityCol}`,
      calculatedValue: totalUnits,
      formattedValue: totalUnits.toLocaleString(),
      tier: 'TIER_2_OPERATIONAL',
      dependencies: [quantityCol],
      lastCalculatedAt: new Date().toISOString(),
    });
  }

  // 6. Discount Ratio (Non-additive)
  if (discountCol) {
    const totalDiscount = rows.reduce((acc, r) => acc + (Number(r[discountCol]) || 0), 0);
    const avgDiscount = totalRowCount > 0 ? totalDiscount / totalRowCount : 0;
    metrics.push({
      id: 'sm-avg-discount',
      name: 'Average Commercial Discount',
      description: 'Mean discount or concession allocated across transactions (Non-Additive).',
      formula: `AVERAGE( 'Fact_Transactions'[${discountCol}] )`,
      numerator: `SUM( 'Fact_Transactions'[${discountCol}] )`,
      denominator: `COUNTROWS('Fact_Transactions')`,
      format: 'percentage',
      aggregation: 'avg',
      dimensions: dimensionCols,
      owner: 'Pricing & Commercial Strategy',
      validationStatus: 'VALIDATED',
      sourceTable: 'Fact_Transactions',
      sourceColumn: discountCol,
      lineageId: `lin-${discountCol}`,
      calculatedValue: Number(avgDiscount.toFixed(4)),
      formattedValue: formatNumber(avgDiscount, false, true),
      tier: 'TIER_3_DIAGNOSTIC',
      dependencies: [discountCol],
      lastCalculatedAt: new Date().toISOString(),
    });
  }

  // 7. Generic Fallback for unclassified datasets without sales/profit
  if (!revenueCol && !profitCol) {
    const numProfiles = profiles.filter((p) => p.inferredType === 'number');
    if (numProfiles.length > 0) {
      const p = numProfiles[0];
      const sum = rows.reduce((acc, r) => acc + (Number(r[p.name]) || 0), 0);
      const avg = totalRowCount > 0 ? sum / totalRowCount : 0;

      metrics.push({
        id: `sm-${p.name.toLowerCase()}-total`,
        name: `Total ${p.name.replace(/_/g, ' ')}`,
        description: `Sum of recognized numerical measure [${p.name}].`,
        formula: `SUM( 'Fact_Transactions'[${p.name}] )`,
        numerator: `SUM( 'Fact_Transactions'[${p.name}] )`,
        format: 'number',
        aggregation: 'sum',
        dimensions: dimensionCols,
        owner: 'Data Governance',
        validationStatus: 'VALIDATED',
        sourceTable: 'Fact_Transactions',
        sourceColumn: p.name,
        lineageId: `lin-${p.name}`,
        calculatedValue: Number(sum.toFixed(2)),
        formattedValue: formatNumber(sum, false),
        tier: 'TIER_1_CORE',
        dependencies: [p.name],
        lastCalculatedAt: new Date().toISOString(),
      });

      metrics.push({
        id: `sm-${p.name.toLowerCase()}-avg`,
        name: `Average ${p.name.replace(/_/g, ' ')}`,
        description: `Arithmetic mean of measure [${p.name}] per record.`,
        formula: `AVERAGE( 'Fact_Transactions'[${p.name}] )`,
        numerator: `SUM( 'Fact_Transactions'[${p.name}] )`,
        denominator: `COUNTROWS('Fact_Transactions')`,
        format: 'number',
        aggregation: 'avg',
        dimensions: dimensionCols,
        owner: 'Data Governance',
        validationStatus: 'VALIDATED',
        sourceTable: 'Fact_Transactions',
        sourceColumn: p.name,
        lineageId: `lin-${p.name}-avg`,
        calculatedValue: Number(avg.toFixed(2)),
        formattedValue: formatNumber(avg, false),
        tier: 'TIER_2_OPERATIONAL',
        dependencies: [p.name],
        lastCalculatedAt: new Date().toISOString(),
      });
    }
  }

  return metrics;
}
