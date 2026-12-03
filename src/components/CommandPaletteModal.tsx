import React, { useState, useEffect } from 'react';
import {
  Search,
  Layers,
  TrendingUp,
  AlertTriangle,
  GitPullRequest,
  Database,
  FileText,
  Shield,
  Sliders,
  Table,
  CheckCircle2,
  X,
  CornerDownLeft,
  Sparkles,
  Building,
  Bookmark,
} from 'lucide-react';
import { DatasetState, ActiveTab } from '../types';

interface CommandPaletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tab: ActiveTab) => void;
  dataset: DatasetState;
}

interface CommandItem {
  id: string;
  category: 'NAVIGATION' | 'ACTION' | 'METRIC' | 'ANALYTICS' | 'AUTONOMOUS' | 'GOVERNANCE';
  title: string;
  subtitle: string;
  icon: any;
  action: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  onClose,
  onSelectTab,
  dataset,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        if (isOpen) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const commands: CommandItem[] = [
    {
      id: 'cmd-autonomous',
      category: 'AUTONOMOUS',
      title: 'Autonomous Analysis (Complete Run)',
      subtitle: 'Health Gate, Star Schema, Metrics, Root Cause, Outliers & Forecast',
      icon: Sparkles,
      action: () => {
        onSelectTab('autonomous');
        onClose();
      },
    },
    {
      id: 'cmd-ask',
      category: 'ANALYTICS',
      title: 'Ask AURA (Natural Language Q&A)',
      subtitle: 'Ask questions, get grounded answers with SQL verification and visual chart evidence',
      icon: Sparkles,
      action: () => {
        onSelectTab('ask');
        onClose();
      },
    },
    {
      id: 'cmd-dashboard',
      category: 'NAVIGATION',
      title: 'Executive & Operational Dashboards',
      subtitle: 'Strategic, Commercial, Operational, and Tactical analytical perspectives',
      icon: Layers,
      action: () => {
        onSelectTab('dashboard');
        onClose();
      },
    },
    {
      id: 'cmd-rootcause',
      category: 'ANALYTICS',
      title: 'Explain Why (Root-Cause Variance)',
      subtitle: 'Deterministic variance decomposition, waterfall attribution & primary driver ranking',
      icon: GitPullRequest,
      action: () => {
        onSelectTab('root-cause');
        onClose();
      },
    },
    {
      id: 'cmd-forecast',
      category: 'ANALYTICS',
      title: 'Time-Series Forecasting & Trajectories',
      subtitle: 'Damped Holt trend forecasting with 80%/95% statistical confidence bands',
      icon: TrendingUp,
      action: () => {
        onSelectTab('forecasting');
        onClose();
      },
    },
    {
      id: 'cmd-scenario',
      category: 'ANALYTICS',
      title: 'What-If Scenario Simulation',
      subtitle: 'Stress-test pricing elasticity, operational volume, and cost inflation assumptions',
      icon: Sliders,
      action: () => {
        onSelectTab('scenarios');
        onClose();
      },
    },
    {
      id: 'cmd-anomaly',
      category: 'ANALYTICS',
      title: 'Anomaly & Outlier Center',
      subtitle: 'Z-score and IQR statistical outlier detection with automated alert rules',
      icon: AlertTriangle,
      action: () => {
        onSelectTab('anomalies');
        onClose();
      },
    },
    {
      id: 'cmd-exec',
      category: 'ACTION',
      title: 'Executive Intelligence Briefing',
      subtitle: 'Synthesize C-suite executive briefing, KPI scorecards, and action roadmap',
      icon: FileText,
      action: () => {
        onSelectTab('reports');
        onClose();
      },
    },
    {
      id: 'cmd-dax-sql',
      category: 'ANALYTICS',
      title: 'SQL & DAX Measure Studio',
      subtitle: 'Execute and copy verified ANSI SQL queries and production Power BI DAX measures',
      icon: Table,
      action: () => {
        onSelectTab('dax-sql');
        onClose();
      },
    },
    {
      id: 'cmd-model',
      category: 'NAVIGATION',
      title: 'Kimball Dimensional Data Model',
      subtitle: 'Fact and dimension relationships, grain verification, and schema lineage',
      icon: Table,
      action: () => {
        onSelectTab('model');
        onClose();
      },
    },
    {
      id: 'cmd-metrics',
      category: 'NAVIGATION',
      title: 'Governed Metric Catalog',
      subtitle: 'Formulas, non-additive ratio rules, and live calculated values',
      icon: CheckCircle2,
      action: () => {
        onSelectTab('semantic');
        onClose();
      },
    },
    {
      id: 'cmd-my-analysis',
      category: 'ACTION',
      title: 'My Saved Insights & Pinned Scenarios',
      subtitle: 'Bookmarked insights, saved simulation states, and pinned metrics',
      icon: Bookmark,
      action: () => {
        onSelectTab('my-analysis');
        onClose();
      },
    },
    {
      id: 'cmd-validation',
      category: 'GOVERNANCE',
      title: 'Verification & Quality Test Suite',
      subtitle: 'Golden dataset assertion suites, mathematical invariants, and integrity checks',
      icon: CheckCircle2,
      action: () => {
        onSelectTab('validation');
        onClose();
      },
    },
    {
      id: 'cmd-connectors',
      category: 'ACTION',
      title: 'Data Sources & Scheduled Sync',
      subtitle: 'Warehouse connections, scheduled refresh pipelines, and drift audits',
      icon: Database,
      action: () => {
        onSelectTab('connectors');
        onClose();
      },
    },
  ];

