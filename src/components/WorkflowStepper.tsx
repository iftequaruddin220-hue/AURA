import React from 'react';
import { ActiveTab } from '../types';

interface WorkflowStepperProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  domainName: string;
  cleanedCount: number;
}

export const WorkflowStepper: React.FC<WorkflowStepperProps> = ({
  activeTab,
  onSelectTab,
}) => {
  const steps: { id: ActiveTab; label: string; num: string; badge?: string }[] = [
    { id: 'overview', label: 'Home', num: '01' },
    { id: 'autonomous', label: 'Autonomous Analyst', num: '02', badge: 'Auto' },
    { id: 'ask', label: 'Ask AURA', num: '03', badge: 'Q&A' },
    { id: 'dashboard', label: 'Dashboard', num: '04' },
    { id: 'data', label: 'Data & Profiling', num: '05' },
    { id: 'quality', label: 'Quality Audit', num: '06' },
    { id: 'model', label: 'Data Model', num: '07' },
    { id: 'semantic', label: 'Metrics', num: '08' },
    { id: 'root-cause', label: 'Explain Why', num: '09', badge: 'RCA' },
    { id: 'anomalies', label: 'Anomalies', num: '10' },
    { id: 'forecasting', label: 'Forecasting', num: '11' },
    { id: 'scenarios', label: 'What-If Simulation', num: '12' },
    { id: 'dax-sql', label: 'SQL / DAX', num: '13' },
    { id: 'reports', label: 'Executive Brief', num: '14' },
    { id: 'my-analysis', label: 'My Saved Insights', num: '15' },
    { id: 'connectors', label: 'Data Sources', num: '16' },
    { id: 'governance', label: 'Verification & QA', num: '17' },
    { id: 'administration', label: 'Admin & Access', num: '18' },
  ];

  return (
    <nav className="bg-white border-b border-[#e2e1de] px-4 sm:px-8 lg:px-10 overflow-x-auto no-scrollbar select-none">
      <div className="flex items-center space-x-4 sm:space-x-6 min-w-max">
        {steps.map((step) => {
          const isActive = activeTab === step.id;
          return (
            <button
              key={step.id}
              onClick={() => onSelectTab(step.id)}
              className={`py-3.5 text-xs tracking-wide transition-all border-b-2 cursor-pointer font-medium uppercase font-mono-space flex items-center space-x-1.5 ${
                isActive
                  ? 'text-[#1a1a1a] border-[#1a1a1a] font-bold opacity-100'
                  : 'text-[#1a1a1a]/50 hover:text-[#1a1a1a] border-transparent opacity-60 hover:opacity-100'
              }`}
            >
              <span className={`text-[10px] ${isActive ? 'text-[#248a3d]' : 'text-[#1a1a1a]/40'}`}>
                {step.num}
              </span>
              <span>{step.label}</span>
              {step.badge && (
                <span className={`text-[9px] px-1 py-0.2 rounded-xs border font-normal ${
                  isActive
                    ? 'bg-[#1a1a1a] text-white border-[#1a1a1a]'
                    : 'bg-[#f4f2ee] text-[#1a1a1a]/50 border-[#e2e1de]'
                }`}>
                  {step.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
