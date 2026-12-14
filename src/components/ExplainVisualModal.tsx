import { X, Sparkles, ShieldCheck } from 'lucide-react';
import React from 'react';

export interface VisualExplainerData {
  chartTitle: string;
  metricLabel: string;
  dimensionLabel: string;
  totalVolume: string;
  topContributor: { name: string; sharePct?: number; value: string };
  periodGrowth?: { deltaPct: number | null; direction: 'up' | 'down' | 'flat' };
  anomaliesDetected?: string;
  narrative: string;
}

interface ExplainVisualModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: VisualExplainerData | null;
}

export const ExplainVisualModal: React.FC<ExplainVisualModalProps> = ({ isOpen, onClose, data }) => {
  if (!isOpen || !data) return null;

  return (
    <div className="fixed inset-0 bg-[#1a1a1a]/60 backdrop-blur-[2px] z-50 flex items-center justify-center p-4">
      <div className="bg-white border-2 border-[#1a1a1a] w-full max-w-2xl shadow-2xl overflow-hidden animate-in fade-in zoom-in duration-150">
        {/* Header */}
        <div className="p-6 border-b border-[#e2e1de] flex items-center justify-between bg-[#f8f7f4]">
          <div className="flex items-center space-x-2">
            <Sparkles className="w-5 h-5 text-[#1a1a1a]" />
            <div>
              <div className="meta text-[#248a3d] font-bold">[ Deterministic Evidence Engine ]</div>
              <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] tracking-tight">
                Explain Visual &mdash; {data.chartTitle}
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 border border-[#1a1a1a] hover:bg-[#1a1a1a] hover:text-white text-[#1a1a1a] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Key Facts Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 bg-[#f8f7f4] border border-[#e2e1de] p-4">
            <div>
              <span className="meta text-[#1a1a1a]/50 block">Aggregate Metric</span>
              <span className="font-mono-space text-base font-bold text-[#1a1a1a] mt-0.5 block truncate">
                {data.totalVolume}
              </span>
              <span className="meta text-[#1a1a1a]/40">{data.metricLabel}</span>
            </div>

            <div>
              <span className="meta text-[#1a1a1a]/50 block">Top Contributor</span>
              <span className="font-mono-space text-base font-bold text-[#1a1a1a] mt-0.5 block truncate">
                {data.topContributor.name}
              </span>
              <span className="meta text-[#248a3d] font-semibold">
                {data.topContributor.sharePct !== undefined ? `${data.topContributor.sharePct}% of total` : data.topContributor.value}
              </span>
            </div>

            <div>
              <span className="meta text-[#1a1a1a]/50 block">Period Movement</span>
              <span
                className={`font-mono-space text-base font-bold mt-0.5 block ${
                  data.periodGrowth?.direction === 'up'
                    ? 'text-[#248a3d]'
                    : data.periodGrowth?.direction === 'down'
                    ? 'text-rose-700'
                    : 'text-[#1a1a1a]'
                }`}
              >
                {data.periodGrowth
                  ? data.periodGrowth.deltaPct !== null && Number.isFinite(data.periodGrowth.deltaPct)
                    ? `${data.periodGrowth.deltaPct >= 0 ? '+' : ''}${data.periodGrowth.deltaPct}%`
                    : 'N/A (0 baseline)'
                  : 'Stable'}
              </span>
              <span className="meta text-[#1a1a1a]/40">Variance trend</span>
            </div>

            <div>
              <span className="meta text-[#1a1a1a]/50 block">Audit Level</span>
              <div className="flex items-center space-x-1 mt-1 text-[#248a3d] font-mono-space text-xs font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Calculated from current data</span>
              </div>
                <span className="meta text-[#1a1a1a]/40">Check against source data</span>
            </div>
          </div>

          {/* Narrative Commentary */}
          <div className="space-y-3">
            <h4 className="meta text-[#1a1a1a] font-bold pb-2 border-b border-[#e2e1de]">
              Autonomous Analytical Diagnosis
            </h4>
            <div className="text-xs sm:text-sm text-[#1a1a1a]/85 leading-relaxed font-sans bg-white border border-[#e2e1de] p-4">
              {data.narrative}
            </div>
          </div>

          {/* Anomalies Note if any */}
          {data.anomaliesDetected && (
            <div className="bg-amber-50 border border-amber-300 p-3.5 text-xs text-amber-900 font-mono-space">
              <span className="font-bold uppercase tracking-wider block mb-1">[ Variance Note ]</span>
              {data.anomaliesDetected}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-[#f8f7f4] border-t border-[#e2e1de] flex items-center justify-between">
          <span className="meta text-[#1a1a1a]/50">
            Grounding: Vectorized column aggregations &bull; Star Schema Fact_Transactions
          </span>
          <button onClick={onClose} className="btn-black !py-1.5 !px-4">
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
