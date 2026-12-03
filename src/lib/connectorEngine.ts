import {
  DataConnectorConfig,
  DataDriftReport,
  ColumnProfile,
  ConnectorType,
  HistoricalBaselineSnapshot,
} from '../types';

export function isConnectorTypeImplemented(type: ConnectorType): boolean {
  return type === 'POSTGRESQL' || type === 'REST_API';
}

export function getDefaultConnectors(): DataConnectorConfig[] {
  return [
    {
      id: 'conn-postgres-dw',
      name: 'PostgreSQL Warehouse',
      type: 'POSTGRESQL',
      host: '',
      port: 5432,
      database: '',
      username: '',
      status: 'CONFIGURED_UNVERIFIED',
      refreshCadence: 'MANUAL',
      selectedTables: [],
      lastError: 'Not yet verified. Configure host and run a server connectivity probe.',
    },
    {
      id: 'conn-rest-crm',
      name: 'External REST API Endpoint',
      type: 'REST_API',
      endpointUrl: '',
      database: '',
      status: 'CONFIGURED_UNVERIFIED',
      refreshCadence: 'MANUAL',
      selectedTables: [],
      lastError: 'Not yet verified. Configure HTTPS endpoint URL and run a server probe.',
    },
    {
      id: 'conn-sheets-kpi',
      name: 'Google Sheets Integration',
      type: 'GOOGLE_SHEETS',
      database: '',
      status: 'NOT_IMPLEMENTED',
      refreshCadence: 'MANUAL',
      selectedTables: [],
      lastError: 'Google Sheets connector adapter is not yet implemented.',
    },
    {
      id: 'conn-mysql-replica',
      name: 'MySQL Storefront',
      type: 'MYSQL',
      host: '',
      port: 3306,
      database: '',
      username: '',
      status: 'NOT_IMPLEMENTED',
      refreshCadence: 'MANUAL',
      selectedTables: [],
      lastError: 'MySQL connector adapter is not yet implemented.',
    },
  ];
}

export function createBaselineSnapshot(
  datasetName: string,
  profiles: ColumnProfile[],
  rowCount: number,
  duplicateRowCount: number,
  duplicateIdsCount: number,
  source: 'POSTGRESQL' | 'BROWSER_LOCAL'
): HistoricalBaselineSnapshot {
  return {
    id: `base-${Date.now().toString(36)}`,
    datasetName,
    capturedAt: new Date().toISOString(),
    rowCount,
    duplicateRowCount,
    duplicateIdsCount,
    columnStats: profiles.map((p) => ({
      name: p.name,
      inferredType: p.inferredType,
      nullPercentage: Number(p.nullPercentage.toFixed(2)),
      uniqueCount: p.uniqueCount,
    })),
    source,
  };
}

/**
 * Computes genuine schema and distribution drift against a previously captured
 * HistoricalBaselineSnapshot. Never fabricates hardcoded historical baselines.
 */
