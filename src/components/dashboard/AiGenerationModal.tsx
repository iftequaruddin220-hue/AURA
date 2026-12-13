import React, { useState, useEffect } from 'react';
import { Sparkles, CheckCircle2, Loader2, ShieldCheck, X, AlertCircle } from 'lucide-react';
import { DashboardDefinition } from './types';
import { DatasetState } from '../../types';
import { buildDatasetSemanticProfile } from '../../lib/dashboard/semanticProfile';
import { buildDashboardFacts } from '../../lib/dashboard/dashboardFactEngine';
import {
  DASHBOARD_PRESETS,
  DashboardPresetId,
  DashboardSpec,
  buildDeterministicDashboardSpec,
  dashboardSpecToDefinition,
  validateDashboardSpec,
} from '../../lib/dashboard/spec';
import { postJson } from '../../lib/apiClient';
import { useAuth } from '../../contexts/AuthContext';

interface AiGenerationModalProps {
  isOpen: boolean;
  dataset: DatasetState;
  onClose: () => void;
  onComplete: (dashboard: DashboardDefinition, spec?: DashboardSpec) => void;
}

const STAGES = [
  'Profiling dataset schema & semantics',
  'Computing verified deterministic evidence',
  'Planning dashboard story & visual layout',
  'Validating visual fitness & spec rules',
  'Rendering verified dashboard preview',
] as const;

