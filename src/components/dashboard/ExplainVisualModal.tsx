import React from 'react';
import { Sparkles, X, ShieldCheck, CheckCircle, BarChart2, Calculator, Info } from 'lucide-react';
import { VisualConfig } from './types';
import { computeVisualData, formatSmartNumber } from '../../lib/dashboardVisualEngine';
import { RawRow } from '../../types';

interface ExplainVisualModalProps {
  config: VisualConfig | null;
  rows: RawRow[];
  onClose: () => void;
}

export const ExplainVisualModal: React.FC<ExplainVisualModalProps> = ({
  config,
  rows,
  onClose,
}) => {
  if (!config) return null;

  const { data, activeDimension, activeMetric, hasData } = computeVisualData(rows, config);

  if (!hasData || data.length === 0) {
    return (
      <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs">
        <div className="bg-white border-2 border-[#1a1a1a] p-6 max-w-md w-full font-mono-space text-xs">
          <p>No active records to explain for this visual.</p>
          <button onClick={onClose} className="mt-4 px-3 py-1 bg-[#1a1a1a] text-white cursor-pointer">
            Close
          </button>
        </div>
      </div>
    );
  }

  // Statistical calculations over grouped visual slice
  const isAdditive = config.aggregation === 'SUM' || config.aggregation === 'COUNT';
  const hasNegative = data.some((d) => d.value < 0);
  const totalSum = data.reduce((s, d) => s + d.value, 0);
  const canComputeShare = isAdditive && !hasNegative && totalSum > 0;
  const avgVal = totalSum / (data.length || 1);
  const top1 = data[0];
  const top2 = data[1];
  const top3 = data[2];

  const top3Sum = (top1?.value || 0) + (top2?.value || 0) + (top3?.value || 0);
  const top3Share = canComputeShare ? ((top3Sum / totalSum) * 100).toFixed(1) : null;

  // Sample standard deviation (n - 1) across groups
  const sampleVariance =
    data.length > 1 ? data.reduce((s, d) => s + Math.pow(d.value - avgVal, 2), 0) / (data.length - 1) : 0;
  const stdDev = Math.sqrt(sampleVariance);
  const outliers = data.length > 2 && stdDev > 0 ? data.filter((d) => d.value > avgVal + 1.8 * stdDev) : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white border-2 border-[#1a1a1a] shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="p-5 border-b border-[#e2e1de] bg-[#f8f7f4] flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-[#1a1a1a] text-white">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[10px] font-mono-space font-bold uppercase bg-[#248a3d]/10 text-[#248a3d] px-2 py-0.5 border border-[#248a3d]">
                  Autonomous Driver Breakdown
                </span>
                <span className="text-xs font-mono-space text-[#1a1a1a]/50">
                  {data.length} Dimensional Slices
                </span>
              </div>
              <h2 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">
                Explaining: <span className="font-bold">{config.title}</span>
              </h2>
            </div>
          </div>

          <button onClick={onClose} className="p-1.5 hover:bg-[#eae8e3] text-[#1a1a1a] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs font-mono-space">
          {/* Executive Summary */}
          <div className="p-4 bg-[#f8f7f4] border-l-4 border-[#1a1a1a]">
            <h4 className="font-serif-cormorant text-base font-bold text-[#1a1a1a] mb-1">
              Deterministic Synthesis
            </h4>
            <p className="text-[#1a1a1a]/80 leading-relaxed">
              Evaluating {activeMetric} across {data.length} distinct {activeDimension} segments reveals{' '}
              {isAdditive ? 'a total of ' : 'a group aggregate of '}
              <strong className="text-[#1a1a1a]">{formatSmartNumber(totalSum, true)}</strong>, averaging{' '}
              <strong>{formatSmartNumber(avgVal, true)}</strong> per segment.
              {top3Share !== null && (
                <>
                  {' '}
                  The distribution exhibits {Number(top3Share) > 65 ? 'high concentration' : 'balanced diversification'} with
                  the top 3 segments accounting for <strong>{top3Share}%</strong> of total volume.
                </>
              )}
            </p>
          </div>

          {/* Key Drivers */}
          <div>
            <h4 className="font-bold uppercase tracking-wider text-[#1a1a1a]/60 text-[10px] mb-3">
              Leading Segments
            </h4>
            <div className="space-y-2">
              {data.slice(0, 4).map((d, i) => {
                const pct = d.sharePct !== undefined
                  ? String(d.sharePct)
                  : canComputeShare
                  ? ((d.value / totalSum) * 100).toFixed(1)
                  : null;
                return (
                  <div
                    key={d.name}
                    className="flex items-center justify-between p-3 border border-[#e2e1de] bg-white hover:border-[#1a1a1a]/40"
                  >
                    <div className="flex items-center space-x-3">
                      <span className="w-5 h-5 flex items-center justify-center bg-[#1a1a1a] text-white font-bold text-[10px]">
                        {i + 1}
                      </span>
                      <span className="font-bold text-[#1a1a1a]">{d.name}</span>
                    </div>

                    <div className="flex items-center space-x-4">
                      <span className="font-bold">{d.formattedValue || formatSmartNumber(d.value)}</span>
                      {pct !== null && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-[#f8f7f4] border border-[#e2e1de] font-mono-space">
                          {pct}% of total
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Statistical Outliers / Anomalies */}
          {outliers.length > 0 && (
            <div className="p-4 border border-amber-300 bg-amber-50/40">
              <div className="flex items-center space-x-2 text-amber-900 font-bold mb-1">
                <Info className="w-4 h-4 text-amber-700" />
                <span>Statistical Outlier Alert</span>
              </div>
              <p className="text-amber-800 leading-relaxed">
                Segment <strong className="font-bold">{outliers[0].name}</strong> ({formatSmartNumber(outliers[0].value, true)}) deviates by more than 1.8 sample standard deviations from the cohort mean ({formatSmartNumber(avgVal, true)}). Statistical dispersion is descriptive and does not establish causation.
              </p>
            </div>
          )}

          {/* Verification Audit */}
          <div className="p-3 border border-[#248a3d]/30 bg-emerald-50/30 flex items-start space-x-2.5">
            <ShieldCheck className="w-4 h-4 text-[#248a3d] mt-0.5 shrink-0" />
            <div className="text-[11px] text-emerald-900 leading-normal">
              <span className="font-bold">Calculated Mathematically:</span> Aggregated from {rows.length.toLocaleString()} active records using {config.aggregation}({config.metricCol}) grouped by {config.dimensionCol}. Calculations match the source dataset without estimation.
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[#e2e1de] bg-[#f8f7f4] flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-[#1a1a1a] text-white font-mono-space text-xs font-bold hover:bg-black cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
