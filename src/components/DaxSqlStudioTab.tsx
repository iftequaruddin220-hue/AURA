import React, { useState } from 'react';
import {
  Copy,
  Check,
  Sparkles,
  Terminal,
  Database,
} from 'lucide-react';
import { DatasetState } from '../types';
import { postJson } from '../lib/apiClient';

interface DaxSqlStudioTabProps {
  dataset: DatasetState;
}

export const DaxSqlStudioTab: React.FC<DaxSqlStudioTabProps> = ({ dataset }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [customResult, setCustomResult] = useState<{ dax: string; sql: string; explanation: string } | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);

  const { columnProfiles } = dataset;
  const colNames = columnProfiles.map((p) => p.name);

  const revenueCol = colNames.find(
    (c) =>
      c.toLowerCase() === 'sales' ||
      c.toLowerCase() === 'revenue' ||
      c.toLowerCase() === 'annual_recurring_revenue' ||
      c.toLowerCase().includes('revenue') ||
      c.toLowerCase().includes('sales')
  ) || colNames[0] || 'Amount';

  const profitCol = colNames.find(
    (c) => c.toLowerCase() === 'profit' || c.toLowerCase().includes('margin') || c.toLowerCase().includes('net')
  ) || 'Profit';

  const dateCol = colNames.find(
    (c) => c.toLowerCase().includes('date') || c.toLowerCase().includes('day')
  ) || 'Order_Date';

  const categoryCol = colNames.find(
    (c) =>
      c.toLowerCase() === 'product_category' ||
      c.toLowerCase() === 'category' ||
      c.toLowerCase() === 'plan_type' ||
      c.toLowerCase() === 'carrier_name' ||
      c.toLowerCase() === 'industry' ||
      c.toLowerCase().includes('category')
  ) || colNames[1] || 'Category';

  // Pre-built Suite of Production DAX Measures
  const daxMeasures = [
    {
      id: 'dax-revenue',
      name: 'Total Revenue',
      dax: `Total Revenue = 
SUM( 'Fact_Transactions'[${revenueCol}] )`,
      explanation: 'Base additive measure aggregating gross transaction volume with standard filter context propagation.',
    },
    {
      id: 'dax-profit-margin',
      name: 'Profit Margin %',
      dax: `Profit Margin % = 
VAR TotalRev = SUM( 'Fact_Transactions'[${revenueCol}] )
VAR TotalProfit = SUM( 'Fact_Transactions'[${profitCol}] )
RETURN
    DIVIDE( TotalProfit, TotalRev, 0 )`,
      explanation: 'Safely evaluates margin ratio utilizing DIVIDE to suppress division-by-zero errors in zero-revenue slices.',
    },
    {
      id: 'dax-yoy-growth',
      name: 'YoY Revenue Growth %',
      dax: `YoY Revenue Growth % = 
VAR CurrentRevenue = [Total Revenue]
VAR PriorYearRevenue = 
    CALCULATE(
        [Total Revenue],
        SAMEPERIODLASTYEAR( 'Dim_Date'[DateKey] )
    )
RETURN
    DIVIDE(
        CurrentRevenue - PriorYearRevenue,
        PriorYearRevenue,
        BLANK()
    )`,
      explanation: 'Calculates period-over-period variance using SAMEPERIODLASTYEAR and DAX time intelligence over Dim_Date.',
    },
    {
      id: 'dax-rolling-3m',
      name: 'Rolling 3-Month Average Revenue',
      dax: `Rolling 3M Revenue = 
CALCULATE(
    [Total Revenue],
    DATESINPERIOD(
        'Dim_Date'[DateKey],
        LASTDATE( 'Dim_Date'[DateKey] ),
        -3,
        MONTH
    )
) / 3`,
      explanation: 'DATESINPERIOD slides a 3-calendar-month evaluation window backwards from current filter context.',
    },
  ];

  // Pre-built Production SQL Queries
  const sqlQueries = [
    {
      id: 'sql-monthly-performance',
      name: 'Monthly Aggregate Trajectory & MoM Growth',
      sql: `-- Monthly Performance with MoM Window Calculations
WITH monthly_metrics AS (
    SELECT
        DATE_TRUNC('month', CAST(${dateCol} AS DATE)) AS report_month,
        COUNT(*) AS total_orders,
        SUM(${revenueCol}) AS gross_revenue,
        SUM(${profitCol}) AS net_profit
    FROM fact_transactions
    GROUP BY 1
),
metrics_with_lag AS (
    SELECT
        report_month,
        total_orders,
        gross_revenue,
        net_profit,
        LAG(gross_revenue, 1) OVER (ORDER BY report_month) AS prior_month_revenue
    FROM monthly_metrics
)
SELECT
    report_month,
    total_orders,
    gross_revenue,
    net_profit,
    ROUND(net_profit / NULLIF(gross_revenue, 0) * 100, 2) AS profit_margin_pct,
    ROUND((gross_revenue - prior_month_revenue) / NULLIF(prior_month_revenue, 0) * 100, 2) AS mom_growth_pct
FROM metrics_with_lag
ORDER BY report_month DESC;`,
      explanation: 'Clean CTE design utilizing LAG() window functions and NULLIF for division-by-zero protection.',
    },
    {
      id: 'sql-pareto-ranking',
      name: 'Pareto 80/20 & Dense Rank by Revenue',
      sql: `-- Dense Ranking & Cumulative Contribution
WITH category_totals AS (
    SELECT
        COALESCE(${categoryCol}, 'Unassigned') AS category,
        SUM(${revenueCol}) AS category_revenue,
        SUM(${profitCol}) AS category_profit
    FROM fact_transactions
    GROUP BY 1
),
ranked_categories AS (
    SELECT
        category,
        category_revenue,
        category_profit,
        DENSE_RANK() OVER (ORDER BY category_revenue DESC) AS rank_order,
        SUM(category_revenue) OVER () AS total_company_revenue,
        SUM(category_revenue) OVER (ORDER BY category_revenue DESC ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_cumulative_revenue
    FROM category_totals
)
SELECT
    rank_order,
    category,
    category_revenue,
    category_profit,
    ROUND(running_cumulative_revenue / NULLIF(total_company_revenue, 0) * 100, 2) AS cumulative_pct_of_total
FROM ranked_categories
ORDER BY rank_order ASC;`,
      explanation: 'Evaluates category concentration using unbounded preceding window frames for cumulative share analysis.',
    },
  ];

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCustomGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customPrompt.trim()) return;

    setIsGenerating(true);
    setGenerationError(null);
    try {
      const data = await postJson<{ dax: string; sql: string; explanation: string }>('/api/dax-sql', {
          metricName: customPrompt,
          description: customPrompt,
          tableName: 'Fact_Transactions',
          columns: colNames,
      });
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
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Logic Generation ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Enterprise DAX &amp; SQL Code Studio
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Draft DAX and SQL suggestions based on the selected dataset columns. Validate generated code against your warehouse and model before use.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              Power BI DAX Ready
            </span>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              ANSI SQL / CTEs
            </span>
          </div>
        </div>
      </div>

      {/* Interactive Custom Generation Bar */}
      <div className="bg-white border border-[#1a1a1a] p-6">
        <div className="meta text-[#1a1a1a] font-bold mb-2 flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-[#1a1a1a]" />
          <span>Autonomous Custom DAX / SQL Generator</span>
        </div>
        <p className="text-xs text-[#1a1a1a]/60 mb-4 font-mono-space">
          Describe any KPI or metric slice (e.g. &quot;Customer Lifetime Value&quot;, &quot;Rolling 12-Month Churn Rate&quot;, or &quot;Regional Top 5 by Margin&quot;):
        </p>

        <form onSubmit={handleCustomGenerate} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            placeholder="e.g. Calculate YoY Gross Margin variance by region or Rolling 90-day moving average"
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
            <span>{isGenerating ? 'Synthesizing...' : 'Generate Logic'}</span>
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
            <div className="text-xs text-[#1a1a1a]/80 font-mono-space font-medium leading-relaxed">
              {customResult.explanation}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* DAX */}
              <div className="bg-[#f8f7f4] border border-[#1a1a1a] p-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#e2e1de] mb-2.5">
                  <span className="meta text-[#1a1a1a] font-bold">DAX Measure</span>
                  <button
                    onClick={() => handleCopy(customResult.dax, 'custom-dax')}
                    className="meta text-[#1a1a1a] hover:underline flex items-center space-x-1"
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
                  <span className="meta text-[#1a1a1a] font-bold">SQL Query</span>
                  <button
                    onClick={() => handleCopy(customResult.sql, 'custom-sql')}
                    className="meta text-[#1a1a1a] hover:underline flex items-center space-x-1"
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

      {/* Pre-Computed DAX Measures Suite */}
      <div className="space-y-4">
        <div className="meta text-[#1a1a1a] font-bold flex items-center space-x-2">
          <Terminal className="w-4 h-4 text-[#1a1a1a]" />
          <span>Core DAX Measures Suite (Power BI / Analysis Services)</span>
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
                    className="tag border-[#1a1a1a]/40 bg-[#f8f7f4] text-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white transition-colors"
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
              </div>

              <div className="bg-[#f8f7f4] p-3 border border-[#e2e1de] font-mono-space text-xs text-[#1a1a1a] overflow-x-auto whitespace-pre">
                {measure.dax}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Production SQL Queries Suite */}
      <div className="space-y-4">
        <div className="meta text-[#1a1a1a] font-bold flex items-center space-x-2">
          <Database className="w-4 h-4 text-[#1a1a1a]" />
          <span>Production SQL Scripts (Snowflake, Postgres, BigQuery, Databricks)</span>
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
                  className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4] hover:bg-[#1a1a1a] hover:text-white transition-colors self-start sm:self-auto"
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
