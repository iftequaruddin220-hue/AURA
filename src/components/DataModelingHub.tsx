import React, { useEffect, useState } from 'react';
import {
  Code2,
  Layers,
  Target,
} from 'lucide-react';
import { DatasetState, SemanticMetric } from '../types';
import { DataModelTab } from './DataModelTab';
import { SemanticMetricsTab } from './SemanticMetricsTab';
import { DaxSqlStudioTab } from './DaxSqlStudioTab';

export type DataModelingSubView = 'model' | 'metrics' | 'dax-sql';

interface DataModelingHubProps {
  dataset: DatasetState;
  initialView?: DataModelingSubView;
  onUpdateMetrics: (updated: SemanticMetric[]) => void;
}

export const DataModelingHub: React.FC<DataModelingHubProps> = ({
  dataset,
  initialView = 'model',
  onUpdateMetrics,
}) => {
  const [subView, setSubView] = useState<DataModelingSubView>(initialView);

  useEffect(() => {
    setSubView(initialView);
  }, [initialView]);

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-[0_1px_4px_rgba(15,23,42,0.03)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">Data Modeling</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Inferred star schema structure, relationship cardinality, and governed semantic metric definitions.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setSubView('model')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'model'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Semantic Model</span>
              </button>

              <button
                type="button"
                onClick={() => setSubView('metrics')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  subView === 'metrics'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Metrics Catalog ({dataset.semanticMetrics?.length ?? 0})</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setSubView(subView === 'dax-sql' ? 'model' : 'dax-sql')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                subView === 'dax-sql'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
              title="Advanced developer utility for unexecuted SQL and DAX code drafts"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Advanced: SQL &amp; DAX Drafts</span>
            </button>
          </div>
        </div>
      </div>

      {subView === 'model' && (
        <DataModelTab model={dataset.model} domainName={dataset.domain.inferredDomain} />
      )}
      {subView === 'metrics' && (
        <SemanticMetricsTab dataset={dataset} onUpdateMetrics={onUpdateMetrics} />
      )}
      {subView === 'dax-sql' && (
        <div className="space-y-3">
          <div className="px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
            Advanced developer utility: generated SQL and DAX expressions are unexecuted drafts for external BI tools and should be validated in your target warehouse.
          </div>
          <DaxSqlStudioTab dataset={dataset} />
        </div>
      )}
    </div>
  );
};
