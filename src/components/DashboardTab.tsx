import React, { useState, useMemo } from 'react';
import {
  Filter,
  RotateCcw,
  Sliders,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Compass,
  Zap,
  Binary,
  Target,
  ShieldCheck,
  BarChart3,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  DatasetState,
  ExecutivePersona,
  FunctionalDashboardType,
} from '../types';
import { ExplainVisualModal, VisualExplainerData } from './ExplainVisualModal';
import { simulateWhatIfScenario, ScenarioParams } from '../lib/scenarioSimulator';
import { computeDashboardEngine } from '../lib/dashboardEngine';
import { StrategicView } from './dashboard/StrategicView';
import { OperationalView } from './dashboard/OperationalView';
import { AnalyticalView } from './dashboard/AnalyticalView';
import { TacticalView } from './dashboard/TacticalView';
import { PowerBIStudioCanvas } from './dashboard/PowerBIStudioCanvas';
import { PowerBIEmbedModal } from './dashboard/PowerBIEmbedModal';
import { BiDashboardWorkspace } from './dashboard/BiDashboardWorkspace';
import { InfographicDashboardView } from './dashboard/InfographicDashboardView';

interface DashboardTabProps {
  dataset: DatasetState;
  datasets?: DatasetState[];
  onNavigateTab?: (tab: any) => void;
}

export type DashboardMode =
  | 'INFOGRAPHIC_STUDIO'
  | 'AURA_BI_WORKSPACE'
  | 'POWER_BI_STUDIO'
  | 'EXECUTIVE_PERSPECTIVES';

