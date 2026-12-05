import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  GitBranch,
  Sliders,
  TrendingUp,
} from 'lucide-react';
import { DatasetState } from '../types';
import { RootCauseTab } from './RootCauseTab';
import { AnomalyCenterTab } from './AnomalyCenterTab';
import { ForecastingTab } from './ForecastingTab';
import { ScenarioStudioTab } from './ScenarioStudioTab';

export type AnalysisLabSubView = 'root-cause' | 'anomalies' | 'forecasting' | 'scenarios';

interface AnalysisLabHubProps {
  dataset: DatasetState;
  initialView?: AnalysisLabSubView;
}

const LAB_TABS: {
  id: AnalysisLabSubView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'root-cause', label: 'Root Cause', icon: GitBranch },
  { id: 'anomalies', label: 'Anomalies', icon: AlertTriangle },
  { id: 'forecasting', label: 'Forecasting', icon: TrendingUp },
  { id: 'scenarios', label: 'What-If Scenarios', icon: Sliders },
];

export const AnalysisLabHub: React.FC<AnalysisLabHubProps> = ({
  dataset,
  initialView = 'root-cause',
}) => {
  const [subView, setSubView] = useState<AnalysisLabSubView>(initialView);

  useEffect(() => {
    setSubView(initialView);
  }, [initialView]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Analysis Lab</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Reconciled variance decomposition, statistical anomaly alerts, Holt-trend forecasts, and scenario modeling.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
            {LAB_TABS.map((tab) => {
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
        </div>
      </div>

      {subView === 'root-cause' && <RootCauseTab dataset={dataset} />}
      {subView === 'anomalies' && <AnomalyCenterTab dataset={dataset} />}
      {subView === 'forecasting' && <ForecastingTab dataset={dataset} />}
      {subView === 'scenarios' && <ScenarioStudioTab dataset={dataset} />}
    </div>
  );
};
