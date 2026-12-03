import React from 'react';
import {
  TrendingUp,
  AlertTriangle,
  Lightbulb,
  ArrowRight,
  RefreshCw,
  CheckCircle2,
  FileText,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { DatasetState } from '../types';

interface InsightsTabProps {
  dataset: DatasetState;
  onRefreshInsights: () => Promise<void>;
  isAnalyzing: boolean;
}

export const InsightsTab: React.FC<InsightsTabProps> = ({
  dataset,
  onRefreshInsights,
  isAnalyzing,
}) => {
  const briefing = dataset.briefing;

  return (
    <div className="space-y-6 pb-12">
      {/* Top Banner with Action to Refresh */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-4 border-b border-[#e2e1de]">
          <div>
            <div className="meta text-[#248a3d] mb-1 font-bold">[ Executive Intelligence ]</div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Executive Briefing &amp; Diagnostic Summaries
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-2xl font-mono-space">
              Deterministic metrics are calculated locally. AI narratives are suggestions and should be checked against the displayed evidence before use.
            </p>
          </div>

          <button
            onClick={onRefreshInsights}
            disabled={isAnalyzing}
            className="btn-black shrink-0 self-start md:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isAnalyzing ? 'animate-spin' : ''}`} />
            <span>{isAnalyzing ? 'Synthesizing...' : 'Re-Generate Briefing'}</span>
          </button>
        </div>
      </div>

      {briefing ? (
        <div className="space-y-6">
          {briefing.aiStatus === 'unavailable' && (
            <div role="status" className="border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 font-mono-space">
              AI synthesis is unavailable. Values below are limited to supplied deterministic metrics; no driver or opportunity was inferred.
            </div>
          )}
          {/* Executive Summary Paragraph */}
          <div className="bg-white border border-[#1a1a1a] p-6 sm:p-8">
            <div className="flex items-center space-x-2 pb-3 mb-4 border-b border-[#e2e1de]">
              <FileText className="w-4 h-4 text-[#1a1a1a]" />
              <h3 className="meta text-[#1a1a1a] font-bold">
                Executive Synthesis
              </h3>
            </div>
            <div className="font-serif-cormorant text-xl sm:text-2xl text-[#1a1a1a] leading-relaxed font-normal">
              <ReactMarkdown>{briefing.executiveSummary}</ReactMarkdown>
            </div>
          </div>

          {/* Core Analytical Pillars Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Performance Pillar */}
            <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
              <div className="flex items-center space-x-2 pb-2.5 border-b border-[#e2e1de]">
                <TrendingUp className="w-4 h-4 text-[#248a3d]" />
                <h4 className="meta text-[#1a1a1a] font-bold">
                  01 / Observed Performance (What Happened)
                </h4>
              </div>
              <div className="text-xs sm:text-sm text-[#1a1a1a]/80 leading-relaxed font-sans">
                <ReactMarkdown>{briefing.performance}</ReactMarkdown>
              </div>
            </div>

            {/* Drivers Pillar */}
            <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
              <div className="flex items-center space-x-2 pb-2.5 border-b border-[#e2e1de]">
                <CheckCircle2 className="w-4 h-4 text-[#1a1a1a]" />
                <h4 className="meta text-[#1a1a1a] font-bold">
                  02 / Primary Variance Drivers (Why It Happened)
                </h4>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm text-[#1a1a1a]/80">
                {(briefing.drivers || []).map((driver, idx) => (
                  <li key={idx} className="flex items-start space-x-2.5">
                    <span className="font-mono-space text-[10px] text-[#1a1a1a] font-bold mt-0.5">&bull;</span>
                    <span className="leading-relaxed">{driver}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Strategic Risks Pillar */}
            <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
              <div className="flex items-center space-x-2 pb-2.5 border-b border-[#e2e1de]">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <h4 className="meta text-[#1a1a1a] font-bold">
                  03 / Strategic Risks &amp; Vulnerabilities
                </h4>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm text-[#1a1a1a]/80">
                {(briefing.risks || []).map((risk, idx) => (
                  <li key={idx} className="flex items-start space-x-2.5">
                    <span className="font-mono-space text-[10px] text-rose-600 font-bold mt-0.5">&bull;</span>
                    <span className="leading-relaxed">{risk}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Opportunities Pillar */}
            <div className="bg-white border border-[#e2e1de] p-6 space-y-4">
              <div className="flex items-center space-x-2 pb-2.5 border-b border-[#e2e1de]">
                <Lightbulb className="w-4 h-4 text-amber-700" />
                <h4 className="meta text-[#1a1a1a] font-bold">
                  04 / Commercial &amp; Operational Opportunities
                </h4>
              </div>
              <ul className="space-y-3 text-xs sm:text-sm text-[#1a1a1a]/80">
                {(briefing.opportunities || []).map((opp, idx) => (
                  <li key={idx} className="flex items-start space-x-2.5">
                    <span className="font-mono-space text-[10px] text-amber-700 font-bold mt-0.5">&bull;</span>
                    <span className="leading-relaxed">{opp}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Recommended Next Analytical Steps */}
          <div className="bg-white border border-[#e2e1de] p-6">
            <h4 className="meta text-[#1a1a1a] font-bold mb-4 flex items-center space-x-2">
              <ArrowRight className="w-4 h-4 text-[#1a1a1a]" />
              <span>Prescribed Analytical Deep Dives</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {(briefing.recommendedNextSteps || []).map((step, idx) => (
                <div
                  key={idx}
                  className="bg-[#f8f7f4] border border-[#1a1a1a] p-4 text-xs text-[#1a1a1a] space-y-2"
                >
                  <span className="font-mono-space text-[10px] text-[#1a1a1a] font-bold block uppercase border-b border-[#e2e1de] pb-1">
                    Directive 0{idx + 1}
                  </span>
                  <p className="leading-relaxed">{step}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Assumption Register Section */}
          <div className="bg-white border border-[#e2e1de] p-6">
            <h4 className="meta text-[#1a1a1a] font-bold mb-3 flex items-center space-x-2">
              <HelpCircle className="w-4 h-4 text-[#1a1a1a]/50" />
              <span>Audit Assumption Register</span>
            </h4>
            <div className="space-y-2 text-xs text-[#1a1a1a]/70 font-mono-space">
              {(briefing.assumptionRegister || []).map((assump, idx) => (
                <div key={idx} className="flex items-start space-x-2">
                  <span className="text-[#1a1a1a] font-bold">[A{idx + 1}]</span>
                  <span>{assump}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#e2e1de] p-16 text-center text-xs font-mono-space text-[#1a1a1a]/60">
          <Sparkles className="w-8 h-8 text-[#1a1a1a] mx-auto mb-3 animate-pulse" />
          <p className="font-bold text-[#1a1a1a] text-sm">
            Generating Executive Briefing...
          </p>
          <p className="mt-1">
            Analyzing multi-dimensional metrics and calculating variance drivers.
          </p>
        </div>
      )}
    </div>
  );
};
