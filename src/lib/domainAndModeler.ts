import {
  ColumnProfile,
  DomainDetectionResult,
  StarSchemaModel,
  DimensionTable,
  StarSchemaRelationship,
} from '../types';

export function detectDomain(profiles: ColumnProfile[]): DomainDetectionResult {
  const colNames = profiles.map((p) => p.name.toLowerCase());
  const colString = colNames.join(' ');

  let salesScore = 0;
  let saasScore = 0;
  let logisticsScore = 0;
  let financeScore = 0;
  let hrScore = 0;
  let healthcareScore = 0;
  let manufacturingScore = 0;
  let marketingScore = 0;
  let educationScore = 0;

  // Retail / Sales
  ['sale', 'order', 'revenue', 'sub_category', 'store', 'cart', 'retail', 'pos', 'checkout', 'sku'].forEach((w) => {
    if (colString.includes(w)) salesScore += 2;
  });

  // SaaS / Subscription
  ['arr', 'mrr', 'churn', 'subscription', 'seat', 'renewal', 'plan', 'tier', 'mrr_growth', 'license', 'nrr'].forEach((w) => {
    if (colString.includes(w)) saasScore += 3;
  });

  // Logistics / Supply Chain
  ['shipment', 'transit', 'carrier', 'origin', 'destination', 'delivery', 'fleet', 'warehouse', 'freight', 'dispatch', 'tracking'].forEach((w) => {
    if (colString.includes(w)) logisticsScore += 3;
  });

  // Finance / Accounting
  ['ebitda', 'debit', 'credit', 'ledger', 'balance', 'asset', 'liability', 'equity', 'expense', 'budget', 'variance'].forEach((w) => {
    if (colString.includes(w)) financeScore += 3;
  });

  // HR / People
  ['employee', 'salary', 'headcount', 'attrition', 'tenure', 'department', 'job_title', 'performance_rating', 'hiring'].forEach((w) => {
    if (colString.includes(w)) hrScore += 3;
  });

  // Healthcare
  ['patient', 'doctor', 'hospital', 'clinic', 'diagnosis', 'treatment', 'admission', 'discharge', 'bed', 'dosage', 'prescription'].forEach((w) => {
    if (colString.includes(w)) healthcareScore += 3;
  });

  // Manufacturing / IoT
  ['machine', 'sensor', 'defect', 'yield', 'downtime', 'production_line', 'batch', 'tolerance', 'scrap', 'cycle_time'].forEach((w) => {
    if (colString.includes(w)) manufacturingScore += 3;
  });

  // Marketing
  ['campaign', 'clicks', 'impressions', 'ctr', 'cpc', 'conversions', 'lead', 'utm_source', 'bounce_rate', 'ad_spend'].forEach((w) => {
    if (colString.includes(w)) marketingScore += 3;
  });

  // Education
  ['student', 'course', 'grade', 'gpa', 'instructor', 'semester', 'enrollment', 'exam', 'tuition'].forEach((w) => {
    if (colString.includes(w)) educationScore += 3;
  });

  const scores = [
    { domain: 'B2B SaaS & Subscription Intelligence', score: saasScore, kpis: ['ARR', 'MRR', 'Logo Churn %', 'Net Revenue Retention', 'ARPU'] },
    { domain: 'Supply Chain, Logistics & Delivery', score: logisticsScore, kpis: ['On-Time Delivery Rate', 'Average Transit Time', 'Total Freight Spend', 'Carrier Exception Rate'] },
    { domain: 'Corporate Financial & P&L Reporting', score: financeScore, kpis: ['Operating Income', 'EBITDA', 'Expense Ratio', 'Budget vs Actual Variance %'] },
    { domain: 'Human Resources & People Analytics', score: hrScore, kpis: ['Headcount', 'Annual Turnover Rate', 'Average Tenure', 'Compensation Ratio'] },
    { domain: 'Healthcare & Clinical Analytics', score: healthcareScore, kpis: ['Patient Encounters', 'Average Length of Stay', 'Readmission Rate', 'Bed Utilization %'] },
    { domain: 'Manufacturing & Industrial Quality', score: manufacturingScore, kpis: ['Production Volume', 'Defect Rate (PPM)', 'First Pass Yield %', 'Overall Equipment Effectiveness'] },
    { domain: 'Digital Marketing & Acquisition', score: marketingScore, kpis: ['Cost Per Acquisition (CPA)', 'Click-Through Rate (CTR)', 'Conversion Rate', 'Return on Ad Spend (ROAS)'] },
    { domain: 'Higher Education & Academic Operations', score: educationScore, kpis: ['Total Enrollment', 'Course Completion Rate', 'Average GPA', 'Retention Rate'] },
    { domain: 'Retail, Commerce & Omnichannel Sales', score: salesScore, kpis: ['Gross Revenue', 'Total Order Count', 'Average Order Value (AOV)', 'Gross Profit Margin %'] },
  ];

  scores.sort((a, b) => b.score - a.score);
  const best = scores[0];

  if (best.score >= 4) {
    const confidence = Math.min(0.96, 0.75 + (best.score * 0.03));
    return {
      inferredDomain: best.domain,
      confidence: Number(confidence.toFixed(2)),
      justification: `High semantic alignment based on recognized attributes in dataset schema.`,
      suggestedKpis: best.kpis,
    };
  }

  // Generic / Unknown Domain without assuming retail
  return {
    inferredDomain: 'Generic Business Analytics (Unclassified)',
    confidence: 0.65,
    justification: 'Dataset does not strongly match a specialized industry vertical. Applying domain-agnostic analytical reductions.',
    suggestedKpis: ['Record Count', 'Primary Measure Total', 'Measure Average', 'Unique Dimension Keys', 'Spread & Variance'],
  };
}

