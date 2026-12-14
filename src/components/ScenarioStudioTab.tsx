import React, { useState } from 'react';
import {
  Sliders,
  TrendingUp,
  TrendingDown,
  RotateCcw,
  CheckCircle2,
  HelpCircle,
  Download,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { DatasetState } from '../types';
import {
  simulateWhatIfScenario,
  ScenarioParams,
  ScenarioResult,
} from '../lib/scenarioSimulator';
import { formatSmartNumber } from '../lib/dashboardVisualEngine';

interface ScenarioStudioTabProps {
  dataset: DatasetState;
}

export const ScenarioStudioTab: React.FC<ScenarioStudioTabProps> = ({ dataset }) => {
  const { cleanedRows = [], columnProfiles = [] } = dataset;

  const numCols = columnProfiles.filter((p) => p.inferredType === 'number');
  const guessedRevenue = numCols.find((c) => /sales|revenue|amount/i.test(c.name))?.name;
  const guessedProfit = numCols.find((c) => /profit|earnings/i.test(c.name))?.name;
  const [revCol, setRevCol] = useState<string | undefined>(guessedRevenue);
  const [profCol, setProfCol] = useState<string | undefined>(guessedProfit);

  const [params, setParams] = useState<ScenarioParams>({
    priceChangePct: 0,
    volumeChangePct: 0,
    costInflationPct: 0,
    churnRatePct: 0,
    fixedCostShare: 0.3,
  });

  const [activePreset, setActivePreset] = useState<'BASE' | 'OPTIMISTIC' | 'CONSERVATIVE' | 'CUSTOM'>('BASE');

  const result: ScenarioResult = simulateWhatIfScenario(cleanedRows, revCol, profCol, params);

  const applyPreset = (preset: 'BASE' | 'OPTIMISTIC' | 'CONSERVATIVE') => {
    setActivePreset(preset);
    const currentFixed = params.fixedCostShare ?? 0.3;
    if (preset === 'BASE') {
      setParams({ priceChangePct: 0, volumeChangePct: 0, costInflationPct: 0, churnRatePct: 0, fixedCostShare: currentFixed });
    } else if (preset === 'OPTIMISTIC') {
      setParams({ priceChangePct: 5, volumeChangePct: 15, costInflationPct: -3, churnRatePct: 2, fixedCostShare: currentFixed });
    } else if (preset === 'CONSERVATIVE') {
      setParams({ priceChangePct: 0, volumeChangePct: -10, costInflationPct: 8, churnRatePct: 6, fixedCostShare: currentFixed });
    }
  };

  const handleSliderChange = (key: keyof ScenarioParams, val: number) => {
    setActivePreset('CUSTOM');
    setParams((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Phase 8 / Scenario Studio (What-If Analysis) ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Deterministic What-If Scenario Simulator
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Change assumptions to explore a simple deterministic scenario. These controls do not estimate demand elasticity or predict business outcomes.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 max-w-2xl">
              <label className="text-[10px] font-mono-space text-[#1a1a1a]/60">Revenue measure
                <select className="block w-full mt-1 border border-[#e2e1de] bg-white p-2 text-xs text-[#1a1a1a]" value={revCol || ''} onChange={(event) => setRevCol(event.target.value || undefined)}>
                  <option value="">Select a numeric column</option>
                  {numCols.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
              <label className="text-[10px] font-mono-space text-[#1a1a1a]/60">Profit measure
                <select className="block w-full mt-1 border border-[#e2e1de] bg-white p-2 text-xs text-[#1a1a1a]" value={profCol || ''} onChange={(event) => setProfCol(event.target.value || undefined)}>
                  <option value="">Select a numeric column</option>
                  {numCols.map((column) => <option key={column.name} value={column.name}>{column.name}</option>)}
                </select>
              </label>
            </div>
            {!result.available && <p role="status" className="mt-3 border border-amber-300 bg-amber-50 p-3 text-xs font-mono-space text-amber-950">{result.limitation}</p>}
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => applyPreset('BASE')}
              className={`px-3 py-1.5 text-xs font-mono-space border transition-colors ${
                activePreset === 'BASE' ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-white border-[#e2e1de]'
              }`}
            >
              Base Case
            </button>
            <button
              onClick={() => applyPreset('OPTIMISTIC')}
              className={`px-3 py-1.5 text-xs font-mono-space border transition-colors ${
                activePreset === 'OPTIMISTIC' ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-white border-[#e2e1de]'
              }`}
            >
              Optimistic (+15% Vol)
            </button>
            <button
              onClick={() => applyPreset('CONSERVATIVE')}
              className={`px-3 py-1.5 text-xs font-mono-space border transition-colors ${
                activePreset === 'CONSERVATIVE' ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]' : 'bg-white border-[#e2e1de]'
              }`}
            >
              Conservative (-10% Vol)
            </button>
          </div>
        </div>

        {/* Sliders Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mt-6 text-xs font-mono-space">
          {/* Price Change */}
          <div className="bg-[#fcfbf9] border border-[#e2e1de] p-4 space-y-2">
            <div className="flex justify-between font-bold">
              <span>Price Elasticity:</span>
              <span className={params.priceChangePct >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {params.priceChangePct >= 0 ? '+' : ''}{params.priceChangePct}%
              </span>
            </div>
            <input
              type="range"
              min="-30"
              max="30"
              step="1"
              value={params.priceChangePct}
              onChange={(e) => handleSliderChange('priceChangePct', Number(e.target.value))}
              className="w-full accent-[#1a1a1a] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#1a1a1a]/40">
              <span>-30%</span>
              <span>0% (Base)</span>
              <span>+30%</span>
            </div>
          </div>

          {/* Volume Change */}
          <div className="bg-[#fcfbf9] border border-[#e2e1de] p-4 space-y-2">
            <div className="flex justify-between font-bold">
              <span>Volume &amp; Demand:</span>
              <span className={params.volumeChangePct >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {params.volumeChangePct >= 0 ? '+' : ''}{params.volumeChangePct}%
              </span>
            </div>
            <input
              type="range"
              min="-40"
              max="40"
              step="1"
              value={params.volumeChangePct}
              onChange={(e) => handleSliderChange('volumeChangePct', Number(e.target.value))}
              className="w-full accent-[#1a1a1a] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#1a1a1a]/40">
              <span>-40%</span>
              <span>0% (Base)</span>
              <span>+40%</span>
            </div>
          </div>

          {/* Cost Inflation */}
          <div className="bg-[#fcfbf9] border border-[#e2e1de] p-4 space-y-2">
            <div className="flex justify-between font-bold">
              <span>COGS Inflation:</span>
              <span className={params.costInflationPct <= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {params.costInflationPct >= 0 ? '+' : ''}{params.costInflationPct}%
              </span>
            </div>
            <input
              type="range"
              min="-20"
              max="30"
              step="1"
              value={params.costInflationPct}
              onChange={(e) => handleSliderChange('costInflationPct', Number(e.target.value))}
              className="w-full accent-[#1a1a1a] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#1a1a1a]/40">
              <span>-20%</span>
              <span>0% (Base)</span>
              <span>+30%</span>
            </div>
          </div>

          {/* Churn Rate */}
          <div className="bg-[#fcfbf9] border border-[#e2e1de] p-4 space-y-2">
            <div className="flex justify-between font-bold">
              <span>Churn assumption:</span>
              <span className={params.churnRatePct <= 5 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {params.churnRatePct}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="25"
              step="1"
              value={params.churnRatePct}
              onChange={(e) => handleSliderChange('churnRatePct', Number(e.target.value))}
              className="w-full accent-[#1a1a1a] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#1a1a1a]/40">
              <span>0%</span>
              <span>10%</span>
              <span>25%</span>
            </div>
          </div>

          {/* Fixed Cost Share */}
          <div className="bg-[#fcfbf9] border border-[#e2e1de] p-4 space-y-2">
            <div className="flex justify-between font-bold">
              <span>Fixed Cost Share:</span>
              <span className="text-[#1a1a1a]">
                {Math.round((params.fixedCostShare ?? 0.3) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="80"
              step="5"
              value={Math.round((params.fixedCostShare ?? 0.3) * 100)}
              onChange={(e) => handleSliderChange('fixedCostShare', Number(e.target.value) / 100)}
              className="w-full accent-[#1a1a1a] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#1a1a1a]/40">
              <span>0% (All Var)</span>
              <span>30%</span>
              <span>80%</span>
            </div>
          </div>
        </div>
      </div>

      {!result.available ? <div role="status" className="border border-amber-300 bg-amber-50 p-4 text-xs font-mono-space text-amber-950">No scenario results are shown until valid values are available for the selected revenue and profit columns.</div> : <>
      {/* Simulated Multi-Metric Impact Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Revenue Impact */}
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{revCol} scenario</span>
            <span className="tag text-[10px] bg-[#f8f7f4] border-[#1a1a1a]">Simulated</span>
          </div>

          <div className="space-y-3 font-mono-space text-xs">
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Observed Baseline:</span>
              <span className="font-bold text-[#1a1a1a]">{result.formatted.baselineRev}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Simulated Outcome:</span>
              <span className="font-bold text-[#1a1a1a] text-lg">{result.formatted.simulatedRev}</span>
            </div>
            <div className="pt-2 border-t border-[#e2e1de] flex justify-between font-bold">
              <span>Net Revenue Delta:</span>
              <span className={result.revenueVariance >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {result.formatted.revVar}
              </span>
            </div>
          </div>
        </div>

        {/* Profit Impact */}
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">{profCol} scenario</span>
            <span className="tag text-[10px] bg-[#f8f7f4] border-[#1a1a1a]">Simulated</span>
          </div>

          <div className="space-y-3 font-mono-space text-xs">
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Observed Baseline:</span>
              <span className="font-bold text-[#1a1a1a]">{result.formatted.baselineProf}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Simulated Outcome:</span>
              <span className="font-bold text-[#1a1a1a] text-lg">{result.formatted.simulatedProf}</span>
            </div>
            <div className="pt-2 border-t border-[#e2e1de] flex justify-between font-bold">
              <span>Net Profit Delta:</span>
              <span className={result.profitVariance >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {result.formatted.profVar}
              </span>
            </div>
          </div>
        </div>

        {/* Margin % Impact */}
        <div className="bg-white border border-[#1a1a1a] p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
            <span className="font-mono-space text-sm font-bold text-[#1a1a1a]">Profit-to-revenue ratio</span>
            <span className="tag text-[10px] bg-purple-100 text-purple-900 border-purple-300">
              Non-Additive Ratio
            </span>
          </div>

          <div className="space-y-3 font-mono-space text-xs">
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Observed Margin:</span>
              <span className="font-bold text-[#1a1a1a]">{result.formatted.baselineMargin}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#1a1a1a]/50">Simulated Margin:</span>
              <span className="font-bold text-[#1a1a1a] text-lg">{result.formatted.simulatedMargin}</span>
            </div>
            <div className="pt-2 border-t border-[#e2e1de] flex justify-between font-bold">
              <span>Net Margin Shift:</span>
              <span className={result.marginChangePercentagePoints >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}>
                {result.marginChangePercentagePoints >= 0 ? '+' : ''}{result.marginChangePercentagePoints.toFixed(1)}% pts
              </span>
            </div>
          </div>
        </div>
      </div>
      <div className="text-[10px] font-mono-space text-[#1a1a1a]/60 space-y-1 bg-[#fcfbf9] border border-[#e2e1de] p-3">
        <div className="font-bold text-[#1a1a1a]">{result.resultLabel}</div>
        <div>Computed from {result.rowsIncluded.toLocaleString()} complete rows; {result.rowsExcluded.toLocaleString()} rows with missing or invalid measures were excluded.</div>
        <ul className="list-disc pl-4 space-y-0.5">
          {result.assumptions.map((assumption, idx) => (
            <li key={idx}>{assumption}</li>
          ))}
        </ul>
      </div>
      </>}

      {/* Governance Audit Label */}
      <div className="bg-[#f8f7f4] border border-[#e2e1de] p-4 text-xs font-mono-space flex items-center justify-between">
        <div className="flex items-center space-x-2 text-[#1a1a1a]">
          <CheckCircle2 className="w-4 h-4 text-[#248a3d]" />
          <span>{result.resultLabel}</span>
        </div>
        <button
          onClick={() => applyPreset('BASE')}
          className="btn-outline text-xs flex items-center space-x-1"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset All Sliders</span>
        </button>
      </div>
    </div>
  );
};
