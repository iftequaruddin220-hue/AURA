import React, { useState } from 'react';
import {
  Copy,
  Check,
  Sparkles,
  Terminal,
  Database,
  AlertTriangle,
} from 'lucide-react';
import { DatasetState } from '../types';
import { postJson } from '../lib/apiClient';
import { useAuth } from '../contexts/AuthContext';

interface DaxSqlStudioTabProps {
  dataset: DatasetState;
}

type SqlDialect = 'postgresql' | 'snowflake' | 'bigquery' | 'tsql' | 'mysql';

const DIALECT_LABELS: Record<SqlDialect, string> = {
  postgresql: 'PostgreSQL',
  snowflake: 'Snowflake',
  bigquery: 'BigQuery',
  tsql: 'T-SQL (SQL Server)',
  mysql: 'MySQL',
};

function sanitizeSqlIdentifier(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_');
  return cleaned || 'col_value';
}

function monthBucketExpression(dialect: SqlDialect, col: string): string {
  switch (dialect) {
    case 'bigquery':
      return `DATE_TRUNC(CAST(${col} AS DATE), MONTH)`;
    case 'tsql':
      return `DATETRUNC(month, CAST(${col} AS DATE))`;
    case 'mysql':
      return `DATE_FORMAT(CAST(${col} AS DATE), '%Y-%m-01')`;
    case 'snowflake':
    case 'postgresql':
    default:
      return `DATE_TRUNC('month', CAST(${col} AS DATE))`;
  }
}