export function computeDataDrift(
  currentProfiles: ColumnProfile[],
  rowCount: number,
  duplicateRowCount: number = 0,
  duplicateIdsCount: number = 0,
  baseline: HistoricalBaselineSnapshot | null = null
): DataDriftReport {
  const items: DataDriftReport['items'] = [];

  // Static integrity checks (valid with or without a historical baseline)
  if (duplicateRowCount > 0) {
    const dupPct = rowCount > 0 ? ((duplicateRowCount / rowCount) * 100).toFixed(1) : '0';
    items.push({
      column: 'All Columns (Row Hash)',
      driftType: 'NULL_RATE_SURGE',
      severity: duplicateRowCount > 10 ? 'CRITICAL' : 'WARNING',
      baselineVal: baseline
        ? `${baseline.duplicateRowCount.toLocaleString()} duplicate rows in baseline`
        : 'Target: 0 exact duplicate rows',
      currentVal: `${duplicateRowCount.toLocaleString()} identical duplicate rows (${dupPct}%)`,
      actionRequired: 'Deduplicate dataset using canonical hashing or upstream source deduplication.',
    });
  }

  if (duplicateIdsCount > 0) {
    items.push({
      column: 'Entity Identifier / Primary Key',
      driftType: 'CARDINALITY_SPIKE',
      severity: 'CRITICAL',
      baselineVal: baseline
        ? `${baseline.duplicateIdsCount.toLocaleString()} duplicate IDs in baseline`
        : 'Target: 100% unique primary keys',
      currentVal: `${duplicateIdsCount.toLocaleString()} duplicate identifier records found`,
      actionRequired: 'Enforce relational primary key constraint to prevent dimensional fan-out.',
    });
  }

  let volumeDriftPct = 0;

  if (baseline) {
    // 1. Volume drift against actual baseline rowCount
    if (baseline.rowCount > 0) {
      volumeDriftPct = Number((((rowCount - baseline.rowCount) / baseline.rowCount) * 100).toFixed(1));
      if (Math.abs(volumeDriftPct) >= 20) {
        items.push({
          column: 'Dataset Row Volume',
          driftType: 'VOLUME_DROP',
          severity: Math.abs(volumeDriftPct) >= 40 ? 'CRITICAL' : 'WARNING',
          baselineVal: `${baseline.rowCount.toLocaleString()} rows (${new Date(baseline.capturedAt).toLocaleDateString()})`,
          currentVal: `${rowCount.toLocaleString()} rows (${volumeDriftPct > 0 ? '+' : ''}${volumeDriftPct}%)`,
          actionRequired: 'Verify upstream extraction window or filter criteria for missing/extra records.',
        });
      }
    }

    const baselineMap = new Map(baseline.columnStats.map((c) => [c.name, c]));
    const currentMap = new Map(currentProfiles.map((p) => [p.name, p]));

    // 2. Added / modified columns
    for (const currentCol of currentProfiles) {
      const prior = baselineMap.get(currentCol.name);
      if (!prior) {
        items.push({
          column: currentCol.name,
          driftType: 'SCHEMA_ADDED',
          severity: 'INFO',
          baselineVal: 'Column absent in captured baseline',
          currentVal: `Added (${currentCol.inferredType}, ${currentCol.uniqueCount} distinct)`,
          actionRequired: 'Review new column and map it in the Star Schema or Semantic Layer if needed.',
        });
        continue;
      }

      if (prior.inferredType !== currentCol.inferredType) {
        items.push({
          column: currentCol.name,
          driftType: 'TYPE_CHANGED',
          severity: 'CRITICAL',
          baselineVal: `Type: ${prior.inferredType}`,
          currentVal: `Type: ${currentCol.inferredType}`,
          actionRequired: 'Breaking schema mutation detected. Inspect mixed values or upstream type cast.',
        });
      }

      const nullDelta = currentCol.nullPercentage - prior.nullPercentage;
      if (nullDelta >= 5) {
        items.push({
          column: currentCol.name,
          driftType: 'NULL_RATE_SURGE',
          severity: nullDelta >= 15 ? 'CRITICAL' : 'WARNING',
          baselineVal: `${prior.nullPercentage.toFixed(1)}% nulls in baseline`,
          currentVal: `${currentCol.nullPercentage.toFixed(1)}% nulls (+${nullDelta.toFixed(1)} pp)`,
          actionRequired: 'Investigate upstream pipeline changes causing missing values in this column.',
        });
      }

      if (prior.uniqueCount > 0 && currentCol.uniqueCount >= prior.uniqueCount * 2 && currentCol.uniqueCount - prior.uniqueCount >= 10) {
        items.push({
          column: currentCol.name,
          driftType: 'CARDINALITY_SPIKE',
          severity: 'WARNING',
          baselineVal: `${prior.uniqueCount.toLocaleString()} distinct values in baseline`,
          currentVal: `${currentCol.uniqueCount.toLocaleString()} distinct values`,
          actionRequired: 'Check for unnormalized casing, whitespace, or unexpected dimension keys.',
        });
      }
    }

    // 3. Dropped columns
    for (const priorCol of baseline.columnStats) {
      if (!currentMap.has(priorCol.name)) {
        items.push({
          column: priorCol.name,
          driftType: 'SCHEMA_DROPPED',
          severity: 'CRITICAL',
          baselineVal: `Present (${priorCol.inferredType}) in baseline`,
          currentVal: 'Missing from active dataset',
          actionRequired: 'Restore dropped column or update dependent metrics and semantic formulas.',
        });
      }
    }
  }

  const schemaDriftCount = items.filter((i) => i.driftType.startsWith('SCHEMA')).length;
  const typeDriftCount = items.filter((i) => i.driftType === 'TYPE_CHANGED').length;
  const nullRateDriftCount = items.filter((i) => i.driftType === 'NULL_RATE_SURGE').length;
  const cardinalityDriftCount = items.filter((i) => i.driftType === 'CARDINALITY_SPIKE').length;

  return {
    timestamp: new Date().toISOString(),
    hasDrift: items.length > 0,
    baselineCapturedAt: baseline ? baseline.capturedAt : null,
    baselineSource: baseline ? baseline.source : 'NONE',
    schemaDriftCount,
    typeDriftCount,
    nullRateDriftCount,
    cardinalityDriftCount,
    volumeDriftPct,
    items,
  };
}
