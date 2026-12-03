import React from 'react';
import { X, ShieldCheck, Printer, ArrowLeft } from 'lucide-react';
import { DashboardDefinition, CrossFilterState } from './types';
import { KpiCardGrid } from './KpiCardGrid';
import { ChartRenderer } from './ChartRenderer';
import { RawRow } from '../../types';

interface PresentationModeViewProps {
  dashboard: DashboardDefinition;
  rows: RawRow[];
  onExit: () => void;
  activeCrossFilter: CrossFilterState | null;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string, metricCol?: string) => void;
}

export const PresentationModeView: React.FC<PresentationModeViewProps> = ({
  dashboard,
  rows,
  onExit,
  activeCrossFilter,
  onSelectDataPoint,
  onDrillThrough,
}) => {
  return (
    <div className="bg-[#f8f7f4] min-h-screen p-6 sm:p-10 text-[#1a1a1a] animate-in fade-in">
      {/* Presentation Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 mb-8 border-b-2 border-[#1a1a1a]">
        <div>
          <div className="flex items-center space-x-2 mb-1">
            <span className="text-[10px] font-mono-space font-bold uppercase tracking-wider bg-[#1a1a1a] text-white px-2 py-0.5">
              Executive Briefing Mode
            </span>
            <span className="text-xs font-mono-space text-[#1a1a1a]/60">
              Source: {dashboard.datasetFilename} ({rows.length.toLocaleString()} records)
            </span>
          </div>
          <h1 className="font-serif-cormorant text-4xl sm:text-5xl font-normal text-[#1a1a1a] tracking-tight">
            {dashboard.name}
          </h1>
          <p className="text-xs font-mono-space text-[#1a1a1a]/60 mt-1 max-w-3xl">
            {dashboard.description}
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => window.print()}
            className="px-3 py-1.5 border border-[#1a1a1a] bg-white text-xs font-mono-space font-bold hover:bg-[#f8f7f4] flex items-center space-x-1.5 transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>

          <button
            onClick={onExit}
            className="px-4 py-1.5 bg-[#1a1a1a] text-white text-xs font-mono-space font-bold hover:bg-black flex items-center space-x-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Exit Executive Mode</span>
          </button>
        </div>
      </div>

      {/* KPI Scorecard Hero */}
      <div className="mb-8">
        <KpiCardGrid
          kpiMetrics={dashboard.kpiMetrics}
          rows={rows}
          dateCol={dashboard.dateCol}
          currencySymbol={dashboard.currencySymbol}
          theme={dashboard.theme}
        />
      </div>

      {/* Executive Narrative Insights */}
      {dashboard.insights && dashboard.insights.length > 0 && (
        <div className="bg-white border border-[#1a1a1a] p-6 mb-8 shadow-xs">
          <h3 className="font-serif-cormorant text-xl font-bold text-[#1a1a1a] mb-3 pb-2 border-b border-[#e2e1de]">
            Executive Briefing Summary &amp; Key Drivers
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-mono-space text-xs">
            {dashboard.insights.slice(0, 3).map((ins: any) => (
              <div key={ins.id} className="border-l-2 border-[#1a1a1a] pl-3">
                <div className="text-[10px] uppercase text-[#1a1a1a]/50 font-bold mb-0.5">
                  {ins.category} &bull; {ins.metricImpact}
                </div>
                <div className="font-bold text-[#1a1a1a] mb-1">{ins.title}</div>
                <p className="text-[#1a1a1a]/70 leading-relaxed">{ins.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Visuals Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {dashboard.visuals.map((visual, idx) => (
          <div key={`${visual.id || 'vis'}-${idx}`} className="bg-white border border-[#e2e1de] p-6 shadow-xs">
            <div className="mb-4 pb-2 border-b border-[#e2e1de]">
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">
                {visual.title}
              </h3>
              {visual.subtitle && (
                <p className="text-xs font-mono-space text-[#1a1a1a]/55 mt-0.5">
                  {visual.subtitle}
                </p>
              )}
            </div>
            <div className="h-72">
              <ChartRenderer
                config={visual}
                rows={rows}
                theme={dashboard.theme}
                activeCrossFilter={activeCrossFilter}
                onSelectDataPoint={onSelectDataPoint}
                onDrillThrough={onDrillThrough}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Footer Audit */}
      <div className="mt-12 pt-4 border-t border-[#e2e1de] flex items-center justify-between text-xs font-mono-space text-[#1a1a1a]/50">
        <div className="flex items-center space-x-1.5">
          <ShieldCheck className="w-4 h-4 text-[#248a3d]" />
          <span>AURA Autonomous Unified Reporting &amp; Analytics &bull; Verified Deterministic Model</span>
        </div>
        <span>Generated: {new Date().toLocaleDateString()}</span>
      </div>
    </div>
  );
};
