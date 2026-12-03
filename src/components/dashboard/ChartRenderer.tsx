import React from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  CartesianGrid,
} from 'recharts';
import { VisualConfig, CrossFilterState } from './types';
import { computeVisualData, formatSmartNumber } from '../../lib/dashboardVisualEngine';
import { MatrixTableVisual } from './MatrixTableVisual';
import { RawRow } from '../../types';

interface ChartRendererProps {
  config: VisualConfig;
  rows: RawRow[];
  activeCrossFilter: CrossFilterState | null;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string) => void;
  theme?: string;
}

const PALETTE = [
  '#1a1a1a', // Primary ink
  '#248a3d', // Semantic green
  '#2563eb', // Executive cobalt
  '#d97706', // Amber
  '#7c3aed', // Purple
  '#0d9488', // Teal
  '#dc2626', // Crimson
  '#475569', // Slate
];

export const ChartRenderer: React.FC<ChartRendererProps> = ({
  config,
  rows,
  activeCrossFilter,
  onSelectDataPoint,
  onDrillThrough,
  theme,
}) => {
  const { data, activeDimension, activeMetric, hasData } = computeVisualData(rows, config);

  if (!hasData || data.length === 0) {
    return (
      <div className="h-64 flex flex-col items-center justify-center text-center p-6 border border-dashed border-[#e2e1de] bg-[#fcfbf9]">
        <span className="text-xs font-mono-space text-[#1a1a1a]/40">
          No records matching current filter criteria for [{activeDimension} &times; {activeMetric}].
        </span>
      </div>
    );
  }

  // Active filter match for this visual
  const isFilteredOnThisDim =
    activeCrossFilter && activeCrossFilter.dimensionCol.toLowerCase() === activeDimension.toLowerCase();
  const activeValue = isFilteredOnThisDim ? activeCrossFilter.value : undefined;

  // Custom Rich Contextual Tooltip
  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const item = payload[0].payload;
    return (
      <div className="bg-[#1a1a1a] text-white p-3 border border-white/20 shadow-xl text-xs font-mono-space min-w-[180px] z-50">
        <div className="font-bold text-amber-300 pb-1 mb-1.5 border-b border-white/10 flex justify-between">
          <span>{item.name || label}</span>
          {item.sharePct !== undefined && <span>{item.sharePct}%</span>}
        </div>
        <div className="space-y-1 text-white/90">
          <div className="flex justify-between">
            <span className="text-white/60">{activeMetric}:</span>
            <span className="font-bold">{item.formattedValue || formatSmartNumber(item.value)}</span>
          </div>
          {item.secondaryValue !== undefined && (
            <div className="flex justify-between">
              <span className="text-white/60">{config.secondaryMetricCol || 'Secondary'}:</span>
              <span>{item.formattedSecondaryValue || formatSmartNumber(item.secondaryValue)}</span>
            </div>
          )}
          <div className="flex justify-between text-[10px] text-white/50 pt-1 border-t border-white/10">
            <span>Records:</span>
            <span>{item.count}</span>
          </div>
        </div>
        <div className="mt-2 text-[9px] text-[#248a3d] font-bold">
          Click to cross-filter entire dashboard
        </div>
      </div>
    );
  };

  // Table / Matrix View
  if (config.type === 'table') {
    return (
      <MatrixTableVisual
        data={data}
        dimensionLabel={activeDimension}
        metricLabel={activeMetric}
        secondaryMetricLabel={config.secondaryMetricCol}
        onRowClick={(val) => onSelectDataPoint(activeDimension, val, config.id)}
        onDrillThrough={(val) => onDrillThrough(activeDimension, val)}
        activeFilterValue={activeValue}
      />
    );
  }

  // Donut / Pie View
  if (config.type === 'donut') {
    return (
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<CustomTooltip />} />
            {config.showLegend && <Legend wrapperStyle={{ fontSize: '11px', fontFamily: 'monospace' }} />}
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={85}
              paddingAngle={2}
              onClick={(entry: any) => onSelectDataPoint(activeDimension, String(entry?.name || ''), config.id)}
              className="cursor-pointer"
            >
              {data.map((entry, index) => {
                const isSelected = activeValue === entry.name;
                const isDimmed = activeValue && activeValue !== entry.name;
                return (
                  <Cell
                    key={`cell-${index}`}
                    fill={PALETTE[index % PALETTE.length]}
                    opacity={isDimmed ? 0.3 : 1}
                    stroke={isSelected ? '#1a1a1a' : '#ffffff'}
                    strokeWidth={isSelected ? 3 : 1}
                  />
                );
              })}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Horizontal Bar Chart
  if (config.type === 'horizontal-bar') {
    return (
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            layout="vertical"
            data={data}
            margin={{ top: 10, right: 30, left: 40, bottom: 5 }}
            onClick={(e: any) => {
              if (e && e.activePayload && e.activePayload[0]) {
                const p = e.activePayload[0].payload;
                onSelectDataPoint(activeDimension, p.name, config.id);
              }
            }}
          >
            <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10, fill: '#1a1a1a', opacity: 0.6 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 10, fill: '#1a1a1a' }}
              width={80}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="value" className="cursor-pointer">
              {data.map((entry, index) => {
                const isSelected = activeValue === entry.name;
                const isDimmed = activeValue && activeValue !== entry.name;
                return (
                  <Cell
                    key={`bar-${index}`}
                    fill={isSelected ? '#1a1a1a' : '#2b2b2b'}
                    opacity={isDimmed ? 0.25 : 1}
                  />
                );
              })}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Area / Line Chart
  if (config.type === 'area' || config.type === 'line') {
    return (
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          {config.type === 'area' ? (
            <AreaChart
              data={data}
              margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
              onClick={(e: any) => {
                if (e && e.activePayload && e.activePayload[0]) {
                  const p = e.activePayload[0].payload;
                  onSelectDataPoint(activeDimension, p.name, config.id);
                }
              }}
            >
              <defs>
                <linearGradient id={`grad-${config.id}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#1a1a1a" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#1a1a1a" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10, fill: '#1a1a1a', opacity: 0.7 }}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v) => formatSmartNumber(v)}
                tick={{ fontSize: 10, fill: '#1a1a1a', opacity: 0.7 }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="value"
                stroke="#1a1a1a"
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#grad-${config.id})`}
                className="cursor-pointer"
              />
            </AreaChart>
          ) : (
            <LineChart
              data={data}
              margin={{ top: 10, right: 20, left: 0, bottom: 20 }}
              onClick={(e: any) => {
                if (e && e.activePayload && e.activePayload[0]) {
                  const p = e.activePayload[0].payload;
                  onSelectDataPoint(activeDimension, p.name, config.id);
                }
              }}
            >
              <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#1a1a1a' }} />
              <YAxis tickFormatter={(v) => formatSmartNumber(v)} tick={{ fontSize: 10, fill: '#1a1a1a' }} />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="value"
                stroke="#1a1a1a"
                strokeWidth={2.5}
                dot={{ r: 3, fill: '#1a1a1a' }}
                activeDot={{ r: 6 }}
                className="cursor-pointer"
              />
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    );
  }

  // Scatter Plot
  if (config.type === 'scatter') {
    return (
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
            <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
            <XAxis
              type="number"
              dataKey="x"
              name={config.dimensionCol}
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10 }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={config.metricCol}
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10 }}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />
            <Scatter
              name="Transactions"
              data={data}
              fill="#248a3d"
              opacity={0.7}
              className="cursor-pointer"
              onClick={(entry: any) => onSelectDataPoint(activeDimension, entry.name, config.id)}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Default: Column / Vertical Bar Chart
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          margin={{ top: 15, right: 20, left: 0, bottom: 25 }}
          onClick={(e: any) => {
            if (e && e.activePayload && e.activePayload[0]) {
              const p = e.activePayload[0].payload;
              onSelectDataPoint(activeDimension, p.name, config.id);
            }
          }}
        >
          <CartesianGrid strokeDasharray="2 2" stroke="#e2e1de" />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: '#1a1a1a', opacity: 0.8 }}
            interval={0}
            angle={-25}
            textAnchor="end"
          />
          <YAxis
            tickFormatter={(v) => formatSmartNumber(v)}
            tick={{ fontSize: 10, fill: '#1a1a1a', opacity: 0.8 }}
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="value" className="cursor-pointer">
            {data.map((entry, index) => {
              const isSelected = activeValue === entry.name;
              const isDimmed = activeValue && activeValue !== entry.name;
              return (
                <Cell
                  key={`cell-bar-${index}`}
                  fill={isSelected ? '#248a3d' : '#1a1a1a'}
                  opacity={isDimmed ? 0.25 : 1}
                />
              );
            })}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
