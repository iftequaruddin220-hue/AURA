import React from 'react';
import {
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Target,
  AlertTriangle,
  ArrowUpRight,
  Activity,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { StrategicDashboardData } from '../../lib/dashboardEngine';

interface StrategicViewProps {
  data: StrategicDashboardData;
  revenueLabel: string;
}

export const StrategicView: React.FC<StrategicViewProps> = ({ data, revenueLabel }) => {
  const { completenessPct, completenessStatus, strategicKpis, longTermTrajectory, riskRadar } = data;

  return (
    <div className="space-y-6">
      {/* Data Completeness Header */}
      <div className="bg-white border border-[#e2e1de] p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start space-x-4">
          <div className="w-12 h-12 bg-[#1a1a1a] text-white flex items-center justify-center shrink-0 font-mono-space text-xl font-bold tabular-nums">
            {completenessPct}%
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="meta text-[#248a3d] font-bold">[ Data completeness ]</span>
              <span
                className={`tag text-[10px] ${
                  completenessStatus === 'OPTIMAL'
                    ? 'border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10'
                    : completenessStatus === 'STABLE'
                    ? 'border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]'
                    : 'border-amber-600 text-amber-700 bg-amber-50'
                }`}
              >
                {completenessStatus}
              </span>
            </div>
            <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">
              Data Completeness &amp; Observed Trends
            </h3>
            <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1 max-w-2xl">
              Data completeness measures populated cells only (not business health). Period trends use uploaded dates; no targets or projections are inferred.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-4 shrink-0 border-t md:border-t-0 md:border-l border-[#e2e1de] pt-4 md:pt-0 md:pl-6">
          <div className="text-right">
            <span className="meta text-[#1a1a1a]/50 block">Data completeness</span>
            <span className="font-mono-space text-xs font-bold text-[#1a1a1a] tabular-nums">{completenessPct}% populated cells</span>
          </div>
          <ShieldCheck className="w-6 h-6 text-[#248a3d]" />
        </div>
      </div>

      {/* Strategic Overarching KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {strategicKpis.map((kpi, idx) => (
          <div key={kpi.id} className="bg-white border border-[#e2e1de] p-6 border-t-2 border-t-[#1a1a1a]">
            <div className="flex items-center justify-between">
              <span className="meta text-[#1a1a1a]/60">0{idx + 1} / {kpi.label}</span>
              <span
                className={`meta font-bold flex items-center space-x-0.5 ${
                  kpi.trend === 'up' ? 'text-[#248a3d]' : kpi.trend === 'down' ? 'text-rose-700' : 'text-[#1a1a1a]'
                }`}
              >
                {kpi.trend === 'up' ? <TrendingUp className="w-3 h-3" /> : kpi.trend === 'down' ? <TrendingDown className="w-3 h-3" /> : null}
                {kpi.hasComparison && <span>{kpi.changePct >= 0 ? `+${kpi.changePct}%` : `${kpi.changePct}%`}</span>}
              </span>
            </div>
            <div className="font-mono-space text-3xl sm:text-4xl font-light text-[#1a1a1a] mt-2 mb-1">
              {kpi.value}
            </div>
            <div className="meta text-[#1a1a1a]/50 flex items-center space-x-1">
              <span>{kpi.subtext}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Main Trajectory Chart & Goals Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Trajectory Area Chart (2 cols) */}
        <div className="bg-white border border-[#e2e1de] p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-6 pb-3 border-b border-[#e2e1de]">
            <div>
              <div className="meta text-[#248a3d] font-bold">[ Observed Calendar Periods ]</div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Historical Data by Month
              </h3>
              <p className="text-xs text-[#1a1a1a]/50 font-mono-space mt-0.5">
                Only months represented by valid dates are shown; missing months are not filled in.
              </p>
            </div>
            <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
              Source Data
            </span>
          </div>

          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={longTermTrajectory} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="strategicActual" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1a1a1a" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#1a1a1a" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis dataKey="period" stroke="#1a1a1a" fontSize={10} fontFamily="Space Mono" />
                <YAxis
                  stroke="#1a1a1a"
                  fontSize={10}
                  fontFamily="Space Mono"
                  tickFormatter={(v) => Number(v).toLocaleString()}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#1a1a1a',
                    borderRadius: '0px',
                    fontSize: '11px',
                    fontFamily: 'Space Mono',
                  }}
                  formatter={(val: any) => [Number(val).toLocaleString(), '']}
                />
                <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'Space Mono' }} />
                {longTermTrajectory.length > 0 && <Area type="monotone" dataKey="actual" name="Observed" stroke="#1a1a1a" fill="url(#strategicActual)" strokeWidth={2} />}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Strategic Goals & Target Alignment (1 col) */}
        <div className="bg-white border border-[#e2e1de] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#e2e1de]">
              <div>
                <div className="meta text-[#248a3d] font-bold">[ Targets ]</div>
                <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                  Configured Goals
                </h3>
              </div>
              <Target className="w-5 h-5 text-[#1a1a1a]" />
            </div>

            <div className="space-y-4">
              <p className="text-xs font-mono-space text-[#1a1a1a]/60">No business targets are configured for this dataset.</p>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-[#e2e1de] flex items-center justify-between text-xs font-mono-space text-[#1a1a1a]/70">
            <span className="flex items-center space-x-1">Targets must come from a connected planning system.</span>
            <span className="meta text-[#1a1a1a] font-bold">No forecast</span>
          </div>
        </div>
      </div>

      {/* Strategic Risk Radar Panel */}
      <div className="bg-white border border-[#e2e1de] p-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de] mb-6">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-5 h-5 text-[#1a1a1a]" />
            <div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                Executive Risk Radar &amp; Vulnerability Matrix
              </h3>
              <p className="meta text-[#1a1a1a]/50">
                Surfaces structural risks, concentration exposures, and operational dependencies
              </p>
            </div>
          </div>
          <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
            Risk Governance
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {riskRadar.map((risk) => (
            <div key={risk.name} className="p-4 border border-[#e2e1de] bg-[#fcfbf9]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-mono-space font-bold text-[#1a1a1a]">{risk.name}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 font-bold ${
                    risk.level === 'LOW'
                      ? 'text-[#248a3d] bg-[#248a3d]/10'
                      : risk.level === 'MEDIUM'
                      ? 'text-amber-700 bg-amber-100'
                      : 'text-rose-700 bg-rose-100'
                  }`}
                >
                  {risk.level}
                </span>
              </div>
              <div className="text-xs font-mono-space text-[#1a1a1a]/70 mb-3 leading-relaxed">
                {risk.description}
              </div>
              <div className="flex items-center justify-between text-[10px] font-mono-space text-[#1a1a1a]/50 pt-2 border-t border-[#e2e1de]">
                <span>Exposure Score</span>
                <span className="font-bold text-[#1a1a1a]">{risk.score}/100</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