  // Also include dataset metrics dynamically
  if (dataset.semanticMetrics) {
    dataset.semanticMetrics.forEach((m) => {
      commands.push({
        id: `metric-${m.id}`,
        category: 'METRIC',
        title: `Measure: ${m.name}`,
        subtitle: `${m.formula} • ${m.formattedValue || m.calculatedValue}`,
        icon: CheckCircle2,
        action: () => {
          onSelectTab('semantic');
          onClose();
        },
      });
    });
  }

  const filtered = commands.filter(
    (c) =>
      c.title.toLowerCase().includes(query.toLowerCase()) ||
      c.subtitle.toLowerCase().includes(query.toLowerCase()) ||
      c.category.toLowerCase().includes(query.toLowerCase())
  );

  const handleKeyDownModal = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + filtered.length) % Math.max(1, filtered.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[selectedIndex]) {
        filtered[selectedIndex].action();
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="bg-white border-2 border-[#1a1a1a] max-w-xl w-full shadow-2xl overflow-hidden font-mono-space"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDownModal}
      >
        {/* Search Input Bar */}
        <div className="p-4 border-b border-[#1a1a1a] flex items-center space-x-3 bg-[#f8f7f4]">
          <Search className="w-5 h-5 text-[#1a1a1a]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Type a command, metric name, or analysis studio..."
            className="w-full bg-transparent text-sm text-[#1a1a1a] font-bold focus:outline-none"
          />
          <span className="text-[10px] text-[#1a1a1a]/40 bg-white border border-[#e2e1de] px-1.5 py-0.5">
            ESC
          </span>
        </div>

        {/* Results List */}
        <div className="max-h-96 overflow-y-auto divide-y divide-[#e2e1de]">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#1a1a1a]/50">
              No matching commands or measures found.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <div
                  key={item.id}
                  onClick={item.action}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`p-3.5 flex items-center justify-between cursor-pointer transition-colors ${
                    isSelected ? 'bg-[#1a1a1a] text-white' : 'hover:bg-[#f8f7f4] text-[#1a1a1a]'
                  }`}
                >
                  <div className="flex items-center space-x-3 truncate">
                    <Icon className={`w-4 h-4 shrink-0 ${isSelected ? 'text-amber-300' : 'text-[#1a1a1a]/60'}`} />
                    <div className="truncate">
                      <div className="font-bold text-xs truncate flex items-center space-x-2">
                        <span>{item.title}</span>
                        <span className={`text-[9px] px-1 py-0.2 border ${
                          isSelected ? 'border-white/30 text-white/70' : 'border-[#e2e1de] text-[#1a1a1a]/40'
                        }`}>
                          {item.category}
                        </span>
                      </div>
                      <div className={`text-[11px] truncate ${isSelected ? 'text-white/70' : 'text-[#1a1a1a]/60'}`}>
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  {isSelected && (
                    <CornerDownLeft className="w-4 h-4 text-white/60 shrink-0 ml-2" />
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer shortcuts */}
        <div className="p-2.5 bg-[#f8f7f4] border-t border-[#e2e1de] flex items-center justify-between text-[10px] text-[#1a1a1a]/50">
          <div className="flex items-center space-x-3">
            <span>&uarr;&darr; Navigate</span>
            <span>&crarr; Select</span>
            <span>Esc Close</span>
          </div>
          <span className="font-bold text-[#248a3d]">AURA Command Engine</span>
        </div>
      </div>
    </div>
  );
};
