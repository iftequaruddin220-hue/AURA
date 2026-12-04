import React, { useMemo, useState } from 'react';
import {
  Sliders,
  ChevronDown,
  ChevronUp,
  ExternalLink,
} from 'lucide-react';
import { DatasetState } from '../types';
import { simulateWhatIfScenario, ScenarioParams } from '../lib/scenarioSimulator';
import { PowerBIEmbedModal } from './dashboard/PowerBIEmbedModal';
import { BiDashboardWorkspace } from './dashboard/BiDashboardWorkspace';

interface DashboardTabProps {
  dataset: DatasetState;
  datasets?: DatasetState[];
  onNavigateTab?: (tab: any) => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  dataset,
  datasets,
  onNavigateTab,
}) => {
  const { cleanedRows } = dataset;

  const [isPbiEmbedOpen, setIsPbiEmbedOpen] = useState<boolean>(false);
  const [showWhatIf, setShowWhatIf] = useState<boolean>(false);
  const [scenarioParams, setScenarioParams] = useState<ScenarioParams>({
    priceChangePct: 5,
    volumeChangePct: 0,
    costInflationPct: 2,
    churnRatePct: 0,
  });

  const columns = cleanedRows.length > 0 ? Object.keys(cleanedRows[0]) : [];
  const revenueCol = columns.find(
    (c) =>
      c.toLowerCase() === 'sales' ||
      c.toLowerCase() === 'revenue' ||
      c.toLowerCase() === 'annual_recurring_revenue' ||
      c.toLowerCase() === 'amount'
  );
  const profitCol = columns.find(
    (c) =>
      c.toLowerCase() === 'profit' ||
      c.toLowerCase() === 'net_profit' ||
      c.toLowerCase() === 'gross_profit'
  );

  const simulation = useMemo(() => {
    return simulateWhatIfScenario(cleanedRows, revenueCol || '', profitCol || '', scenarioParams);
  }, [cleanedRows, revenueCol, profitCol, scenarioParams]);

  return (
    <div
      className="space-y-5 pb-12"
      style={{ fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif" }}
    >
      {/* Unified Workspace Secondary Utilities Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 tracking-tight">
            AURA Dashboard Workspace
          </h2>
          <p className="text-xs text-slate-500">
            Single deterministic fact engine across Overview, Editor, and Presentation views
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWhatIf((prev) => !prev)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center space-x-1.5 transition-colors cursor-pointer ${
              showWhatIf
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>What-If Simulator</span>
            {showWhatIf ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setIsPbiEmbedOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-white text-slate-700 text-xs font-semibold border border-slate-200 hover:bg-slate-50 flex items-center space-x-1.5 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Power BI / DAX Export</span>
          </button>
        </div>
      </div>

      {/* Optional Expandable What-If Commercial Simulator */}
      {showWhatIf && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-5 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-base font-bold text-slate-900">What-If Commercial Scenario Simulator</h3>
              <p className="text-xs text-slate-500">
                Illustrative P&amp;L sensitivity across pricing, volume demand, unit costs, and attrition
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setScenarioParams({
                  priceChangePct: 0,
                  volumeChangePct: 0,
                  costInflationPct: 0,
                  churnRatePct: 0,
                })
              }
              className="px-3 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5 tabular-nums">
                <span>Price Adjustment</span>
                <span>
                  {scenarioParams.priceChangePct >= 0
                    ? `+${scenarioParams.priceChangePct}%`
                    : `${scenarioParams.priceChangePct}%`}
                </span>
              </div>
              <input
                type="range"
                min="-30"
                max="30"
                step="1"
                value={scenarioParams.priceChangePct}
                onChange={(e) =>
                  setScenarioParams({ ...scenarioParams, priceChangePct: Number(e.target.value) })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5 tabular-nums">
                <span>Volume Elasticity</span>
                <span>
                  {scenarioParams.volumeChangePct >= 0
                    ? `+${scenarioParams.volumeChangePct}%`
                    : `${scenarioParams.volumeChangePct}%`}
                </span>
              </div>
              <input
                type="range"
                min="-30"
                max="30"
                step="1"
                value={scenarioParams.volumeChangePct}
                onChange={(e) =>
                  setScenarioParams({ ...scenarioParams, volumeChangePct: Number(e.target.value) })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5 tabular-nums">
                <span>Cost / COGS Inflation</span>
                <span>
                  {scenarioParams.costInflationPct >= 0
                    ? `+${scenarioParams.costInflationPct}%`
                    : `${scenarioParams.costInflationPct}%`}
                </span>
              </div>
              <input
                type="range"
                min="-10"
                max="30"
                step="1"
                value={scenarioParams.costInflationPct}
                onChange={(e) =>
                  setScenarioParams({ ...scenarioParams, costInflationPct: Number(e.target.value) })
                }
                className="w-full accent-violet-600 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5 tabular-nums">
                <span>Attrition / Churn</span>
                <span>{scenarioParams.churnRatePct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="25"
                step="1"
                value={scenarioParams.churnRatePct}
                onChange={(e) =>
                  setScenarioParams({ ...scenarioParams, churnRatePct: Number(e.target.value) })
                }
                className="w-full accent-rose-600 cursor-pointer"
              />
            </div>
          </div>

          {!simulation.available ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
              {simulation.limitation}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 border border-slate-200/80 rounded-2xl p-4">
                <div>
                  <span className="text-[11px] font-medium text-slate-500">Simulated Revenue</span>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {simulation.formatted.simulatedRev}
                  </div>
                  <div className="text-xs font-semibold text-emerald-700 tabular-nums mt-0.5">
                    Variance: {simulation.formatted.revVar}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    Base: {simulation.formatted.baselineRev}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] font-medium text-slate-500">Simulated Profit</span>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {simulation.formatted.simulatedProf}
                  </div>
                  <div
                    className={`text-xs font-semibold tabular-nums mt-0.5 ${
                      simulation.profitVariance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    Variance: {simulation.formatted.profVar}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    Base: {simulation.formatted.baselineProf}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] font-medium text-slate-500">Simulated Margin %</span>
                  <div className="text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {simulation.formatted.simulatedMargin}
                  </div>
                  <div className="text-xs font-semibold text-slate-700 tabular-nums mt-0.5">
                    Shift: {simulation.formatted.marginVar}
                  </div>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    Base: {simulation.formatted.baselineMargin}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-500">
                Uses {simulation.rowsIncluded.toLocaleString()} complete rows (
                {simulation.rowsExcluded.toLocaleString()} incomplete rows excluded). Illustrative model output.
              </p>
            </>
          )}
        </div>
      )}

      {/* Single Unified AURA Dashboard Workspace (Overview / Editor / Presentation + 5 Presets) */}
      <BiDashboardWorkspace
        dataset={dataset}
        datasets={datasets}
        onNavigateTab={onNavigateTab}
      />

      {/* Optional Power BI Embed / DAX Export Modal */}
      <PowerBIEmbedModal
        isOpen={isPbiEmbedOpen}
        onClose={() => setIsPbiEmbedOpen(false)}
        dataset={dataset}
      />
    </div>
  );
};
