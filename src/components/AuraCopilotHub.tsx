import React, { useEffect, useState } from 'react';
import {
  Bookmark,
  FileText,
  Lightbulb,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { ActiveTab, DatasetState } from '../types';
import { AskDataTab } from './AskDataTab';
import { AutonomousIntelligenceTab } from './AutonomousIntelligenceTab';
import { InsightsTab } from './InsightsTab';
import { ExecutiveReportTab } from './ExecutiveReportTab';
import { MyAnalysisTab } from './MyAnalysisTab';

export type CopilotSubView = 'ask' | 'brief' | 'insights' | 'report' | 'saved';

interface AuraCopilotHubProps {
  dataset: DatasetState;
  initialView?: CopilotSubView;
  onNavigateTab: (tab: ActiveTab) => void;
  onRefreshInsights: () => Promise<void>;
  isAnalyzingAi: boolean;
}

const PRIMARY_TABS: {
  id: Exclude<CopilotSubView, 'saved'>;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'ask', label: 'Ask AURA', icon: MessageSquare },
  { id: 'brief', label: 'Autonomous Brief', icon: Sparkles },
  { id: 'insights', label: 'Insights & Risks', icon: Lightbulb },
  { id: 'report', label: 'Executive Report', icon: FileText },
];

export const AuraCopilotHub: React.FC<AuraCopilotHubProps> = ({
  dataset,
  initialView = 'ask',
  onNavigateTab,
  onRefreshInsights,
  isAnalyzingAi,
}) => {
  const [subView, setSubView] = useState<CopilotSubView>(initialView);

  useEffect(() => {
    setSubView(initialView);
  }, [initialView]);

  return (
    <div className="space-y-5">
      {/* Unified Hub Header */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">AURA Copilot</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Ask questions, inspect deterministic briefings, review risks, and compile executive reports in one workspace.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
              {PRIMARY_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = subView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSubView(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setSubView(subView === 'saved' ? 'ask' : 'saved')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subView === 'saved'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Saved Insights</span>
            </button>
          </div>
        </div>
      </div>

      {/* Active Copilot Module */}
      {subView === 'ask' && <AskDataTab dataset={dataset} />}
      {subView === 'brief' && (
        <AutonomousIntelligenceTab dataset={dataset} onNavigateTab={onNavigateTab} />
      )}
      {subView === 'insights' && (
        <InsightsTab
          dataset={dataset}
          onRefreshInsights={onRefreshInsights}
          isAnalyzing={isAnalyzingAi}
        />
      )}
      {subView === 'report' && <ExecutiveReportTab dataset={dataset} />}
      {subView === 'saved' && (
        <MyAnalysisTab dataset={dataset} onNavigateTab={onNavigateTab} />
      )}
    </div>
  );
};
