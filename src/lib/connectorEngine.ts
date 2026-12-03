import {
  DataConnectorConfig,
  DataDriftReport,
  ColumnProfile,
  RawRow,
} from '../types';

export function getDefaultConnectors(): DataConnectorConfig[] {
  return [
    {
      id: 'conn-postgres-dw',
      name: 'PostgreSQL Enterprise Data Warehouse',
      type: 'POSTGRESQL',
      host: 'localhost',
      port: 5432,
      database: 'analytics_dw',
      username: 'readonly_analyst',
      status: 'CONFIGURATION_REQUIRED',
      refreshCadence: 'HOURLY',
      selectedTables: [],
    },
    {
      id: 'conn-sheets-kpi',
      name: 'Google Sheets Live Targets',
      type: 'GOOGLE_SHEETS',
      database: '',
      status: 'CONFIGURATION_REQUIRED',
      refreshCadence: 'DAILY',
      selectedTables: [],
    },
    {
      id: 'conn-mysql-replica',
      name: 'MySQL E-Commerce Storefront',
      type: 'MYSQL',
      host: '',
      port: 3306,
      database: '',
      username: '',
      status: 'CONFIGURATION_REQUIRED',
      refreshCadence: 'MANUAL',
      selectedTables: [],
    },
    {
      id: 'conn-rest-crm',
      name: 'CRM REST API Endpoint',
      type: 'REST_API',
      database: '',
      status: 'CONFIGURATION_REQUIRED',
      refreshCadence: 'HOURLY',
      selectedTables: [],
    },
  ];
}

export function computeDataDrift(
  currentProfiles: ColumnProfile[],
  rowCount: number,
  duplicateRowCount: number = 0,
  duplicateIdsCount: number = 0
): DataDriftReport {
  const items: DataDriftReport['items'] = [];

  // Check for duplicate row drift
  if (duplicateRowCount > 0) {
    const dupPct = rowCount > 0 ? ((duplicateRowCount / rowCount) * 100).toFixed(1) : '0';
    items.push({
      column: 'All Columns (Row Hash)',
      driftType: 'NULL_RATE_SURGE',
      severity: duplicateRowCount > 10 ? 'CRITICAL' : 'WARNING',
      baselineVal: '0 exact duplicates (Golden Baseline)',
      currentVal: `${duplicateRowCount.toLocaleString()} identical duplicate rows (${dupPct}%)`,
      actionRequired: 'Deduplicate dataset using canonical hashing or upstream source deduplication.',
    });
  }

  // Check for primary key candidate collisions
  if (duplicateIdsCount > 0) {
    items.push({
      column: 'Entity Identifier / Primary Key',
      driftType: 'CARDINALITY_SPIKE',
      severity: 'CRITICAL',
      baselineVal: 'Strict 100% uniqueness constraint',
      currentVal: `${duplicateIdsCount.toLocaleString()} duplicate identifier records found`,
      actionRequired: 'Enforce relational primary key constraint to prevent dimensional fan-out in star schema.',
    });
  }

  // Check for elevated null rates
  currentProfiles.forEach((p) => {
    if (p.nullPercentage > 5) {
      items.push({
        column: p.name,
        driftType: 'NULL_RATE_SURGE',
        severity: p.nullPercentage > 15 ? 'CRITICAL' : 'WARNING',
        baselineVal: '0.5% historical nulls',
        currentVal: `${p.nullPercentage.toFixed(1)}% nulls observed`,
        actionRequired: 'Verify ETL pipeline ingestion filter or schema change upstream.',
      });
    }

    if (p.isPrimaryKeyCandidate && p.inferredType === 'string') {
      items.push({
        column: p.name,
        driftType: 'CARDINALITY_SPIKE',
        severity: 'INFO',
        baselineVal: 'Categorical dimension (<50 distinct)',
        currentVal: `${p.uniqueCount} unique keys`,
        actionRequired: 'Check if non-conforming IDs are polluting the dimension table.',
      });
    }
  });

  const schemaDriftCount = items.filter((i) => i.driftType.startsWith('SCHEMA')).length;
  const typeDriftCount = items.filter((i) => i.driftType === 'TYPE_CHANGED').length;
  const nullRateDriftCount = items.filter((i) => i.driftType === 'NULL_RATE_SURGE').length;
  const cardinalityDriftCount = items.filter((i) => i.driftType === 'CARDINALITY_SPIKE').length;

  return {
    timestamp: new Date().toISOString(),
    hasDrift: items.length > 0,
    schemaDriftCount,
    typeDriftCount,
    nullRateDriftCount,
    cardinalityDriftCount,
    volumeDriftPct: 0.0,
    items,
  };
}
