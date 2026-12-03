import React from 'react';
import { Sparkles, TrendingUp, AlertTriangle, ShieldCheck, Zap, HelpCircle } from 'lucide-react';
import { AiInsightCardData } from './types';

interface AiInsightsPanelProps {
  insights: AiInsightCardData[];
}

export const AiInsightsPanel: React.FC<AiInsightsPanelProps> = ({ insights }) => {
  if (!insights || insights.length === 0) return null;

  return (
    <div className="bg-white border border-[#e2e1de] p-5 sm:p-6 mb-6 shadow-xs">
      <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#e2e1de]">
        <div className="flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-[#248a3d]" />
          <h3 className="font-serif-cormorant text-xl font-normal text-[#1a1a1a]">
            AURA Autonomous Executive Insights
          </h3>
          <span className="text-[10px] font-mono-space px-2 py-0.5 bg-[#248a3d]/10 text-[#248a3d] border border-[#248a3d] font-bold">
            Deterministic Evidence Grounded
          </span>
        </div>
        <span className="text-xs font-mono-space text-[#1a1a1a]/50">
          Prioritized Driver Analysis
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {insights.map((ins) => {
          const isRisk = ins.category === 'Risk';
          const isPerf = ins.category === 'Performance';
          const isDriver = ins.category === 'Driver';

          return (
            <div
              key={ins.id}
              className={`p-4 border flex flex-col justify-between transition-all ${
                isRisk
                  ? 'border-amber-300 bg-amber-50/40'
                  : isPerf
                  ? 'border-[#1a1a1a] bg-[#f8f7f4]'
                  : 'border-[#e2e1de] bg-white hover:border-[#1a1a1a]/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span
                    className={`text-[9px] font-mono-space font-bold uppercase px-1.5 py-0.2 border ${
                      isRisk
                        ? 'border-amber-600 text-amber-800 bg-amber-100'
                        : isPerf
                        ? 'border-[#1a1a1a] text-[#1a1a1a] bg-white'
                        : 'border-[#248a3d] text-[#248a3d] bg-emerald-50'
                    }`}
                  >
                    {ins.category}
                  </span>
                  <span className="font-mono-space text-xs font-bold text-[#1a1a1a]">
                    {ins.metricImpact}
                  </span>
                </div>

                <h4 className="font-serif-cormorant text-base font-medium text-[#1a1a1a] leading-tight">
                  {ins.title}
                </h4>

                <p className="text-xs text-[#1a1a1a]/70 font-mono-space mt-1.5 leading-relaxed">
                  {ins.summary}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-[#e2e1de]/60 text-[10px] font-mono-space text-[#1a1a1a]/50">
                <span className="font-bold text-[#1a1a1a]/70">Evidence:</span> {ins.evidence}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