export function buildStarSchema(profiles: ColumnProfile[], rowCount: number): StarSchemaModel {
  const measures = profiles
    .filter((p) => p.semanticCategory === 'MEASURE' || p.semanticCategory === 'CURRENCY' || p.semanticCategory === 'PERCENTAGE')
    .map((p) => p.name);

  const keys = profiles
    .filter((p) => p.semanticCategory === 'ID' || p.name.toLowerCase().includes('id') || p.isPrimaryKeyCandidate)
    .map((p) => p.name);

  // Group columns into dimensions
  const customerCols = profiles
    .filter((p) => p.semanticCategory === 'CUSTOMER' || p.name.toLowerCase().includes('customer') || p.name.toLowerCase().includes('client') || p.name.toLowerCase().includes('account'))
    .map((p) => p.name);

  const productCols = profiles
    .filter((p) => p.semanticCategory === 'PRODUCT' || p.name.toLowerCase().includes('product') || p.name.toLowerCase().includes('item') || p.name.toLowerCase().includes('sku'))
    .map((p) => p.name);

  const geoCols = profiles
    .filter((p) => p.semanticCategory === 'LOCATION' || p.name.toLowerCase().includes('city') || p.name.toLowerCase().includes('region') || p.name.toLowerCase().includes('country') || p.name.toLowerCase().includes('state'))
    .map((p) => p.name);

  const dateCols = profiles
    .filter((p) => p.semanticCategory === 'DATE' || p.inferredType === 'date')
    .map((p) => p.name);

  const dimensionTables: DimensionTable[] = [];
  const relationships: StarSchemaRelationship[] = [];

  const primaryDateCol = dateCols[0] || 'Transaction_Date';

  // 1. Dim_Date (Formal continuous date dimension)
  dimensionTables.push({
    name: 'Dim_Date',
    key: 'DateKey',
    attributes: [
      'Full_Date',
      'Calendar_Year',
      'Calendar_Quarter',
      'Month_Name',
      'Month_Number',
      'Week_Number',
      'Day_of_Week',
      'Is_Weekend',
      'Is_Month_End',
      'Fiscal_Quarter',
      'Fiscal_Year',
    ],
    recordsCount: Math.min(365, Math.max(1, rowCount)),
  });

  relationships.push({
    id: 'rel-date',
    fromTable: 'Fact_Transactions',
    fromColumn: primaryDateCol,
    toTable: 'Dim_Date',
    toColumn: 'DateKey',
    cardinality: 'N:1',
    filterDirection: 'Single',
  });

  // 2. Dim_Customer / Entity
  if (customerCols.length > 0) {
    const custKey = customerCols.find((c) => c.toLowerCase().includes('id')) || customerCols[0];
    dimensionTables.push({
      name: 'Dim_Customer',
      key: custKey,
      attributes: customerCols,
      recordsCount: Math.min(Math.round(rowCount * 0.4), rowCount),
    });
    relationships.push({
      id: 'rel-customer',
      fromTable: 'Fact_Transactions',
      fromColumn: custKey,
      toTable: 'Dim_Customer',
      toColumn: custKey,
      cardinality: 'N:1',
      filterDirection: 'Single',
    });
  }

  // 3. Dim_Product / Item
  if (productCols.length > 0) {
    const prodKey = productCols.find((c) => c.toLowerCase().includes('id') || c.toLowerCase().includes('sku')) || productCols[0];
    dimensionTables.push({
      name: 'Dim_Product',
      key: prodKey,
      attributes: productCols,
      recordsCount: Math.min(Math.round(rowCount * 0.3), rowCount),
    });
    relationships.push({
      id: 'rel-product',
      fromTable: 'Fact_Transactions',
      fromColumn: prodKey,
      toTable: 'Dim_Product',
      toColumn: prodKey,
      cardinality: 'N:1',
      filterDirection: 'Single',
    });
  }

  // 4. Dim_Geography
  if (geoCols.length > 0) {
    const geoKey = geoCols[0];
    dimensionTables.push({
      name: 'Dim_Geography',
      key: geoKey,
      attributes: geoCols,
      recordsCount: Math.min(Math.round(rowCount * 0.15), rowCount),
    });
    relationships.push({
      id: 'rel-geo',
      fromTable: 'Fact_Transactions',
      fromColumn: geoKey,
      toTable: 'Dim_Geography',
      toColumn: geoKey,
      cardinality: 'N:1',
      filterDirection: 'Single',
    });
  }

  return {
    factTable: {
      name: 'Fact_Transactions',
      grain: 'One row per recorded analytical transaction or event line item',
      measures: measures.length > 0 ? measures : ['Record_Count'],
      keys: keys.length > 0 ? keys : ['Transaction_ID'],
    },
    dimensionTables,
    relationships,
    dateHierarchy: ['Calendar_Year', 'Calendar_Quarter', 'Month_Name', 'Full_Date'],
  };
}
