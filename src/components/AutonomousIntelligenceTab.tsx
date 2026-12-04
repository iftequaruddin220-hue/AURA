import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  Activity,
  ArrowRight,
  Clock,
  Layers,
  FileText,
  HelpCircle,
  Maximize2,
  X,
  Play,
  Check,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Bookmark,
} from 'lucide-react';
import {
  DatasetState,
  ActiveTab,
  AutonomousInsight,
  DataTrustScore,
  AnalysisPlan,
  AutonomousAnalysisRun,
  CanonicalAnalysisEvidence,
  CausalityClassification,
} from '../types';
import {
  calculateDataTrustScore,
  generateAnalysisPlan,
  runAutonomousAnalysis,
} from '../lib/autonomousOrchestrator';
import { useAuth } from '../contexts/AuthContext';
import { createSavedInsight } from '../lib/savedInsightsClient';

interface AutonomousIntelligenceTabProps {
  dataset: DatasetState;
  onNavigateTab: (tab: ActiveTab, context?: any) => void;
}

export const AutonomousIntelligenceTab: React.FC<AutonomousIntelligenceTabProps> = ({
  dataset,
  onNavigateTab,
}) => {
  const { isAuthenticated, activeWorkspaceId, getIdToken } = useAuth();
  const [isRunning, setIsRunning] = useState(false);
  const [savedInsightIds, setSavedInsightIds] = useState<Record<string, boolean>>({});
  const [bookmarkFeedback, setBookmarkFeedback] = useState<string | null>(null);
  const [activeStageMessage, setActiveStageMessage] = useState<string>('');
  const [progressPct, setProgressPct] = useState<number>(0);

  const [trustScore, setTrustScore] = useState<DataTrustScore>(() => calculateDataTrustScore(dataset));
  const [plan, setPlan] = useState<AnalysisPlan>(() => generateAnalysisPlan(dataset));
  const [analysisRun, setAnalysisRun] = useState<AutonomousAnalysisRun | null>(null);

  const [selectedEvidence, setSelectedEvidence] = useState<{
    title: string;
    evidence: CanonicalAnalysisEvidence;
    causalityBadge: CausalityClassification;
    causalityEvidence: string;
    calculation: string;
  } | null>(null);

  const [showPlanDetails, setShowPlanDetails] = useState(false);
  const [showTrustBreakdown, setShowTrustBreakdown] = useState(false);
  const [filterType, setFilterType] = useState<string>('ALL');

  // Recalculate plan & score on dataset update
  useEffect(() => {
    setTrustScore(calculateDataTrustScore(dataset));
    setPlan(generateAnalysisPlan(dataset));
  }, [dataset]);

  const handleRunAnalysis = async () => {
    setIsRunning(true);
    setProgressPct(5);
    setActiveStageMessage('Initializing autonomous analytical pipeline...');

    try {
      const run = await runAutonomousAnalysis(dataset, (stageId, pct, message) => {
        setProgressPct(pct);
        setActiveStageMessage(message);
      });
      setAnalysisRun(run);
      setTrustScore(run.trustScore);
      setPlan(run.plan);
    } catch (err) {
      console.error('Autonomous analysis failed:', err);
    } finally {
      setIsRunning(false);
    }
  };

  const getCausalityBadgeColor = (badge: CausalityClassification) => {
    switch (badge) {
      case 'Causal':
        return 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]';
      case 'Contributing':
        return 'bg-blue-50 text-blue-800 border-blue-300';
      case 'Correlated':
        return 'bg-purple-50 text-purple-800 border-purple-300';
      case 'Inferred':
        return 'bg-amber-50 text-amber-800 border-amber-300';
      case 'Observed':
      default:
        return 'bg-[#f8f7f4] text-[#1a1a1a] border-[#1a1a1a]';
    }
  };

  const filteredInsights = (analysisRun?.insights || []).filter((ins) => {
    if (filterType === 'ALL') return true;
    return ins.type === filterType;
  });

  return (
    <div className="space-y-6 pb-12">
      {/* TOP HERO: Autonomous Intelligence Orchestrator */}
      <div className="bg-white border border-[#e2e1de] p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-[#e2e1de]">
          <div>
            <div className="flex items-center space-x-2 text-[#248a3d] font-bold text-xs font-mono-space mb-1.5">
              <Sparkles className="w-4 h-4 text-[#248a3d]" />
              <span>[ Autonomous Senior Data Analyst &bull; End-to-End Orchestrator ]</span>
            </div>
            <h2 className="font-serif-cormorant text-3xl sm:text-4xl font-normal text-[#1a1a1a] tracking-tight">
              Autonomous Intelligence &amp; Executive Findings
            </h2>
            <p className="text-xs text-[#1a1a1a]/60 mt-1 max-w-3xl font-mono-space">
              Continuous end-to-end analytical pipeline: Data Health Gate &rarr; Star Schema &rarr; Governed Metrics &rarr; Deterministic Variance Decomposition &rarr; Outlier Isolation &rarr; Damped Forecasting &rarr; AI Grounding Firewall.
            </p>
          </div>

          {/* Action Hub */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setShowPlanDetails(!showPlanDetails)}
              className="btn-outline text-xs flex items-center space-x-1.5"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Analysis Plan</span>
              {showPlanDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={handleRunAnalysis}
              disabled={isRunning}
              className={`text-xs px-5 py-2.5 font-bold flex items-center space-x-2 transition-all ${
                isRunning
                  ? 'bg-[#1a1a1a]/40 text-white cursor-not-allowed'
                  : 'bg-[#1a1a1a] text-white hover:bg-black cursor-pointer shadow-md'
              }`}
            >
              {isRunning ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyzing Dataset ({progressPct}%)...</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>Analyze Everything</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* PIPELINE PROGRESS BAR (When Running) */}
        {isRunning && (
          <div className="mt-4 p-4 bg-[#f8f7f4] border border-[#1a1a1a] space-y-2">
            <div className="flex items-center justify-between text-xs font-mono-space">
              <span className="font-bold text-[#1a1a1a] flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-[#248a3d] animate-ping" />
                <span>{activeStageMessage}</span>
              </span>
              <span className="font-bold text-[#248a3d]">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-[#e2e1de] overflow-hidden">
              <div
                className="h-full bg-[#248a3d] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* METRICS ROW: Data Trust Gate & Dataset Specs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
          {/* Card 1: Data Trust Score (Phase 4) */}
          <div
            onClick={() => setShowTrustBreakdown(!showTrustBreakdown)}
            className="p-4 bg-[#f8f7f4] border border-[#1a1a1a] cursor-pointer hover:bg-white transition-colors group"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase tracking-wider font-bold">
                Data Trust Score
              </span>
              <ShieldCheck className="w-4 h-4 text-[#248a3d]" />
            </div>
            <div className="flex items-baseline space-x-2 mt-1">
              <span className="font-serif-cormorant text-3xl font-bold text-[#1a1a1a]">
                {trustScore.overallScore}
              </span>
              <span className="text-xs font-mono-space text-[#1a1a1a]/50">/ 100</span>
              <span
                className={`tag text-[10px] ml-auto ${
                  trustScore.healthGate === 'READY'
                    ? 'bg-[#248a3d]/10 text-[#248a3d] border-[#248a3d]'
                    : trustScore.healthGate === 'READY_WITH_WARNINGS'
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-red-50 text-red-800 border-red-300'
                }`}
              >
                {trustScore.healthGate.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-[11px] text-[#1a1a1a]/70 font-mono-space mt-1 group-hover:text-[#248a3d]">
              Click to view 8-factor evaluation &rarr;
            </p>
          </div>

          {/* Card 2: Primary Grain & Inferred Domain */}
          <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase tracking-wider font-bold">
                Domain &amp; Grain
              </span>
              <Layers className="w-4 h-4 text-[#1a1a1a]/40" />
            </div>
            <div className="font-bold text-sm text-[#1a1a1a] font-mono-space mt-1 truncate">
              {plan.detectedDomain}
            </div>
            <p className="text-[11px] text-[#1a1a1a]/60 font-mono-space mt-0.5 truncate">
              Grain: {plan.primaryGrain}
            </p>
          </div>

          {/* Card 3: Ingestion Dimensions & Measures */}
          <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase tracking-wider font-bold">
                Verified Schema
              </span>
              <Activity className="w-4 h-4 text-[#1a1a1a]/40" />
            </div>
            <div className="font-bold text-sm text-[#1a1a1a] font-mono-space mt-1">
              {dataset.cleanedRows.length.toLocaleString()} rows &bull; {dataset.columnProfiles.length} cols
            </div>
            <p className="text-[11px] text-[#1a1a1a]/60 font-mono-space mt-0.5 truncate">
              {plan.importantMeasures.length} measures &bull; {plan.importantDimensions.length} dims
            </p>
          </div>

          {/* Card 4: Historical Execution */}
          <div className="p-4 bg-[#f8f7f4] border border-[#e2e1de]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono-space text-[#1a1a1a]/60 uppercase tracking-wider font-bold">
                Latest Pipeline Run
              </span>
              <Clock className="w-4 h-4 text-[#1a1a1a]/40" />
            </div>
            <div className="font-bold text-sm text-[#1a1a1a] font-mono-space mt-1">
              {analysisRun ? `${analysisRun.durationMs}ms duration` : 'Not Executed Yet'}
            </div>
            <p className="text-[11px] text-[#1a1a1a]/60 font-mono-space mt-0.5">
              {analysisRun ? `${analysisRun.insights.length} validated insights` : 'Click "Analyze Everything" above'}
            </p>
          </div>
        </div>

        {/* EXPANDABLE 1: Data Trust Breakdown Drawer (Phase 4) */}
        {showTrustBreakdown && (
          <div className="mt-4 p-5 bg-[#fcfbf9] border border-[#1a1a1a] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <h4 className="font-mono-space font-bold text-xs text-[#1a1a1a] uppercase tracking-wider">
                  8-Factor Data Trust Score Audit
                </h4>
                <p className="text-[11px] text-[#1a1a1a]/60 font-mono-space">
                  Mathematically grounded quality weighting. Score must exceed 60 to clear the Health Gate.
                </p>
              </div>
              <button
                onClick={() => setShowTrustBreakdown(false)}
                className="text-xs font-mono-space text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                Close &times;
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              {Object.entries(trustScore.breakdown).map(([key, comp]) => (
                <div key={key} className="bg-white border border-[#e2e1de] p-3 text-xs font-mono-space">
                  <div className="flex justify-between font-bold text-[#1a1a1a] capitalize">
                    <span>{key.replace(/([A-Z])/g, ' $1')}</span>
                    <span className="text-[#248a3d]">{comp.score}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#f4f2ee] mt-1.5 mb-1">
                    <div
                      className="h-full bg-[#248a3d]"
                      style={{ width: `${comp.score}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-[#1a1a1a]/60 leading-tight">
                    {comp.details}
                  </p>
                </div>
              ))}
            </div>

            {trustScore.warnings.length > 0 && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-xs font-mono-space text-amber-900 space-y-1">
                <div className="font-bold flex items-center space-x-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                  <span>Quality Warnings Flagged:</span>
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-800">
                  {trustScore.warnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* EXPANDABLE 2: Analysis Plan Drawer (Phase 2) */}
        {showPlanDetails && (
          <div className="mt-4 p-5 bg-[#fcfbf9] border border-[#1a1a1a] space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div>
                <h4 className="font-mono-space font-bold text-xs text-[#1a1a1a] uppercase tracking-wider">
                  Autonomous Execution Blueprint (Analysis Plan)
                </h4>
                <p className="text-[11px] text-[#1a1a1a]/60 font-mono-space">
                  Transparent lifecycle stages with explicit conditions and skip rationales.
                </p>
              </div>
              <button
                onClick={() => setShowPlanDetails(false)}
                className="text-xs font-mono-space text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                Close &times;
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {plan.stages.map((stage) => (
                <div
                  key={stage.id}
                  className={`p-3 border text-xs font-mono-space ${
                    stage.status === 'COMPLETED'
                      ? 'bg-white border-[#248a3d]'
                      : stage.status === 'SKIPPED'
                      ? 'bg-[#f4f2ee] border-[#e2e1de] opacity-75'
                      : 'bg-white border-[#1a1a1a]'
                  }`}
                >
                  <div className="flex items-center justify-between pb-1.5 border-b border-[#e2e1de]">
                    <span className="font-bold text-[#1a1a1a]">{stage.name}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 font-bold ${
                        stage.status === 'COMPLETED'
                          ? 'bg-[#248a3d]/10 text-[#248a3d]'
                          : stage.status === 'SKIPPED'
                          ? 'bg-[#1a1a1a]/10 text-[#1a1a1a]/60'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {stage.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#1a1a1a]/70 mt-1.5 leading-snug">
                    {stage.details}
                  </p>
                  {stage.skipReason && (
                    <p className="text-[10px] text-amber-800 bg-amber-50 p-1 mt-1.5 border border-amber-200">
                      <strong>Skipped:</strong> {stage.skipReason}
                    </p>
                  )}
                  {stage.durationMs !== undefined && (
                    <span className="block text-[10px] text-[#1a1a1a]/40 mt-1">
                      Executed in {stage.durationMs}ms
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* FILTER BUTTONS & INSIGHTS GRID */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-[#e2e1de]">
          <div className="flex items-center space-x-2 text-xs font-mono-space">
            <span className="font-bold text-[#1a1a1a]">Filter Insights:</span>
            {['ALL', 'Trend', 'Driver', 'Anomaly', 'Forecast', 'Opportunity', 'Risk'].map((t) => (
              <button
                key={t}
                onClick={() => setFilterType(t)}
                className={`px-2.5 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                  filterType === t
                    ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                    : 'bg-white text-[#1a1a1a]/70 border-[#e2e1de] hover:border-[#1a1a1a]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="text-xs font-mono-space text-[#1a1a1a]/60">
            Showing {filteredInsights.length} finding(s)
          </div>
        </div>

        {/* IF NOT EXECUTED YET */}
        {!analysisRun && (
          <div className="p-12 text-center bg-white border border-[#e2e1de] space-y-4">
            <Sparkles className="w-12 h-12 text-[#248a3d] mx-auto opacity-75" />
            <h3 className="font-serif-cormorant text-2xl text-[#1a1a1a]">
              Awaiting Autonomous Orchestration
            </h3>
            <p className="text-xs font-mono-space text-[#1a1a1a]/60 max-w-xl mx-auto">
              Click &ldquo;Analyze Everything&rdquo; above to execute the automated 12-stage analytical lifecycle, calculate deterministic drivers, isolate statistical outliers, and produce grounded executive intelligence.
            </p>
            <button
              onClick={handleRunAnalysis}
              className="btn-black text-xs inline-flex items-center space-x-2"
            >
              <Play className="w-3.5 h-3.5 fill-white" />
              <span>Launch Autonomous Pipeline</span>
            </button>
          </div>
        )}

        {/* FINDINGS CARDS (Phase 50) */}
        {analysisRun && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredInsights.map((insight) => (
              <div
                key={insight.id}
                className="bg-white border border-[#1a1a1a] p-5 flex flex-col justify-between space-y-4 hover:shadow-sm transition-shadow"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="tag text-[10px] bg-[#f8f7f4] border-[#1a1a1a] font-bold">
                      {insight.type}
                    </span>

                    {/* Phase 11: Causality Guardrail Badge */}
                    <div className="flex items-center space-x-1.5">
                      <span
                        className={`tag text-[10px] font-bold ${getCausalityBadgeColor(
                          insight.causalityClassification
                        )}`}
                        title={insight.causalityEvidence}
                      >
                        {insight.causalityClassification}
                      </span>
                      {insight.confidence > 0 && (
                        <span className="text-[10px] font-mono-space text-[#1a1a1a]/50">
                          {insight.confidence}% Confidence
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="font-serif-cormorant text-xl font-bold text-[#1a1a1a] leading-snug">
                    {insight.title}
                  </h3>

                  <p className="text-xs font-mono-space text-[#1a1a1a]/80 leading-relaxed">
                    {insight.narrative}
                  </p>
                </div>

                {/* Card Footer: Evidence Trigger + Action Surface (Phase 42) */}
                <div className="pt-3 border-t border-[#e2e1de] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-space">
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() =>
                        setSelectedEvidence({
                          title: insight.title,
                          evidence: insight.evidence,
                          causalityBadge: insight.causalityClassification,
                          causalityEvidence: insight.causalityEvidence,
                          calculation: insight.calculation,
                        })
                      }
                      className="text-[#248a3d] hover:underline font-bold flex items-center space-x-1"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Show Evidence &rarr;</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const token = isAuthenticated ? await getIdToken() : null;
                        const res = await createSavedInsight(
                          {
                            workspaceId: activeWorkspaceId,
                            datasetId: dataset.id || dataset.filename,
                            title: insight.title,
                            type: 'INSIGHT',
                            preview: insight.narrative,
                            targetTab: 'autonomous',
                            payload: { insightId: insight.id },
                          },
                          { isAuthenticated, token }
                        );
                        if (res.ok) {
                          setSavedInsightIds((prev) => ({ ...prev, [insight.id]: true }));
                          setBookmarkFeedback(
                            res.source === 'POSTGRESQL'
                              ? 'Saved insight to workspace database.'
                              : 'Saved insight locally on this device.'
                          );
                        } else {
                          setBookmarkFeedback(res.error || 'Could not save insight.');
                        }
                      }}
                      className={`p-1 cursor-pointer flex items-center space-x-1 ${
                        savedInsightIds[insight.id]
                          ? 'text-[#248a3d] font-bold'
                          : 'text-[#1a1a1a]/60 hover:text-[#1a1a1a]'
                      }`}
                      title={
                        savedInsightIds[insight.id]
                          ? 'Saved to Saved Views'
                          : 'Pin to Saved Views'
                      }
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      {savedInsightIds[insight.id] && <span className="text-[10px]">Saved</span>}
                    </button>
                    {bookmarkFeedback && savedInsightIds[insight.id] && (
                      <span className="text-[10px] text-[#248a3d]">{bookmarkFeedback}</span>
                    )}
                  </div>

                  {/* Actions to jump to studios (Phase 42) */}
                  <div className="flex items-center space-x-2">
                    {insight.actionLinks.map((link, idx) => (
                      <button
                        key={idx}
                        onClick={() => onNavigateTab(link.tab, link.payload)}
                        className="btn-outline text-[11px] py-1 px-2.5 flex items-center space-x-1"
                      >
                        <span>{link.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* MODAL: Insight Evidence Inspector (Phase 20 & 21) */}
      {selectedEvidence && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-[#1a1a1a] max-w-2xl w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#e2e1de]">
              <div className="flex items-center space-x-2">
                <FileText className="w-4 h-4 text-[#248a3d]" />
                <h3 className="font-mono-space font-bold text-sm text-[#1a1a1a]">
                  Ground-Truth Analytical Evidence Ledger
                </h3>
              </div>
              <button
                onClick={() => setSelectedEvidence(null)}
                className="text-[#1a1a1a]/60 hover:text-[#1a1a1a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs font-mono-space">
              <div>
                <span className="text-[#1a1a1a]/50 block font-bold">Insight Finding:</span>
                <span className="font-bold text-sm text-[#1a1a1a]">{selectedEvidence.title}</span>
              </div>

              {/* Causality Guardrail Details (Phase 11) */}
              <div className="p-3 bg-[#f8f7f4] border border-[#1a1a1a] space-y-1">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-[#1a1a1a]">Causality Classification:</span>
                  <span className={`tag text-[10px] font-bold ${getCausalityBadgeColor(selectedEvidence.causalityBadge)}`}>
                    {selectedEvidence.causalityBadge}
                  </span>
                </div>
                <p className="text-[11px] text-[#1a1a1a]/70">
                  {selectedEvidence.causalityEvidence}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="p-2 border border-[#e2e1de] bg-[#fcfbf9]">
                  <span className="text-[#1a1a1a]/50 block text-[10px]">Source Dataset:</span>
                  <span className="font-bold text-[#1a1a1a]">{selectedEvidence.evidence.sourceDataset}</span>
                </div>
                <div className="p-2 border border-[#e2e1de] bg-[#fcfbf9]">
                  <span className="text-[#1a1a1a]/50 block text-[10px]">Evaluated Rows:</span>
                  <span className="font-bold text-[#1a1a1a]">
                    {selectedEvidence.evidence.rowCount.toLocaleString()} records
                  </span>
                </div>
              </div>

              <div>
                <span className="text-[#1a1a1a]/50 block font-bold mb-1">Referenced Schema Tables &amp; Columns:</span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedEvidence.evidence.tables.map((t, idx) => (
                    <span key={idx} className="tag text-[10px] bg-blue-50 text-blue-800 border-blue-200">
                      Table: {t}
                    </span>
                  ))}
                  {selectedEvidence.evidence.columns.map((c, idx) => (
                    <span key={idx} className="tag text-[10px] bg-[#f4f2ee] text-[#1a1a1a] border-[#e2e1de]">
                      Col: {c}
                    </span>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[#1a1a1a]/50 block font-bold mb-1">Canonical Calculation Steps:</span>
                <ul className="list-disc list-inside space-y-1 p-3 bg-[#f8f7f4] border border-[#e2e1de]">
                  {selectedEvidence.evidence.calculationSteps.map((step, idx) => (
                    <li key={idx} className="text-[#1a1a1a]">
                      {step}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <span className="text-[#1a1a1a]/50 block font-bold mb-1">Deterministic Formula:</span>
                <pre className="p-2.5 bg-[#1a1a1a] text-white text-[11px] font-mono-space overflow-x-auto">
                  {selectedEvidence.evidence.metricFormula}
                </pre>
              </div>

              <div className="flex justify-end pt-3 border-t border-[#e2e1de]">
                <button
                  onClick={() => setSelectedEvidence(null)}
                  className="btn-black text-xs"
                >
                  Close Ledger
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
