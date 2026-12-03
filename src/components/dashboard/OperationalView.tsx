import React from 'react';
import { Activity, CalendarDays, Layers, AlertCircle } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { OperationalDashboardData } from '../../lib/dashboardEngine';

interface OperationalViewProps {
  data: OperationalDashboardData;
}

export const OperationalView: React.FC<OperationalViewProps> = ({ data }) => (
  <div className="space-y-6">
    <div className="bg-white border border-[#e2e1de] p-6">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 bg-[#1a1a1a] text-white flex items-center justify-center shrink-0">
          <Activity className="w-6 h-6" />
        </div>
        <div>
          <div className="meta text-[#248a3d] font-bold">[ Dataset Activity ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a] mt-0.5">Observed Records &amp; Period Coverage</h3>
          <p className="text-xs text-[#1a1a1a]/60 font-mono-space mt-1 max-w-2xl">
            This view summarizes the uploaded dataset. It does not monitor a live queue or calculate service levels.
          </p>
        </div>
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
      <MetricCard icon={<Layers className="w-4 h-4" />} label="ROWS IN DATASET" value={data.totalRows.toLocaleString()} detail="Uploaded rows, including duplicates" />
      <MetricCard icon={<CalendarDays className="w-4 h-4" />} label="OBSERVED MONTHS" value={data.dateColumn ? data.datedPeriods.toLocaleString() : '—'} detail={data.dateColumn ? `Parsed from ${data.dateColumn}` : 'No date column mapped'} />
      <MetricCard icon={<Layers className="w-4 h-4" />} label="STATUS VALUES" value={data.statusColumn ? data.statusBreakdown.reduce((sum, row) => sum + row.count, 0).toLocaleString() : '—'} detail={data.statusColumn ? `Observed in ${data.statusColumn}` : 'No status field detected'} />
      <MetricCard icon={<AlertCircle className="w-4 h-4" />} label="NEGATIVE PROFIT ROWS" value={data.profitColumn ? data.negativeProfitRows.toLocaleString() : '—'} detail={data.profitColumn ? `Observed in ${data.profitColumn}; validate source meaning` : 'No profit field mapped'} />
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <section className="bg-white border border-[#e2e1de] p-6 lg:col-span-2">
        <div className="mb-5 pb-3 border-b border-[#e2e1de]">
          <div className="meta text-[#248a3d] font-bold">[ Calendar Aggregation ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">Rows by observed month</h3>
          <p className="text-xs text-[#1a1a1a]/50 font-mono-space mt-0.5">Months without records are omitted. No resolution or backlog estimates are added.</p>
        </div>
        {data.operationalTimeline.length ? (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.operationalTimeline} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
                <XAxis dataKey="timestamp" stroke="#1a1a1a" fontSize={10} />
                <YAxis stroke="#1a1a1a" fontSize={10} allowDecimals={false} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', borderColor: '#1a1a1a', borderRadius: 0, fontSize: 11 }} />
                <Bar dataKey="volume" name="Rows" fill="#1a1a1a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyState message="No parseable date column is available for a calendar chart." />
        )}
      </section>

      <section className="bg-white border border-[#e2e1de] p-6">
        <div className="mb-4 pb-3 border-b border-[#e2e1de]">
          <div className="meta text-[#248a3d] font-bold">[ Source Categories ]</div>
          <h3 className="font-serif-cormorant text-2xl font-normal text-[#1a1a1a]">Observed status values</h3>
        </div>
        {data.statusBreakdown.length ? (
          <div className="space-y-3">
            {data.statusBreakdown.map((item) => (
              <div key={item.name}>
                <div className="flex justify-between gap-3 text-xs font-mono-space mb-1">
                  <span className="truncate">{item.name}</span><span>{item.count.toLocaleString()} ({item.pct}%)</span>
                </div>
                <div className="h-1.5 bg-[#e2e1de]"><div className="h-full" style={{ width: `${item.pct}%`, backgroundColor: item.color }} /></div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState message="No status, stage, or state values were detected." />
        )}
      </section>
    </div>
  </div>
);

const MetricCard: React.FC<{ icon: React.ReactNode; label: string; value: string; detail: string }> = ({ icon, label, value, detail }) => (
  <div className="bg-white border border-[#e2e1de] p-6 border-t-2 border-t-[#1a1a1a]">
    <div className="flex items-center justify-between"><span className="meta text-[#1a1a1a]/60">{label}</span><span className="text-[#248a3d]">{icon}</span></div>
    <div className="font-mono-space text-3xl sm:text-4xl font-light text-[#1a1a1a] mt-2 mb-1">{value}</div>
    <div className="text-[10px] font-mono-space text-[#1a1a1a]/50">{detail}</div>
  </div>
);

const EmptyState: React.FC<{ message: string }> = ({ message }) => (
  <div className="min-h-24 flex items-center justify-center border border-dashed border-[#e2e1de] p-4 text-center text-xs font-mono-space text-[#1a1a1a]/50">{message}</div>
);