export const DashboardTab: React.FC<DashboardTabProps> = ({ dataset, datasets, onNavigateTab }) => {
  const { cleanedRows } = dataset;

  // Preserve every cleaned row. Duplicate removal is an explicit user action in Data Quality.
  const baseRows = cleanedRows;

  // Top-Level Dashboard Mode: Infographic Studio (default) vs AURA BI Workspace vs Power BI Studio vs Executive Perspectives
  const [dashboardMode, setDashboardMode] = useState<DashboardMode>('INFOGRAPHIC_STUDIO');

  // Power BI Embed Modal state
  const [isPbiEmbedOpen, setIsPbiEmbedOpen] = useState<boolean>(false);

  // Active Functional Dashboard Perspective
  const [functionalType, setFunctionalType] = useState<FunctionalDashboardType>('STRATEGIC');

  // Executive Persona State
  const [persona, setPersona] = useState<ExecutivePersona>('CFO');

  // Interactive BI Slicers State
  const [selectedRegion, setSelectedRegion] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedSegment, setSelectedSegment] = useState<string>('ALL');

  // What-If Simulator Panel
  const [showWhatIf, setShowWhatIf] = useState<boolean>(false);
  const [scenarioParams, setScenarioParams] = useState<ScenarioParams>({
    priceChangePct: 5,
    volumeChangePct: 0,
    costInflationPct: 2,
    churnRatePct: 0,
  });

  // Explain Visual Modal
  const [explainData, setExplainData] = useState<VisualExplainerData | null>(null);

  // Column Profiling
  const columns = baseRows.length > 0 ? Object.keys(baseRows[0]) : [];

  const regionCol = columns.find(
    (c) =>
      c.toLowerCase() === 'region' ||
      c.toLowerCase() === 'country' ||
      c.toLowerCase().includes('region') ||
      c.toLowerCase() === 'origin_hub'
  );

  const categoryCol = columns.find(
    (c) =>
      c.toLowerCase() === 'product_category' ||
      c.toLowerCase() === 'category' ||
      c.toLowerCase() === 'plan_type' ||
      c.toLowerCase() === 'carrier_name' ||
      c.toLowerCase() === 'industry' ||
      c.toLowerCase() === 'department'
  );

  const segmentCol = columns.find(
    (c) => c.toLowerCase() === 'segment' || c.toLowerCase().includes('segment')
  );

  const dateCol = columns.find(
    (c) => c.toLowerCase().includes('date') || c.toLowerCase().includes('day')
  );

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

  // Distinct slicer values from the active dataset
  const regionOptions = useMemo(() => {
    if (!regionCol) return [];
    return Array.from(
      new Set(baseRows.map((r) => String(r[regionCol] || '').trim()).filter(Boolean))
    );
  }, [baseRows, regionCol]);

  const categoryOptions = useMemo(() => {
    if (!categoryCol) return [];
    return Array.from(
      new Set(baseRows.map((r) => String(r[categoryCol] || '').trim()).filter(Boolean))
    );
  }, [baseRows, categoryCol]);

  const segmentOptions = useMemo(() => {
    if (!segmentCol) return [];
    return Array.from(
      new Set(baseRows.map((r) => String(r[segmentCol] || '').trim()).filter(Boolean))
    );
  }, [baseRows, segmentCol]);

  // Apply interactive filters without altering record grain
  const filteredRows = useMemo(() => {
    return baseRows.filter((r) => {
      if (selectedRegion !== 'ALL' && regionCol && String(r[regionCol]).trim() !== selectedRegion) {
        return false;
      }
      if (selectedCategory !== 'ALL' && categoryCol && String(r[categoryCol]).trim() !== selectedCategory) {
        return false;
      }
      if (selectedSegment !== 'ALL' && segmentCol && String(r[segmentCol]).trim() !== selectedSegment) {
        return false;
      }
      return true;
    });
  }, [baseRows, selectedRegion, selectedCategory, selectedSegment, regionCol, categoryCol, segmentCol]);

  // What-if simulation over the filtered rows; duplicates remain part of the source grain.
  const simulation = useMemo(() => {
    return simulateWhatIfScenario(filteredRows, revenueCol || '', profitCol || '', scenarioParams);
  }, [filteredRows, revenueCol, profitCol, scenarioParams]);

  // Pure Deterministic Computation across the 4 Functional Perspectives
  const dashboardEngineResult = useMemo(() => {
    return computeDashboardEngine(
      filteredRows,
      revenueCol,
      profitCol,
      dateCol,
      categoryCol,
      regionCol
    );
  }, [filteredRows, revenueCol, profitCol, dateCol, categoryCol, regionCol]);

  const hasActiveFilters = selectedRegion !== 'ALL' || selectedCategory !== 'ALL' || selectedSegment !== 'ALL';

  const resetFilters = () => {
    setSelectedRegion('ALL');
    setSelectedCategory('ALL');
    setSelectedSegment('ALL');
  };

  // Functional Dashboard Configurations
  const functionalConfigs: {
    type: FunctionalDashboardType;
    label: string;
    icon: any;
    targetAudience: string;
    description: string;
  }[] = [
    {
      type: 'STRATEGIC',
      label: 'Strategic Dashboard',
      icon: Compass,
      targetAudience: 'Executives & Board',
      description: 'High-level business health, long-term goals, and overarching strategic KPIs.',
    },
    {
      type: 'OPERATIONAL',
      label: 'Operational Dashboard',
      icon: Zap,
      targetAudience: 'Operations & Supervisors',
      description: 'Observed date coverage, dataset row counts, and source status values.',
    },
    {
      type: 'ANALYTICAL',
      label: 'Analytical Dashboard',
      icon: Binary,
      targetAudience: 'Data Analysts & Scientists',
      description: 'Historical regressions, bivariate correlation scatter, Pareto 80/20 curve, and heatmaps.',
    },
    {
      type: 'TACTICAL',
      label: 'Tactical Dashboard',
      icon: Target,
      targetAudience: 'Mid-Level Managers',
      description: 'Category totals and adjacent calendar period comparisons.',
    },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header Command Banner */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#e2e1de]">
          <div>
            <div className="flex items-center space-x-2">
              <span className="meta text-[#248a3d] font-bold">[ Executive Business Intelligence Cockpit ]</span>
              <span className="tag border-[#248a3d] text-[#248a3d] bg-[#248a3d]/10 text-[10px] flex items-center space-x-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Local Calculations</span>
              </span>
            </div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight mt-1">
              AURA Executive Intelligence Suite
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Interactive views use the active dataset and heuristic column mappings. Review mappings and assumptions before relying on results.
            </p>
          </div>

          {/* Persona & What-If & Power BI Hub Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center space-x-1 border border-[#1a1a1a] p-1 bg-[#f8f7f4]">
              <span className="meta text-[#1a1a1a]/60 px-2 uppercase text-[10px]">Persona:</span>
              {(['CEO', 'CFO', 'COO', 'SALES'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPersona(p)}
                  className={`px-2.5 py-1 text-xs font-mono-space font-bold uppercase transition-all cursor-pointer ${
                    persona === p
                      ? 'bg-[#1a1a1a] text-white shadow-xs'
                      : 'text-[#1a1a1a]/60 hover:text-[#1a1a1a]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>

            <button
              onClick={() => setIsPbiEmbedOpen(true)}
              className="px-3 py-1.5 bg-[#f2c811] text-[#1a1a1a] font-mono-space text-xs font-bold border border-[#1a1a1a] flex items-center space-x-1.5 shadow-xs hover:bg-[#e0b800] transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Power BI Service Hub</span>
            </button>

            <button
              onClick={() => setShowWhatIf(!showWhatIf)}
              className="btn-black flex items-center space-x-1.5 cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>What-If Simulator</span>
              {showWhatIf ? <ChevronUp className="w-3 h-3 ml-1" /> : <ChevronDown className="w-3 h-3 ml-1" />}
            </button>
          </div>
        </div>

        {/* Primary View Mode Switcher: Executive Infographic vs AURA BI Workspace vs Power BI Studio vs Perspectives */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-1 border border-[#1a1a1a] p-1 bg-[#f8f7f4]">
            <button
              onClick={() => setDashboardMode('INFOGRAPHIC_STUDIO')}
              className={`px-4 py-2 text-xs font-mono-space font-bold uppercase transition-all flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
                dashboardMode === 'INFOGRAPHIC_STUDIO'
                  ? 'bg-[#E85D26] text-white shadow-xs'
                  : 'text-[#1a1a1a]/75 hover:text-[#1a1a1a]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Infographic Studio</span>
            </button>

            <button
              onClick={() => setDashboardMode('AURA_BI_WORKSPACE')}
              className={`px-4 py-2 text-xs font-mono-space font-bold uppercase transition-all flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
                dashboardMode === 'AURA_BI_WORKSPACE'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>AURA BI Workspace</span>
            </button>

            <button
              onClick={() => setDashboardMode('POWER_BI_STUDIO')}
              className={`px-4 py-2 text-xs font-mono-space font-bold uppercase transition-all flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
                dashboardMode === 'POWER_BI_STUDIO'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-[#f2c811]" />
              <span>Power BI Studio</span>
            </button>

            <button
              onClick={() => setDashboardMode('EXECUTIVE_PERSPECTIVES')}
              className={`px-4 py-2 text-xs font-mono-space font-bold uppercase transition-all flex items-center space-x-2 cursor-pointer whitespace-nowrap ${
                dashboardMode === 'EXECUTIVE_PERSPECTIVES'
                  ? 'bg-[#1a1a1a] text-white shadow-xs'
                  : 'text-[#1a1a1a]/70 hover:text-[#1a1a1a]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Executive Perspectives</span>
            </button>
          </div>

          <div className="text-xs font-mono-space text-[#1a1a1a]/60">
            Deduplicated Records: <span className="font-bold text-[#1a1a1a]">{filteredRows.length.toLocaleString()}</span>
          </div>
        </div>

        {/* 4 Functional Types Tabs (Rendered when in Executive Perspectives mode) */}
        {dashboardMode === 'EXECUTIVE_PERSPECTIVES' && (
          <div className="mt-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {functionalConfigs.map((cfg) => {
                const Icon = cfg.icon;
                const isSelected = functionalType === cfg.type;
                return (
                  <button
                    key={cfg.type}
                    onClick={() => setFunctionalType(cfg.type)}
                    className={`p-3 text-left border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#1a1a1a] bg-[#1a1a1a] text-white shadow-sm'
                        : 'border-[#e2e1de] bg-[#fcfbf9] text-[#1a1a1a] hover:border-[#1a1a1a]/60 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center space-x-2">
                        <Icon className={`w-4 h-4 ${isSelected ? 'text-[#248a3d]' : 'text-[#1a1a1a]'}`} />
                        <span className="font-mono-space text-xs font-bold uppercase tracking-wider">
                          {cfg.label}
                        </span>
                      </div>
                      <span
                        className={`text-[9px] px-1.5 py-0.2 font-mono-space uppercase font-bold ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-[#1a1a1a]/10 text-[#1a1a1a]'
                        }`}
                      >
                        {cfg.targetAudience}
                      </span>
                    </div>
                    <p className={`text-[11px] font-mono-space line-clamp-2 leading-relaxed ${isSelected ? 'text-white/80' : 'text-[#1a1a1a]/60'}`}>
                      {cfg.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* What-If Scenario Simulator Panel (Expandable) */}
      {showWhatIf && (
        <div className="bg-white border-2 border-[#1a1a1a] p-6 shadow-md animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center justify-between pb-4 border-b border-[#e2e1de] mb-6">
            <div className="flex items-center space-x-2">
              <Sliders className="w-5 h-5 text-[#1a1a1a]" />
              <div>
                <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                  What-If Commercial Scenario Simulator
                </h3>
                <p className="meta text-[#1a1a1a]/50">
                  Model P&amp;L impact of pricing adjustments, volume demand, cost changes, and attrition
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <span className="tag border-[#1a1a1a] text-[#1a1a1a] bg-[#f8f7f4]">
                [ SIMULATION ENGINE ]
              </span>
              <button
                onClick={() =>
                  setScenarioParams({
                    priceChangePct: 0,
                    volumeChangePct: 0,
                    costInflationPct: 0,
                    churnRatePct: 0,
                  })
                }
                className="btn-outline !py-1 !px-2.5 text-xs cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Sliders Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
            <div>
              <div className="flex justify-between meta text-[#1a1a1a] font-bold mb-1">
                <span>Price Adjustment</span>
                <span>{scenarioParams.priceChangePct >= 0 ? `+${scenarioParams.priceChangePct}%` : `${scenarioParams.priceChangePct}%`}</span>
              </div>
              <input
                type="range"
                min="-30"
                max="30"
                step="1"
                value={scenarioParams.priceChangePct}
                onChange={(e) => setScenarioParams({ ...scenarioParams, priceChangePct: Number(e.target.value) })}
                className="w-full accent-[#1a1a1a] cursor-pointer"
              />
              <span className="text-[10px] text-[#1a1a1a]/50 font-mono-space">Direct top-line price variation</span>
            </div>

            <div>
              <div className="flex justify-between meta text-[#1a1a1a] font-bold mb-1">
                <span>Volume Elasticity</span>
                <span>{scenarioParams.volumeChangePct >= 0 ? `+${scenarioParams.volumeChangePct}%` : `${scenarioParams.volumeChangePct}%`}</span>
              </div>
              <input
                type="range"
                min="-30"
                max="30"
                step="1"
                value={scenarioParams.volumeChangePct}
                onChange={(e) => setScenarioParams({ ...scenarioParams, volumeChangePct: Number(e.target.value) })}
                className="w-full accent-[#1a1a1a] cursor-pointer"
              />
              <span className="text-[10px] text-[#1a1a1a]/50 font-mono-space">Demand response sensitivity</span>
            </div>

            <div>
              <div className="flex justify-between meta text-[#1a1a1a] font-bold mb-1">
                <span>Cost / COGS Inflation</span>
                <span>{scenarioParams.costInflationPct >= 0 ? `+${scenarioParams.costInflationPct}%` : `${scenarioParams.costInflationPct}%`}</span>
              </div>
              <input
                type="range"
                min="-10"
                max="30"
                step="1"
                value={scenarioParams.costInflationPct}
                onChange={(e) => setScenarioParams({ ...scenarioParams, costInflationPct: Number(e.target.value) })}
                className="w-full accent-[#1a1a1a] cursor-pointer"
              />
              <span className="text-[10px] text-[#1a1a1a]/50 font-mono-space">Operational unit cost drag</span>
            </div>

            <div>
              <div className="flex justify-between meta text-[#1a1a1a] font-bold mb-1">
                <span>Attrition / Churn</span>
                <span>{scenarioParams.churnRatePct}%</span>
              </div>
              <input
                type="range"
                min="0"
                max="25"
                step="1"
                value={scenarioParams.churnRatePct}
                onChange={(e) => setScenarioParams({ ...scenarioParams, churnRatePct: Number(e.target.value) })}
                className="w-full accent-rose-700 cursor-pointer"
              />
              <span className="text-[10px] text-[#1a1a1a]/50 font-mono-space">Customer / Account attrition</span>
            </div>
          </div>

          {!simulation.available ? (
            <div className="border border-amber-300 bg-amber-50 p-4 text-xs font-mono-space text-amber-950">{simulation.limitation}</div>
          ) : <>
          {/* Simulated Impact Scorecard */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 bg-[#f8f7f4] border border-[#e2e1de] p-6">
            <div className="border-l-2 border-[#1a1a1a] pl-4">
              <span className="meta text-[#1a1a1a]/50 block">Simulated Revenue</span>
              <div className="font-mono-space text-2xl sm:text-3xl font-bold text-[#1a1a1a] mt-1">
                {simulation.formatted.simulatedRev}
              </div>
              <div className="meta text-[#248a3d] font-bold mt-1">
                Variance: {simulation.formatted.revVar}
              </div>
              <span className="meta text-[#1a1a1a]/40 text-[10px]">Base: {simulation.formatted.baselineRev}</span>
            </div>

            <div className="border-l-2 border-[#248a3d] pl-4">
              <span className="meta text-[#1a1a1a]/50 block">Simulated Profit</span>
              <div className="font-mono-space text-2xl sm:text-3xl font-bold text-[#1a1a1a] mt-1">
                {simulation.formatted.simulatedProf}
              </div>
              <div className={`meta font-bold mt-1 ${simulation.profitVariance >= 0 ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                Variance: {simulation.formatted.profVar}
              </div>
              <span className="meta text-[#1a1a1a]/40 text-[10px]">Base: {simulation.formatted.baselineProf}</span>
            </div>

            <div className="border-l-2 border-[#1a1a1a] pl-4">
              <span className="meta text-[#1a1a1a]/50 block">Simulated Margin %</span>
              <div className="font-mono-space text-2xl sm:text-3xl font-bold text-[#1a1a1a] mt-1">
                {simulation.formatted.simulatedMargin}
              </div>
              <div className="meta font-bold mt-1 text-[#1a1a1a]">
                Shift: {simulation.formatted.marginVar}
              </div>
              <span className="meta text-[#1a1a1a]/40 text-[10px]">Base: {simulation.formatted.baselineMargin}</span>
            </div>
          </div>
          <p className="mt-3 text-[10px] font-mono-space text-[#1a1a1a]/55">
            Scenario uses {simulation.rowsIncluded.toLocaleString()} complete rows; {simulation.rowsExcluded.toLocaleString()} incomplete rows were excluded. Results are illustrative model outputs, not forecasts.
          </p>
          </>}
        </div>
      )}

      {/* RENDER ACTIVE MODE */}
      {dashboardMode === 'INFOGRAPHIC_STUDIO' ? (
        <InfographicDashboardView dataset={dataset} />
      ) : dashboardMode === 'AURA_BI_WORKSPACE' ? (
        <BiDashboardWorkspace
          dataset={dataset}
          datasets={datasets}
          onNavigateTab={onNavigateTab}
        />
      ) : dashboardMode === 'POWER_BI_STUDIO' ? (
        <PowerBIStudioCanvas
          dataset={dataset}
          onOpenEmbedModal={() => setIsPbiEmbedOpen(true)}
        />
      ) : (
        <>
          {/* Interactive Slicers Bar for Executive Perspectives */}
          <div className="bg-white border border-[#e2e1de] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-2">
              <Filter className="w-4 h-4 text-[#1a1a1a]" />
              <span className="meta text-[#1a1a1a] font-bold">
                Interactive BI Slicers
              </span>
              <span className="meta text-[#1a1a1a]/50">
                ({filteredRows.length.toLocaleString()} of {baseRows.length.toLocaleString()} records)
              </span>
            </div>

            {/* Slicer Dropdowns */}
            <div className="flex flex-wrap items-center gap-2.5">
              {regionOptions.length > 0 && (
                <div className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1.5 border border-[#1a1a1a] text-xs font-mono-space">
                  <span className="text-[#1a1a1a]/50 uppercase">{regionCol}:</span>
                  <select
                    aria-label="Filter by region"
                    value={selectedRegion}
                    onChange={(e) => setSelectedRegion(e.target.value)}
                    className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold uppercase"
                  >
                    <option value="ALL">All Regions</option>
                    {regionOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {categoryOptions.length > 0 && (
                <div className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1.5 border border-[#1a1a1a] text-xs font-mono-space">
                  <span className="text-[#1a1a1a]/50 uppercase">{categoryCol}:</span>
                  <select
                    aria-label="Filter by category"
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value)}
                    className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold uppercase"
                  >
                    <option value="ALL">All Categories</option>
                    {categoryOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {segmentOptions.length > 0 && (
                <div className="flex items-center space-x-1.5 bg-[#f8f7f4] px-2.5 py-1.5 border border-[#1a1a1a] text-xs font-mono-space">
                  <span className="text-[#1a1a1a]/50 uppercase">Segment:</span>
                  <select
                    aria-label="Filter by segment"
                    value={selectedSegment}
                    onChange={(e) => setSelectedSegment(e.target.value)}
                    className="bg-transparent text-[#1a1a1a] outline-none cursor-pointer font-bold uppercase"
                  >
                    <option value="ALL">All Segments</option>
                    {segmentOptions.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {hasActiveFilters && (
                <button
                  onClick={resetFilters}
                  className="btn-outline !py-1 !px-3 cursor-pointer"
                  title="Reset all filters"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
          </div>

          {/* Executive Views */}
          {functionalType === 'STRATEGIC' && (
            <StrategicView
              data={dashboardEngineResult.strategicData}
              revenueLabel={revenueCol || 'Revenue'}
            />
          )}

          {functionalType === 'OPERATIONAL' && (
            <OperationalView
              data={dashboardEngineResult.operationalData}
            />
          )}

          {functionalType === 'ANALYTICAL' && (
            <AnalyticalView
              data={dashboardEngineResult.analyticalData}
            />
          )}

          {functionalType === 'TACTICAL' && (
            <TacticalView
              data={dashboardEngineResult.tacticalData}
            />
          )}
        </>
      )}

      {/* Visual Explainer Modal */}
      <ExplainVisualModal
        isOpen={Boolean(explainData)}
        onClose={() => setExplainData(null)}
        data={explainData}
      />

      {/* Power BI Live Embed & DAX Export Modal */}
      <PowerBIEmbedModal
        isOpen={isPbiEmbedOpen}
        onClose={() => setIsPbiEmbedOpen(false)}
        dataset={dataset}
      />
    </div>
  );
};
