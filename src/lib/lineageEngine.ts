import { ColumnProfile, TransformationLogItem, SemanticMetric } from '../types';

export interface LineageNode {
  id: string;
  name: string;
  category: 'SOURCE' | 'INGESTION' | 'TRANSFORMATION' | 'ANALYTICAL_MODEL' | 'SEMANTIC_METRIC' | 'PRESENTATION';
  description: string;
  details: {
    formula?: string;
    sourceColumn?: string;
    sourceTable?: string;
    status?: string;
    timestamp?: string;
    rowCount?: number;
    owner?: string;
    affectedRows?: number;
  };
}

export interface LineageEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface LineageGraph {
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export function buildDataLineage(
  filename: string,
  profiles: ColumnProfile[],
  transformationLog: TransformationLogItem[],
  semanticMetrics: SemanticMetric[],
  rowCount: number
): LineageGraph {
  const nodes: LineageNode[] = [];
  const edges: LineageEdge[] = [];

  // 1. Source Node
  const sourceId = 'node-source-raw';
  nodes.push({
    id: sourceId,
    name: filename || 'Source Data File',
    category: 'SOURCE',
    description: 'Original immutable raw ingestion payload uploaded into memory.',
    details: {
      status: 'RAW_PRESERVED',
      rowCount,
      owner: 'Client Ingestion Stream',
    },
  });

  // 2. Ingestion Staging Node
  const ingestId = 'node-ingest-staging';
  nodes.push({
    id: ingestId,
    name: 'Raw Staging & Schema Profiler',
    category: 'INGESTION',
    description: 'Header parsing, type inference, cardinality profiling, and null detection.',
    details: {
      status: 'PROFILED',
      rowCount,
      owner: 'AURA Autonomous Ingestion Agent',
    },
  });
  edges.push({
    id: `edge-${sourceId}-${ingestId}`,
    from: sourceId,
    to: ingestId,
    label: 'Stream Parse',
  });

  // 3. Transformation Nodes (Summarized or top 4 steps)
  const txNodes = transformationLog.slice(0, 4);
  let previousTxId = ingestId;

  txNodes.forEach((tx, idx) => {
    const txId = `node-tx-${idx}`;
    nodes.push({
      id: txId,
      name: `${tx.transformation} (${tx.column})`,
      category: 'TRANSFORMATION',
      description: tx.reason,
      details: {
        affectedRows: tx.rowsAffected,
        status: tx.applied ? 'APPLIED' : 'SKIPPED',
        timestamp: tx.timestamp,
        owner: 'AURA Hygiene Engine',
      },
    });
    edges.push({
      id: `edge-${previousTxId}-${txId}`,
      from: previousTxId,
      to: txId,
      label: 'Cleanse',
    });
    previousTxId = txId;
  });

  // 4. Analytical Model (Fact_Transactions)
  const modelId = 'node-model-fact';
  nodes.push({
    id: modelId,
    name: 'Fact_Transactions (Star Schema)',
    category: 'ANALYTICAL_MODEL',
    description: 'Cleaned, normalized relational fact table with foreign keys and conforming dimensions.',
    details: {
      status: 'STAR_SCHEMA_3NF',
      rowCount,
      owner: 'Kimball Dimensional Modeler',
    },
  });
  edges.push({
    id: `edge-${previousTxId}-${modelId}`,
    from: previousTxId,
    to: modelId,
    label: 'Load to Fact',
  });

  // 5. Semantic Metrics Nodes
  semanticMetrics.forEach((metric) => {
    const metricNodeId = `node-metric-${metric.id}`;
    nodes.push({
      id: metricNodeId,
      name: metric.name,
      category: 'SEMANTIC_METRIC',
      description: metric.description,
      details: {
        formula: metric.formula,
        sourceColumn: metric.sourceColumn,
        sourceTable: metric.sourceTable,
        status: metric.validationStatus,
        owner: metric.owner,
      },
    });
    edges.push({
      id: `edge-${modelId}-${metricNodeId}`,
      from: modelId,
      to: metricNodeId,
      label: metric.aggregation.toUpperCase(),
    });

    // Connect to Presentation
    const presId = 'node-presentation-dash';
    edges.push({
      id: `edge-${metricNodeId}-${presId}`,
      from: metricNodeId,
      to: presId,
      label: 'Expose',
    });
  });

  // 6. Presentation Node
  const presId = 'node-presentation-dash';
  nodes.push({
    id: presId,
    name: 'Executive Presentation Tier',
    category: 'PRESENTATION',
    description: 'Interactive Dashboard, C-Suite Briefing, DAX/SQL Export, and Ask AURA Conversational Engine.',
    details: {
      status: 'SYNCHRONIZED',
      owner: 'AURA Presentation Layer',
    },
  });

  return { nodes, edges };
}
