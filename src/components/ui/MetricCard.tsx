import React from 'react';

export interface MetricCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  icon?: React.ReactNode;
}

const DELTA_STYLES = {
  positive: 'text-[#059669] bg-[#ECFDF5] border-[#A7F3D0]',
  negative: 'text-[#DC2626] bg-[#FEF2F2] border-[#FECACA]',
  neutral: 'text-[#475467] bg-[#F2F4F7] border-[#E4E7EC]',
};

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  sublabel,
  delta,
  deltaTone = 'neutral',
  icon,
}) => {
  return (
    <div className="bg-white border border-[#E4E7EC] rounded-xl p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-[#667085] uppercase tracking-wider">{label}</span>
        {icon && <span className="text-[#667085] shrink-0">{icon}</span>}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-bold text-[#111827] tracking-tight aura-tabular">{value}</span>
        {delta && (
          <span
            className={`text-xs font-medium px-2 py-0.5 rounded-md border aura-tabular ${DELTA_STYLES[deltaTone]}`}
          >
            {delta}
          </span>
        )}
      </div>
      {sublabel && <p className="mt-1 text-xs text-[#667085] truncate">{sublabel}</p>}
    </div>
  );
};