export const DaxSqlStudioTab: React.FC<DaxSqlStudioTabProps> = ({ dataset }) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const [sqlDialect, setSqlDialect] = useState<SqlDialect>('postgresql');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [customResult, setCustomResult] = useState<{
    dax: string;
    sql: string;
    explanation: string;
    sqlDialect?: string;
    validationWarnings?: string[];
  } | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const { columnProfiles, model } = dataset;
  const colNames = columnProfiles.map((p) => p.name);
  const factTableName = model?.factTable?.name || 'Fact_Dataset';
  const sqlTableName = sanitizeSqlIdentifier(factTableName.toLowerCase());

  const numericCols = columnProfiles.filter((p) => p.inferredType === 'number').map((p) => p.name);
  const dateCols = columnProfiles
    .filter((p) => p.inferredType === 'date' || p.semanticCategory === 'DATE')
    .map((p) => p.name);
  const dimensionCols = columnProfiles
    .filter((p) => p.inferredType === 'string' && !p.isPrimaryKeyCandidate)
    .map((p) => p.name);

  const primaryMeasureCol =
    numericCols.find((c) => /revenue|sales|amount|price|arr|gmv/i.test(c)) ||
    numericCols[0] ||
    null;

  const secondaryMeasureCol =
    numericCols.find((c) => c !== primaryMeasureCol && /profit|margin|net|cost/i.test(c)) ||
    numericCols.find((c) => c !== primaryMeasureCol) ||
    null;

  const dateCol = dateCols[0] || null;
  const categoryCol =
    dimensionCols.find((c) => /category|segment|airline|region|product|plan|industry/i.test(c)) ||
    dimensionCols[0] ||
    null;

  const hasDateDimension = Boolean(
    model?.dimensionTables?.some((d) => d.name.toLowerCase().includes('date'))
  );

  // Model-aware DAX draft templates (only reference columns that exist in the active dataset)
  const daxMeasures: { id: string; name: string; dax: string; explanation: string; note?: string }[] = [];

  if (primaryMeasureCol) {
    daxMeasures.push({
      id: 'dax-primary-sum',
      name: `Total ${primaryMeasureCol}`,
      dax: `Total ${primaryMeasureCol} =\nSUM( '${factTableName}'[${primaryMeasureCol}] )`,
      explanation: `Base additive measure summing [${primaryMeasureCol}] from '${factTableName}'.`,
    });
  }

  if (primaryMeasureCol && secondaryMeasureCol) {
    daxMeasures.push({
      id: 'dax-ratio',
      name: `${secondaryMeasureCol} to ${primaryMeasureCol} Ratio`,
      dax: `${secondaryMeasureCol} Ratio =\nVAR Numerator = SUM( '${factTableName}'[${secondaryMeasureCol}] )\nVAR Denominator = SUM( '${factTableName}'[${primaryMeasureCol}] )\nRETURN\n    DIVIDE( Numerator, Denominator, 0 )`,
      explanation: `Division-safe ratio between [${secondaryMeasureCol}] and [${primaryMeasureCol}] using DIVIDE().`,
    });
  }

  if (primaryMeasureCol && dateCol) {
    daxMeasures.push({
      id: 'dax-yoy-growth',
      name: `YoY ${primaryMeasureCol} Growth %`,
      dax: `YoY ${primaryMeasureCol} Growth % =\nVAR CurrentVal = [Total ${primaryMeasureCol}]\nVAR PriorYearVal =\n    CALCULATE(\n        [Total ${primaryMeasureCol}],\n        SAMEPERIODLASTYEAR( '${factTableName}'[${dateCol}] )\n    )\nRETURN\n    DIVIDE( CurrentVal - PriorYearVal, PriorYearVal, BLANK() )`,
      explanation: `Time-intelligence YoY variance using [${dateCol}].`,
      note: hasDateDimension
        ? undefined
        : 'Requires a continuous Calendar/Date table relationship in Power BI for SAMEPERIODLASTYEAR() to evaluate reliably.',
    });
  }

  daxMeasures.push({
    id: 'dax-row-count',
    name: 'Total Record Count',
    dax: `Total Records =\nCOUNTROWS( '${factTableName}' )`,
    explanation: `Counts rows in '${factTableName}' under the active filter context.`,
  });

  // Dialect-aware SQL draft templates
  const sqlQueries: { id: string; name: string; sql: string; explanation: string }[] = [];

  if (dateCol && primaryMeasureCol) {
    const bucketExpr = monthBucketExpression(sqlDialect, dateCol);
    const secondarySelect = secondaryMeasureCol
      ? `,\n        SUM(${secondaryMeasureCol}) AS total_${sanitizeSqlIdentifier(secondaryMeasureCol.toLowerCase())}`
      : '';
    sqlQueries.push({
      id: 'sql-monthly-performance',
      name: `Monthly ${primaryMeasureCol} & MoM Growth (${DIALECT_LABELS[sqlDialect]})`,
      sql: `-- Draft ${DIALECT_LABELS[sqlDialect]} query — validate table & column types before running
WITH monthly_metrics AS (
    SELECT
        ${bucketExpr} AS report_month,
        COUNT(*) AS total_records,
        SUM(${primaryMeasureCol}) AS total_measure${secondarySelect}
    FROM ${sqlTableName}
    GROUP BY ${bucketExpr}
),
metrics_with_lag AS (
    SELECT
        report_month,
        total_records,
        total_measure,
        LAG(total_measure, 1) OVER (ORDER BY report_month) AS prior_month_measure
    FROM monthly_metrics
)
SELECT
    report_month,
    total_records,
    total_measure,
    ROUND((total_measure - prior_month_measure) / NULLIF(prior_month_measure, 0) * 100, 2) AS mom_growth_pct
FROM metrics_with_lag
ORDER BY report_month DESC;`,
      explanation: `Uses ${DIALECT_LABELS[sqlDialect]}-compatible monthly bucketing with LAG() and NULLIF() division-by-zero protection.`,
    });
  }

  if (categoryCol && primaryMeasureCol) {
    sqlQueries.push({
      id: 'sql-pareto-ranking',
      name: `Top ${categoryCol} Contribution & Cumulative Share (${DIALECT_LABELS[sqlDialect]})`,
      sql: `-- Draft ${DIALECT_LABELS[sqlDialect]} query — validate table & column types before running
WITH category_totals AS (
    SELECT
        COALESCE(${categoryCol}, 'Unassigned') AS segment_name,
        COUNT(*) AS record_count,
        SUM(${primaryMeasureCol}) AS segment_total
    FROM ${sqlTableName}
    GROUP BY COALESCE(${categoryCol}, 'Unassigned')
),
ranked_segments AS (
    SELECT
        segment_name,
        record_count,
        segment_total,
        DENSE_RANK() OVER (ORDER BY segment_total DESC) AS rank_order,
        SUM(segment_total) OVER () AS grand_total,
        SUM(segment_total) OVER (
            ORDER BY segment_total DESC
            ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
        ) AS cumulative_total
    FROM category_totals
)
SELECT
    rank_order,
    segment_name,
    record_count,
    segment_total,
    ROUND(cumulative_total / NULLIF(grand_total, 0) * 100, 2) AS cumulative_share_pct
FROM ranked_segments
ORDER BY rank_order ASC;`,
      explanation: `Ranks [${categoryCol}] by [${primaryMeasureCol}] with running cumulative contribution.`,
    });
  }

  if (sqlQueries.length === 0) {
    sqlQueries.push({
      id: 'sql-basic-profile',
      name: `Table Summary (${DIALECT_LABELS[sqlDialect]})`,
      sql: `-- Draft ${DIALECT_LABELS[sqlDialect]} query
SELECT
    COUNT(*) AS total_records
FROM ${sqlTableName};`,
      explanation: 'No numeric measure + date/category column pair was detected; showing a baseline row-count query.',
    });
  }

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCustomGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;

    if (!isAuthenticated) {
      setGenerationError('Sign in to an authenticated workspace to generate custom AI DAX/SQL drafts. Model-aware templates below remain available locally.');
      return;
    }

    setIsGenerating(true);
    setGenerationError(null);
    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error('Authentication session expired. Please sign in again.');
      }
      const data = await postJson<{
        dax: string;
        sql: string;
        explanation: string;
        sqlDialect?: string;
        validationWarnings?: string[];
      }>(
        '/api/dax-sql',
        {
          workspaceId: activeWorkspaceId || undefined,
          metricName: customPrompt,
          description: customPrompt,
          tableName: factTableName,
          sqlDialect,
          columns: colNames,
        },
        { token }
      );
      setCustomResult(data);
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : 'Code generation is unavailable.');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Studio Header */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Model-Aware Logic Generation ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              DAX &amp; SQL Draft Studio
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Generates schema-bound drafts for <strong className="text-[#1a1a1a]">{factTableName}</strong> ({colNames.length} columns). All outputs are unexecuted drafts — validate syntax and relationships in your target BI engine before production deployment.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[11px] font-mono-space font-bold text-[#1a1a1a]/70">
              Target SQL Dialect:
            </label>
            <select
              value={sqlDialect}
              onChange={(e) => setSqlDialect(e.target.value as SqlDialect)}
              className="border border-[#1a1a1a] bg-[#f8f7f4] px-3 py-1.5 text-xs font-mono-space font-bold text-[#1a1a1a]"
            >
              {(Object.keys(DIALECT_LABELS) as SqlDialect[]).map((key) => (
                <option key={key} value={key}>
                  {DIALECT_LABELS[key]}
                </option>
              ))}
            </select>
            <span className="tag border-amber-500 text-amber-900 bg-amber-50">
              Draft — Validate Before Use
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Custom Generation Bar */}
      <div className="bg-white border border-[#1a1a1a] p-6">
        <div className="meta text-[#1a1a1a] font-bold mb-2 flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-[#1a1a1a]" />
          <span>Custom DAX &amp; {DIALECT_LABELS[sqlDialect]} Draft Generator</span>
        </div>
        <p className="text-xs text-[#1a1a1a]/60 mb-4 font-mono-space">
          Describe a KPI or analytical slice using your active dataset columns ({colNames.slice(0, 6).join(', ')}
          {colNames.length > 6 ? `, +${colNames.length - 6} more` : ''}):
        </p>

        <form onSubmit={handleCustomGenerate} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="e.g. Rolling 3-month average or Top 5 segments by total value"
            value={customPrompt}
            onChange={(e) => setCustomPrompt(e.target.value)}
            className="flex-1 bg-[#f8f7f4] border border-[#1a1a1a] px-4 py-2.5 text-xs text-[#1a1a1a] font-mono-space placeholder-[#1a1a1a]/40 focus:outline-none focus:bg-white"
          />
          <button
            type="submit"
            disabled={isGenerating || !customPrompt.trim()}
            className="btn-black shrink-0 !py-2.5"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isGenerating ? 'Synthesizing Draft...' : 'Generate Draft'}</span>
          </button>
        </form>

        {generationError && (
          <div role="alert" className="mt-4 border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 font-mono-space">
            {generationError}
          </div>
        )}

        {/* Custom Generated Result */}
        {customResult && (
          <div className="mt-6 pt-6 border-t border-[#e2e1de] space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="tag border-amber-500 bg-amber-50 text-amber-900 text-[10px]">
                AI DRAFT &bull; {DIALECT_LABELS[(customResult.sqlDialect as SqlDialect) || sqlDialect]} &bull; NOT EXECUTED
              </span>
            </div>

            {customResult.validationWarnings && customResult.validationWarnings.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-300 text-xs font-mono-space text-amber-950 space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                  <span>Automated Schema &amp; Dialect Warnings</span>
                </div>
                {customResult.validationWarnings.map((warning, idx) => (
                  <div key={idx}>&bull; {warning}</div>
                ))}
              </div>
            )}

            <div className="text-xs text-[#1a1a1a]/80 font-mono-space font-medium leading-relaxed">
              {customResult.explanation}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* DAX */}
              <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de] mb-2.5">
                  <span className="meta text-[#1a1a1a] font-bold">DAX Draft</span>
                  <button
                    onClick={() => handleCopy(customResult.dax, 'custom-dax')}
                    className="meta text-[#1a1a1a] hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    {copiedId === 'custom-dax' ? (
                      <Check className="w-3.5 h-3.5 text-[#248a3d]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'custom-dax' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {customResult.dax}
                </pre>
              </div>

              {/* SQL */}
              <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de] mb-2.5">
                  <span className="meta text-[#1a1a1a] font-bold">
                    {DIALECT_LABELS[(customResult.sqlDialect as SqlDialect) || sqlDialect]} Draft
                  </span>
                  <button
                    onClick={() => handleCopy(customResult.sql, 'custom-sql')}
                    className="meta text-[#1a1a1a] hover:underline flex items-center space-x-1 cursor-pointer"
                  >
                    {copiedId === 'custom-sql' ? (
                      <Check className="w-3.5 h-3.5 text-[#248a3d]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === 'custom-sql' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                  {customResult.sql}
                </pre>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Model-Aware DAX Measures Draft Suite */}
      <div className="space-y-4">
        <div className="meta text-[#1a1a1a] font-bold flex items-center space-x-2">
          <Terminal className="w-4 h-4 text-[#1a1a1a]" />
          <span>Model-Aware DAX Draft Templates (&apos;{factTableName}&apos;)</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {daxMeasures.map((measure) => (
            <div
              key={measure.id}
              className="bg-white border border-[#e2e1de] p-5 flex flex-col justify-between space-y-3 hover:border-[#1a1a1a] transition-all"
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="font-mono-space text-xs font-bold text-[#1a1a1a]">{measure.name}</span>
                  <button
                    onClick={() => handleCopy(measure.dax, measure.id)}
                    className="tag border-[#1a1a1a]/40 bg-[#f8f7f4] text-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white transition-colors cursor-pointer"
                  >
                    {copiedId === measure.id ? (
                      <Check className="w-3 h-3 text-[#248a3d]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === measure.id ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="text-xs text-[#1a1a1a]/60 mb-2 leading-relaxed">{measure.explanation}</p>
                {measure.note && (
                  <p className="text-[11px] font-mono-space text-amber-800 bg-amber-50 border border-amber-200 p-2 mb-2">
                    Note: {measure.note}
                  </p>
                )}
              </div>

              <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de] font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre">
                {measure.dax}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Dialect-Aware SQL Drafts Suite */}
      <div className="space-y-4">
        <div className="meta text-[#1a1a1a] font-bold flex items-center space-x-2">
          <Database className="w-4 h-4 text-[#1a1a1a]" />
          <span>{DIALECT_LABELS[sqlDialect]} Draft Scripts (Table: {sqlTableName})</span>
        </div>

        <div className="space-y-4">
          {sqlQueries.map((query) => (
            <div
              key={query.id}
              className="bg-white border border-[#e2e1de] p-6 space-y-4 hover:border-[#1a1a1a] transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-mono-space text-xs font-bold text-[#1a1a1a]">{query.name}</h4>
                  <p className="text-xs text-[#1a1a1a]/60 mt-0.5">{query.explanation}</p>
                </div>
                <button
                  onClick={() => handleCopy(query.sql, query.id)}
                  className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4] hover:bg-[#1a1a1a] hover:text-white transition-colors self-start sm:self-auto cursor-pointer"
                >
                  {copiedId === query.id ? (
                    <Check className="w-3.5 h-3.5 text-[#248a3d]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedId === query.id ? 'Copied' : 'Copy SQL'}</span>
                </button>
              </div>

              <div className="bg-[#f8f7f4] p-4 border border-[#e2e1de] font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre leading-relaxed">
                {query.sql}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
