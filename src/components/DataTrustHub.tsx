import React, { useEffect, useState } from 'react';
import {
  FileCheck,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { ActiveTab, DatasetState } from '../types';
import { DataQualityTab } from './DataQualityTab';
import { GovernanceTab } from './GovernanceTab';
import { ValidationCenterTab } from './ValidationCenterTab';

export type DataTrustSubView = 'quality' | 'governance' | 'diagnostics';

interface DataTrustHubProps {
  dataset: DatasetState;
  initialView?: DataTrustSubView;
  onDeleteDuplicates?: (mode: 'exact' | 'primaryKey', keyColumn?: string) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
}

export const DataTrustHub: React.FC<DataTrustHubProps> = ({
  dataset,
  initialView = 'quality',
  onDeleteDuplicates,
  onNavigateTab,
}) => {
  const [subView, setSubView] = useState<DataTrustSubView>(initialView);

  useEffect(() => {
    setSubView(initialView);
  }, [initialView]);

  const issueCount = dataset.qualityIssues?.length ?? 0;
  const piiCount = dataset.piiFindings?.length ?? 0;

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Data Trust Center</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Data hygiene audits, duplicate management, schema contracts, and masked PII scanning.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setSubView('quality')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'quality'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Data Quality ({issueCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setSubView('governance')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'governance'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileCheck className="w-3.5 h-3.5" />
                <span>Contracts &amp; PII ({piiCount})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSubView(subView === 'diagnostics' ? 'quality' : 'diagnostics')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subView === 'diagnostics'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="Local pipeline diagnostics (not deployment certification)"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Internal Diagnostics</span>
            </button>
          </div>
        </div>
      </div>

      {subView === 'quality' && (
        <DataQualityTab dataset={dataset} onDeleteDuplicates={onDeleteDuplicates} />
      )}
      {subView === 'governance' && (
        <GovernanceTab dataset={dataset} onNavigateTab={onNavigateTab} />
      )}
      {subView === 'diagnostics' && (
        <div className="space-y-3">
          <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Internal diagnostics run local analytical invariants in this browser session and do not represent server deployment certification.
          </div>
          <ValidationCenterTab dataset={dataset} />
        </div>
      )}
    </div>
  );
};