export const AiGenerationModal: React.FC<AiGenerationModalProps> = ({
  isOpen,
  dataset,
  onClose,
  onComplete,
}) => {
  const { isAuthenticated, getIdToken, activeWorkspaceId } = useAuth();
  const [stageIndex, setStageIndex] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<DashboardPresetId>('EXECUTIVE_BENTO');
  const [customGoal, setCustomGoal] = useState('');
  const [plannerNote, setPlannerNote] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setStageIndex(0);
      setIsGenerating(false);
      setGenerationError(null);
      setPlannerNote(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleStartGeneration = async () => {
    setIsGenerating(true);
    setGenerationError(null);
    setPlannerNote(null);

    try {
      // Stage 1: Profile dataset
      setStageIndex(0);
      const profile = buildDatasetSemanticProfile(dataset);

      // Stage 2: Compute deterministic facts
      setStageIndex(1);
      const factBundle = buildDashboardFacts(dataset.cleanedRows, profile);

      // Stage 3: Plan dashboard spec (real backend AI route when authenticated; explicit deterministic fallback otherwise)
      setStageIndex(2);
      let finalSpec: DashboardSpec | null = null;
      let fallbackNotice: string | null = null;

      const token = isAuthenticated ? await getIdToken() : null;
      if (token) {
        try {
          const primaryColMeta = profile.primaryMeasureCol
            ? profile.columns.find((c) => c.name === profile.primaryMeasureCol)
            : undefined;
          const response = await postJson<{
            spec: DashboardSpec;
            source: 'AI_PLANNED' | 'DETERMINISTIC_FALLBACK';
            fallbackUsed: boolean;
            fallbackReason?: string;
          }>(
            '/api/ai/dashboards/generate',
            {
              workspaceId: activeWorkspaceId || undefined,
              preset: selectedPreset,
              prompt: customGoal.trim() || undefined,
              profile,
              facts: factBundle.facts,
              periodCount: factBundle.periodSeries.length,
              topEntityCount: factBundle.allEntitiesOrdered.length,
              hasNegativePrimaryValues: Boolean(primaryColMeta?.hasNegativeValues),
            },
            {
              token,
              headers: activeWorkspaceId ? { 'X-Workspace-Id': activeWorkspaceId } : undefined,
            }
          );

          // Stage 4: Client-side defense-in-depth validation of returned spec
          setStageIndex(3);
          const validated = validateDashboardSpec(response.spec, profile, factBundle);
          if (validated.valid && validated.spec) {
            finalSpec = validated.spec;
            if (response.fallbackUsed) {
              fallbackNotice =
                response.fallbackReason ||
                'Built with deterministic planner (AI unavailable or rejected by validator).';
            }
          } else {
            fallbackNotice = 'AI plan did not pass local visual-fitness checks; deterministic planner applied.';
          }
        } catch {
          fallbackNotice = 'Built with deterministic planner (AI planner service unavailable).';
        }
      } else {
        fallbackNotice = 'Built with deterministic planner (sign in to enable AI dashboard planning).';
      }

      // Stage 4 fallback if needed
      setStageIndex(3);
      if (!finalSpec) {
        finalSpec = buildDeterministicDashboardSpec(dataset, selectedPreset, {
          profile,
          factBundle,
          fallbackReason: fallbackNotice || undefined,
        });
      }

      // Stage 5: Convert validated spec into DashboardDefinition and render
      setStageIndex(4);
      if (fallbackNotice) {
        setPlannerNote(fallbackNotice);
      }
      const definition = dashboardSpecToDefinition(finalSpec, dataset, profile);
      setStageIndex(STAGES.length);
      onComplete(definition, finalSpec);
      onClose();
    } catch (error) {
      setIsGenerating(false);
      setGenerationError(error instanceof Error ? error.message : 'Dashboard planning failed.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-xl w-full overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-600 text-white flex items-center justify-center">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">AURA Dashboard Planner</h3>
              <p className="text-xs text-slate-500">
                {isAuthenticated
                  ? 'Grounded AI spec planner with deterministic calculation engine'
                  : 'Deterministic dashboard planner (sign in for AI story planning)'}
              </p>
            </div>
          </div>

          {!isGenerating && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 text-xs">
          {!isGenerating ? (
            <div className="space-y-4">
              {generationError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-800 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{generationError}</span>
                </div>
              )}

              <p className="text-slate-600 leading-relaxed">
                Plan a verified dashboard for <strong className="text-slate-900">{dataset.filename}</strong> (
                <span className="tabular-nums">{dataset.cleanedRows.length.toLocaleString()}</span> records,{' '}
                <span className="tabular-nums">{dataset.columnProfiles.length}</span> columns). All numbers are
                computed deterministically by AURA before layout selection.
              </p>

              <div>
                <label className="block text-slate-500 uppercase tracking-wider text-[10px] mb-2 font-semibold">
                  Presentation Preset
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {DASHBOARD_PRESETS.map((preset) => {
                    const active = selectedPreset === preset.id;
                    return (
                      <button
                        type="button"
                        key={preset.id}
                        onClick={() => setSelectedPreset(preset.id)}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          active
                            ? 'border-violet-600 bg-violet-600 text-white'
                            : 'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-slate-400'
                        }`}
                      >
                        <div className="font-semibold text-xs">{preset.label}</div>
                        <div
                          className={`text-[11px] mt-0.5 leading-snug ${
                            active ? 'text-violet-100' : 'text-slate-500'
                          }`}
                        >
                          {preset.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label
                  htmlFor="aura-planner-goal"
                  className="block text-slate-500 uppercase tracking-wider text-[10px] mb-1.5 font-semibold"
                >
                  Analytical Focus (Optional)
                </label>
                <input
                  id="aura-planner-goal"
                  type="text"
                  value={customGoal}
                  onChange={(e) => setCustomGoal(e.target.value)}
                  maxLength={300}
                  placeholder="e.g., Highlight regional concentration and monthly cadence..."
                  className="w-full rounded-xl bg-slate-50 border border-slate-300 px-3 py-2 text-xs text-slate-900 outline-none focus:border-violet-500"
                />
              </div>

              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 flex items-center space-x-2 text-emerald-900">
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
                <span className="text-[11px]">
                  Zero raw dataset rows leave the browser. Every KPI, chart, and insight is validated against computed
                  facts.
                </span>
              </div>

              <div className="pt-2 flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 border border-slate-300 rounded-xl font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleStartGeneration}
                  className="px-5 py-2 bg-violet-600 text-white rounded-xl font-semibold hover:bg-violet-700 flex items-center space-x-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Plan Dashboard</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                <span className="font-semibold text-xs text-slate-900">Planning verified dashboard</span>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {Math.min(stageIndex, STAGES.length)} of {STAGES.length}
                </span>
              </div>

              <div className="space-y-2">
                {STAGES.map((stage, idx) => {
                  const isDone = idx < stageIndex;
                  const isCurrent = idx === stageIndex;
                  return (
                    <div
                      key={stage}
                      className={`flex items-center space-x-2.5 p-2 rounded-xl transition-colors ${
                        isCurrent
                          ? 'bg-violet-50 text-violet-900 font-semibold'
                          : isDone
                          ? 'text-slate-800'
                          : 'text-slate-400'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : isCurrent ? (
                        <Loader2 className="w-4 h-4 text-violet-600 animate-spin shrink-0" />
                      ) : (
                        <div className="w-4 h-4 rounded-full border border-slate-300 shrink-0" />
                      )}
                      <span className="text-xs">{stage}</span>
                    </div>
                  );
                })}
              </div>

              {plannerNote && (
                <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">{plannerNote}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
