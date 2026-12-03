import React from 'react';
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  Line,
  ComposedChart,
  Legend,
} from 'recharts';
import {
  Binary,
  Layers,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  Grid,
} from 'lucide-react';
import { AnalyticalDashboardData } from '../../lib/dashboardEngine';

interface AnalyticalViewProps {
  data: AnalyticalDashboardData;
}

export const AnalyticalView: React.FC<AnalyticalViewProps> = ({ data }) => {
  const {
    correlationMetrics,
    scatterPoints,
    paretoAnalysis,
    heatMap,
    statisticalSummary,
  } = data;

  return (
    <div className="space-y-6">
      {/* Analytical Header */}
      <div className="bg-white border border-[#e2e1de] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start space-x-4">
          <div className="w-12 h-12 bg-[#1a1a1a] text-white flex items-center justify-center shrink-0">
            <Binary className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="meta text-[#248a3d] font-bold">[ Advanced Analytics &amp; Statistical Modeling ]</span>
              <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4] text-[10px]">
                Deep-Dive Mode
              </span>
            </div>
            <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">
              Multi-Dimensional Distribution, Pareto Concentration &amp; Correlation Matrix
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1 max-w-2xl">
              Engineered for data analysts to conduct statistical regressions, identify margin dilution clusters, and examine cross-dimensional heat distributions.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-3 shrink-0 border-t md:border-t-0 md:border-l border-[#e2e1de] pt-4 md:pt-0 md:pl-6">
          <div className="text-right">
            <span className="meta text-[#1a1a1a]/50 block">R² Goodness of Fit</span>
            <span className="font-mono-space text-xs font-bold text-[#248a3d]">
              {correlationMetrics.rSquared.toFixed(2)} ({correlationMetrics.strength})
            </span>
          </div>
        </div>
      </div>

      {/* Statistical Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-[#e2e1de] p-4">
          <span className="meta text-[#1a1a1a]/50 block">SAMPLE MEAN (μ)</span>
          <div className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1">
            ${statisticalSummary.mean.toLocaleString()}
          </div>
          <span className="meta text-[#1a1a1a]/40 text-[10px]">Arithmetic Mean</span>
        </div>

        <div className="bg-white border border-[#e2e1de] p-4">
          <span className="meta text-[#1a1a1a]/50 block">SAMPLE MEDIAN</span>
          <div className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1">
            ${statisticalSummary.median.toLocaleString()}
          </div>
          <span className="meta text-[#1a1a1a]/40 text-[10px]">50th Percentile</span>
        </div>

        <div className="bg-white border border-[#e2e1de] p-4">
          <span className="meta text-[#1a1a1a]/50 block">STD DEVIATION (σ)</span>
          <div className="font-mono-space text-2xl font-light text-[#1a1a1a] mt-1">
            ±${statisticalSummary.stdDev.toLocaleString()}
          </div>
          <span className="meta text-[#1a1a1a]/40 text-[10px]">Variance Spread</span>
        </div>

        <div className="bg-white border border-[#e2e1de] p-4">
          <span className="meta text-[#1a1a1a]/50 block">SKEWNESS COEFFICIENT</span>
          <div className="font-mono-space text-base font-bold text-[#1a1a1a] mt-2">
            {statisticalSummary.skewness}
          </div>
          <span className="meta text-[#1a1a1a]/40 text-[10px]">Distribution Symmetry</span>
        </div>

        <div className="bg-white border border-[#e2e1de] p-4 col-span-2 sm:col-span-1">
          <span className="meta text-[#1a1a1a]/50 block">IQR OUTLIERS DETECTED</span>
          <div className="font-mono-space text-2xl font-bold text-[#d97706] mt-1">
            {statisticalSummary.iqrOutlierCount}
          </div>
          <span className="meta text-[#1a1a1a]/40 text-[10px]">1.5x IQR Boundary</span>
        </div>
      </div>

      {/* Row 1: Correlation Scatter Plot + Pareto 80/20 Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Scatter Plot */}
        <div className="bg-white border border-[#e2e1de] p-6">
          <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="meta text-[#248a3d] font-bold">[ Regression &amp; Correlation ]</div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Bivariate Correlation Scatter
              </h3>
              <p className="text-xs text-[#1a1a1a]/50 font-mono-space mt-0.5">
                {correlationMetrics.xVar} vs {correlationMetrics.yVar} &bull; Slope: {correlationMetrics.slope}
              </p>
            </div>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              {scatterPoints.length} Data Points
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 10, left: 0, bottom: 10 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name={correlationMetrics.xVar}
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name={correlationMetrics.yVar}
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '2 2' }}
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#1a1a1a',
                    borderRadius: '0px',
                    fontSize: '11px',
                    fontFamily: 'Space Mono',
                  }}
                  formatter={(val: any) => [`$${Number(val).toLocaleString()}`, '']}
                />
                <Scatter name="Transactions" data={scatterPoints} fill="#1a1a1a" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Pareto 80/20 Curve */}
        <div className="bg-white border border-[#e2e1de] p-6">
          <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="meta text-[#248a3d] font-bold">[ Pareto Law Evaluation ]</div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Pareto 80/20 Distribution Curve
              </h3>
              <p className="text-xs text-[#1a1a1a]/50 font-mono-space mt-0.5">
                Evaluates revenue concentration across top categorical dimensions
              </p>
            </div>
            <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10">
              80/20 Rule
            </span>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={paretoAnalysis} margin={{ top: 10, right: 20, left: 0, bottom: 25 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis
                  dataKey="name"
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  angle={-20}
                  textAnchor="end"
                />
                <YAxis
                  yAxisId="left"
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => `$${(v / 1000).toFixed(0)}k`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#248a3d"
                  fontSize={10}
                  fontFamily="Space Mono"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#1a1a1a',
                    borderRadius: '0px',
                    fontSize: '11px',
                    fontFamily: 'Space Mono',
                  }}
                  formatter={(val: any, name: any) => [
                    name === 'Cumulative Share %' ? `${val}%` : `$${Number(val).toLocaleString()}`,
                    name,
                  ]}
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'Space Mono' }} />
                <Bar yAxisId="left" dataKey="value" name="Segment Volume" fill="#1a1a1a" />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="cumulativePct"
                  name="Cumulative Share %"
                  stroke="#248a3d"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Dimensional Cross-Tab Heatmap */}
      <div className="bg-white border border-[#e2e1de] p-6">
        <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
          <div className="flex items-center space-x-2">
            <Grid className="w-5 h-5 text-[#1a1a1a]" />
            <div>
              <div className="meta text-[#248a3d] font-bold">[ Cross-Dimensional Matrix ]</div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Segment vs. Geographic Heatmap Matrix
              </h3>
              <p className="text-xs text-[#1a1a1a]/50 font-mono-space mt-0.5">
                Intensity reflects relative throughput density across {heatMap.rowDim} vs {heatMap.colDim}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 text-[10px] font-mono-space">
            <span className="text-[#1a1a1a]/50">Low Density</span>
            <span className="w-3 h-3 bg-[#e2e1de] inline-block" />
            <span className="w-3 h-3 bg-[#8fb397] inline-block" />
            <span className="w-3 h-3 bg-[#248a3d] inline-block" />
            <span className="text-[#1a1a1a]">High Density</span>
          </div>
        </div>

        {/* Heatmap Grid */}
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono-space text-xs border border-[#e2e1de]">
            <thead>
              <tr className="bg-[#f8f7f4] border-b border-[#e2e1de]">
                <th className="p-3 border-r border-[#e2e1de] text-[#1a1a1a]/60 uppercase">
                  {heatMap.rowDim} \ {heatMap.colDim}
                </th>
                {heatMap.cols.map((col) => (
                  <th key={col} className="p-3 text-center border-r border-[#e2e1de] font-bold text-[#1a1a1a]">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {heatMap.rows.map((row) => (
                <tr key={row} className="border-b border-[#e2e1de]">
                  <td className="p-3 border-r border-[#e2e1de] font-bold bg-[#fcfbf9] text-[#1a1a1a]">
                    {row}
                  </td>
                  {heatMap.cols.map((col) => {
                    const cell = heatMap.matrix.find((m) => m.row === row && m.col === col);
                    const intensity = cell?.intensity || 0;
                    const val = cell?.value || 0;

                    // Compute background color based on intensity
                    const bgStyle =
                      intensity > 0.7
                        ? '#248a3d'
                        : intensity > 0.4
                        ? '#5da770'
                        : intensity > 0.15
                        ? '#a4c9ad'
                        : '#f4f3ef';
                    const textStyle = intensity > 0.4 ? '#ffffff' : '#1a1a1a';

                    return (
                      <td
                        key={col}
                        className="p-3 text-center border-r border-[#e2e1de] transition-colors"
                        style={{ backgroundColor: bgStyle, color: textStyle }}
                      >
                        <div className="font-bold">${val.toLocaleString()}</div>
                        <div className="text-[9px] opacity-80">{Math.round(intensity * 100)}% density</div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
