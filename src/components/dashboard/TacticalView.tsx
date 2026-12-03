import React from 'react';
import { Layers, TrendingDown, TrendingUp } from 'lucide-react';
import { TacticalDashboardData } from '../../lib/dashboardEngine';

interface TacticalViewProps {
  data: TacticalDashboardData;
}

export const TacticalView: React.FC<TacticalViewProps> = ({ data }) => (
  <div className="space-y-6">
    <div className="bg-white border border-[#e2e1de] p-6">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 bg-[#1a1a1a] text-white flex items-center justify-center shrink-0"><Layers className="w-6 h-6" /></div>
        <div>
          <div className="meta text-[#248a3d] font-bold">[ Dataset Breakdown ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">Category Totals &amp; Period Comparisons</h3>
          <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1 max-w-2xl">Targets, owners, and project milestones require a connected planning system and are not inferred from transactions.</p>
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="bg-white border border-[#e2e1de] p-6">
        <div className="mb-4 pb-3 border-b border-[#e2e1de]">
          <div className="meta text-[#248a3d] font-bold">[ Observed Values ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">Largest categories</h3>
        </div>
        {data.categoryVolumes.length ? (
          <div className="space-y-3">
            {data.categoryVolumes.map((item) => (
              <div key={item.category}>
                <div className="flex justify-between gap-3 text-xs font-mono-space mb-1"><span className="truncate">{item.category}</span><span>{item.value.toLocaleString()} ({item.sharePct}%)</span></div>
                <div className="h-1.5 bg-[#e2e1de]"><div className="h-full bg-[#1a1a1a]" style={{ width: `${Math.min(100, item.sharePct)}%` }} /></div>
              </div>
            ))}
          </div>
        ) : <EmptyState message="No category values are available." />}
      </section>

      <section className="bg-white border border-[#e2e1de] p-6">
        <div className="mb-4 pb-3 border-b border-[#e2e1de]">
          <div className="meta text-[#248a3d] font-bold">[ Calendar Comparison ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">Adjacent period changes</h3>
        </div>
        {data.periodChanges.length ? (
          <div className="space-y-3">
            {data.periodChanges.map((item) => (
              <div key={item.metric} className="p-3 border border-[#e2e1de] bg-[#fcfbf9]">
                <div className="text-xs font-mono-space font-bold">{item.metric}</div>
                <div className="flex items-end justify-between gap-3 mt-2">
                  <div className="text-[11px] font-mono-space text-[#1a1a1a]/60">{item.priorPeriod} → {item.currentPeriod}</div>
                  <div className={`text-sm font-mono-space font-bold flex items-center ${item.favorable ? 'text-[#248a3d]' : 'text-rose-700'}`}>
                    {item.deltaPct >= 0 ? <TrendingUp className="w-3.5 h-3.5 mr-1" /> : <TrendingDown className="w-3.5 h-3.5 mr-1" />}
                    {item.deltaPct >= 0 ? '+' : ''}{item.deltaPct}%
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : <EmptyState message="No adjacent calendar periods are available for comparison." />}
      </section>
    </div>
  </div>
);

const EmptyState: React.FC<{ message: string }> = ({ message }) => (
  <div className="min-h-28 flex items-center justify-center border border-dashed border-[#e2e1de] p-4 text-center text-xs font-mono-space text-[#1a1a1a]/50">{message}</div>
);
