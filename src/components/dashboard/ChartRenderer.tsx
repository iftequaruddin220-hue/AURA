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
  LabelList,
} from 'recharts';
import { VisualConfig, CrossFilterState } from './types';
import { computeVisualData, formatSmartNumber } from '../../lib/dashboardVisualEngine';
import { MatrixTableVisual } from './MatrixTableVisual';
import { RawRow } from '../../types';
import {
  AURA_CHART_COLORS,
  AURA_CHART_LEGEND_STYLE,
  AURA_CHART_PALETTE,
} from '../charts/chartTheme';

interface ChartRendererProps {
  config: VisualConfig;
  rows: RawRow[];
  activeCrossFilter: CrossFilterState | null;
  onSelectDataPoint: (dimensionCol: string, value: string, sourceVisualId: string) => void;
  onDrillThrough: (dimensionCol: string, value: string, metricCol?: string) => void;
  theme?: string;
}

const LIGHT_PALETTE = [...AURA_CHART_PALETTE];

const DARK_PALETTE = [
  '#A99AF5',
  '#59C6D2',
  '#61A1E8',
  '#58C7AD',
  '#E7B65B',
  '#9786E8',
  '#E58AA0',
  '#AAB4C2',
];

function getChartThemeTokens(theme?: string) {
  const isDark = theme === 'executive-navy' || theme === 'midnight-modern';
  return {
    isDark,
    palette: isDark ? DARK_PALETTE : LIGHT_PALETTE,
    primaryStroke: isDark ? '#A99AF5' : AURA_CHART_COLORS.primary,
    primaryBar: isDark ? '#A99AF5' : AURA_CHART_COLORS.primary,
    secondaryBar: isDark ? '#61A1E8' : AURA_CHART_COLORS.blue,
    accentSelected: isDark ? '#58C7AD' : AURA_CHART_COLORS.teal,
    gridStroke: isDark ? '#334155' : AURA_CHART_COLORS.grid,
    tickFill: isDark ? '#CBD5E1' : AURA_CHART_COLORS.axis,
    labelFill: isDark ? '#E2E8F0' : '#344054',
    emptyBox: isDark
      ? 'border-[#334155] bg-[#0f172a] text-slate-400'
      : 'border-slate-200 bg-slate-50/70 text-slate-500',
  };
}

export const ChartRenderer: React.FC<ChartRendererProps> = ({
  config,
  rows,
  activeCrossFilter,
  onSelectDataPoint,
  onDrillThrough,
  theme = 'aura-light',
}) => {
  const { data, activeDimension, activeMetric, totalValue, hasData, seriesKeys } = computeVisualData(rows, config);
  const tokens = getChartThemeTokens(theme);

  if (!hasData || data.length === 0) {
    return (
      <div className={`h-64 flex flex-col items-center justify-center text-center p-6 border border-dashed ${tokens.emptyBox}`}>
        <span className="text-xs font-mono-space">
          No records matching current filter criteria for [{activeDimension} &times; {activeMetric}].
        </span>
      </div>
    );
  }

  const normalizedActiveDim = activeDimension.trim().toLocaleLowerCase('en');
  const isFilteredOnThisDim =
    activeCrossFilter &&
    activeCrossFilter.dimensionCol.trim().toLocaleLowerCase('en') === normalizedActiveDim;
  const activeValue = isFilteredOnThisDim
    ? activeCrossFilter.value.trim().toLocaleLowerCase('en')
    : undefined;

  const isPointSelected = (name: string) =>
    activeValue !== undefined && name.trim().toLocaleLowerCase('en') === activeValue;

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (!active || !payload || !payload.length) return null;
    const item = payload[0].payload;
    const isScatter = config.type === 'scatter';
    return (
      <div className={`min-w-[180px] rounded-xl border p-3 text-xs shadow-xl ${tokens.isDark ? 'border-slate-700 bg-slate-950 text-white' : 'border-slate-200 bg-white text-slate-900'}`}>
        <div className={`mb-1.5 flex justify-between gap-3 border-b pb-1 font-semibold ${tokens.isDark ? 'border-white/10 text-violet-200' : 'border-slate-100 text-slate-900'}`}>
          <span>{item.name || label}</span>
          {item.sharePct !== undefined && <span>{item.sharePct}%</span>}
        </div>
        <div className={tokens.isDark ? "space-y-1 text-white/90" : "space-y-1 text-slate-700"}>
          {isScatter ? (
            <>
              <div className="flex justify-between gap-3">
                <span className={tokens.isDark ? "text-slate-400" : "text-slate-500"}>{config.dimensionCol} (X):</span>
                <span className="font-bold">{item.formattedSecondaryValue ?? formatSmartNumber(item.x)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className={tokens.isDark ? "text-slate-400" : "text-slate-500"}>{activeMetric} (Y):</span>
                <span className="font-bold">{item.formattedValue ?? formatSmartNumber(item.y)}</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between gap-3">
                <span className={tokens.isDark ? "text-slate-400" : "text-slate-500"}>{activeMetric}:</span>
                <span className="font-bold">{item.formattedValue || formatSmartNumber(item.value)}</span>
              </div>
              {item.secondaryValue !== undefined && (
                <div className="flex justify-between gap-3">
                  <span className={tokens.isDark ? "text-slate-400" : "text-slate-500"}>{config.secondaryMetricCol || 'Secondary'}:</span>
                  <span>{item.formattedSecondaryValue || formatSmartNumber(item.secondaryValue)}</span>
                </div>
              )}
            </>
          )}
          <div className={`flex justify-between border-t pt-1 text-[10px] ${tokens.isDark ? "border-white/10 text-slate-400" : "border-slate-100 text-slate-500"}`}>
            <span>Records:</span>
            <span>{item.count}</span>
          </div>
        </div>
        <div className="mt-2 text-[10px] font-semibold text-emerald-600">
          {isScatter
            ? item.categoryCol && item.categoryValue
              ? `Click to filter by ${item.categoryCol} = "${item.categoryValue}"`
              : 'Click to inspect matching record'
            : config.type === 'histogram'
            ? 'Frequency distribution bin'
            : 'Click to cross-filter dashboard'}
        </div>
      </div>
    );
  };

  // KPI Single-Card Visual
  if (config.type === 'kpi') {
    const formattedTotal = formatSmartNumber(
      totalValue,
      Boolean(config.currencySymbol),
      false,
      1,
      config.currencySymbol || ''
    );
    return (
      <div className="h-64 flex flex-col items-center justify-center text-center p-6">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500 mb-2">
          {activeMetric} ({config.aggregation})
        </span>
        <div className="text-5xl font-bold tracking-tight text-slate-900 tabular-nums">
          {formattedTotal}
        </div>
        <span className="text-xs text-slate-500 mt-3 tabular-nums">
          Across {data.length.toLocaleString()} {activeDimension} groups ({rows.length.toLocaleString()} records)
        </span>
      </div>
    );
  }

  // Deterministic Analytical Insight Card
  if (config.type === 'ai-insight') {
    const topItem = data[0];
    const secondItem = data[1];
    const formattedTotal = formatSmartNumber(
      totalValue,
      Boolean(config.currencySymbol),
      false,
      1,
      config.currencySymbol || ''
    );
    return (
      <div className="min-h-64 flex flex-col justify-between p-5 bg-slate-50/70 rounded-xl border border-slate-200/80">
        <div className="space-y-3">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500">
            <span>Verified Summary · {config.aggregation}({activeMetric})</span>
            <span className="tabular-nums">{rows.length.toLocaleString()} records</span>
          </div>

          <p className="text-sm text-slate-800 leading-relaxed">
            {topItem ? (
              <>
                <span className="font-semibold text-slate-900">{topItem.name}</span> leads{' '}
                <span className="font-medium">{activeDimension}</span> at{' '}
                <span className="font-semibold text-violet-700 tabular-nums">{topItem.formattedValue}</span>
                {topItem.sharePct !== undefined ? (
                  <> ({topItem.sharePct}% of total)</>
                ) : null}
                {secondItem ? (
                  <>
                    , ahead of <span className="font-medium">{secondItem.name}</span> at{' '}
                    <span className="tabular-nums">{secondItem.formattedValue}</span>.
                  </>
                ) : (
                  '.'
                )}
              </>
            ) : (
              <>Evaluated {formattedTotal} across active records.</>
            )}
          </p>

          {config.rationale && (
            <p className="text-xs text-slate-500 leading-relaxed">{config.rationale}</p>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-4 mt-4 border-t border-slate-200/80 text-xs">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Aggregate</div>
            <div className="font-bold text-slate-900 tabular-nums mt-0.5">{formattedTotal}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Groups</div>
            <div className="font-bold text-slate-900 tabular-nums mt-0.5">{data.length}</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Top Share</div>
            <div className="font-bold text-slate-900 tabular-nums mt-0.5">
              {topItem?.sharePct !== undefined ? `${topItem.sharePct}%` : '—'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Table / Matrix View
  if (config.type === 'table') {
    return (
      <MatrixTableVisual
        data={data}
        dimensionLabel={activeDimension}
        metricLabel={activeMetric}
        secondaryMetricLabel={config.secondaryMetricCol}
        onRowClick={(val) => onSelectDataPoint(activeDimension, val, config.id)}
        onDrillThrough={(val) => onDrillThrough(activeDimension, val, config.metricCol)}
        activeFilterValue={isFilteredOnThisDim ? activeCrossFilter?.value : undefined}
      />
    );
  }

  // Donut / Pie View
  if (config.type === 'donut') {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip content={<CustomTooltip />} />
            {config.showLegend && <Legend wrapperStyle={tokens.isDark ? { ...AURA_CHART_LEGEND_STYLE, color: '#CBD5E1' } : AURA_CHART_LEGEND_STYLE} />}
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={82}
              paddingAngle={2}
              label={
                config.showDataLabels
                  ? (entry: any) =>
                      entry?.sharePct !== undefined && entry.sharePct >= 4
                        ? `${String(entry.name).slice(0, 12)} ${entry.sharePct}%`
                        : ''
                  : false
              }
              labelLine={config.showDataLabels}
              onClick={(entry: any) => {
                const sliceName = String(entry?.name || '');
                if (sliceName && !sliceName.startsWith('Other (')) {
                  onSelectDataPoint(activeDimension, sliceName, config.id);
                }
              }}
              className="cursor-pointer"
            >
              {data.map((entry, index) => {
                const isSelected = isPointSelected(entry.name);
                const isDimmed = activeValue !== undefined && !isSelected;
                return (
                  <Cell
                    key={`cell-${index}`}
                    fill={tokens.palette[index % tokens.palette.length]}
                    opacity={isDimmed ? 0.3 : 1}
                    stroke={isSelected ? tokens.primaryStroke : '#ffffff'}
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

  // Stacked Bar Chart
  if (config.type === 'stacked-bar' && seriesKeys && seriesKeys.length > 0) {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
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
            <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 10, fill: tokens.tickFill }}
              interval={0}
              angle={-20}
              textAnchor="end"
            />
            <YAxis
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10, fill: tokens.tickFill }}
            />
            <Tooltip content={<CustomTooltip />} />
            {config.showLegend && <Legend wrapperStyle={tokens.isDark ? { ...AURA_CHART_LEGEND_STYLE, color: '#CBD5E1' } : AURA_CHART_LEGEND_STYLE} />}
            {seriesKeys.map((sKey, idx) => (
              <Bar
                key={sKey}
                dataKey={sKey}
                stackId="stack"
                fill={tokens.palette[idx % tokens.palette.length]}
                className="cursor-pointer"
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Histogram
  if (config.type === 'histogram') {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 15, right: 20, left: 0, bottom: 25 }} barCategoryGap={2}>
            <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
            <XAxis
              dataKey="name"
              tick={{ fontSize: 9, fill: tokens.tickFill }}
              interval={0}
              angle={-25}
              textAnchor="end"
            />
            <YAxis tick={{ fontSize: 10, fill: tokens.tickFill }} />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="value" fill={tokens.primaryBar} radius={[4, 4, 0, 0]}>
              {config.showDataLabels && (
                <LabelList
                  dataKey="formattedValue"
                  position="top"
                  style={{ fontSize: 10, fill: tokens.labelFill, fontWeight: 600 }}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Horizontal Bar Chart
  if (config.type === 'horizontal-bar') {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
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
            <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} horizontal={false} />
            <XAxis
              type="number"
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10, fill: tokens.tickFill, opacity: 0.7 }}
            />
            <YAxis
              type="category"
              dataKey="name"
              tick={{ fontSize: 10, fill: tokens.tickFill }}
              width={80}
            />
            <Tooltip content={<CustomTooltip />} />
            <Bar dataKey="value" className="cursor-pointer" radius={[0, 4, 4, 0]}>
              {data.map((entry, index) => {
                const isSelected = isPointSelected(entry.name);
                const isDimmed = activeValue !== undefined && !isSelected;
                return (
                  <Cell
                    key={`bar-${index}`}
                    fill={isSelected ? tokens.accentSelected : tokens.secondaryBar}
                    opacity={isDimmed ? 0.25 : 1}
                  />
                );
              })}
              {config.showDataLabels && (
                <LabelList
                  dataKey="formattedValue"
                  position="right"
                  style={{ fontSize: 10, fill: tokens.labelFill, fontWeight: 600 }}
                />
              )}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Area / Line Chart
  if (config.type === 'area' || config.type === 'line') {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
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
                  <stop offset="5%" stopColor={tokens.primaryStroke} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={tokens.primaryStroke} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 10, fill: tokens.tickFill, opacity: 0.75 }}
                interval="preserveStartEnd"
              />
              <YAxis
                tickFormatter={(v) => formatSmartNumber(v)}
                tick={{ fontSize: 10, fill: tokens.tickFill, opacity: 0.75 }}
              />
              <Tooltip content={<CustomTooltip />} />
              <Area
                type="monotone"
                dataKey="value"
                stroke={tokens.primaryStroke}
                strokeWidth={2}
                fillOpacity={1}
                fill={`url(#grad-${config.id})`}
                className="cursor-pointer"
              >
                {config.showDataLabels && (
                  <LabelList
                    dataKey="formattedValue"
                    position="top"
                    style={{ fontSize: 10, fill: tokens.labelFill, fontWeight: 600 }}
                  />
                )}
              </Area>
            </AreaChart>
          ) : (
            <LineChart
              data={data}
              margin={{ top: 18, right: 20, left: 0, bottom: 20 }}
              onClick={(e: any) => {
                if (e && e.activePayload && e.activePayload[0]) {
                  const p = e.activePayload[0].payload;
                  onSelectDataPoint(activeDimension, p.name, config.id);
                }
              }}
            >
              <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
              <XAxis dataKey="name" tick={{ fontSize: 10, fill: tokens.tickFill }} />
              <YAxis tickFormatter={(v) => formatSmartNumber(v)} tick={{ fontSize: 10, fill: tokens.tickFill }} />
              <Tooltip content={<CustomTooltip />} />
              <Line
                type="monotone"
                dataKey="value"
                stroke={tokens.primaryStroke}
                strokeWidth={2.5}
                dot={{ r: 3, fill: tokens.primaryStroke }}
                activeDot={{ r: 6 }}
                className="cursor-pointer"
              >
                {config.showDataLabels && (
                  <LabelList
                    dataKey="formattedValue"
                    position="top"
                    style={{ fontSize: 10, fill: tokens.labelFill, fontWeight: 600 }}
                  />
                )}
              </Line>
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
    );
  }

  // Scatter Plot (never cross-filters by synthetic "Point N" labels)
  if (config.type === 'scatter') {
    return (
      <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 20, right: 20, bottom: 20, left: 20 }}>
            <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
            <XAxis
              type="number"
              dataKey="x"
              name={config.dimensionCol}
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10, fill: tokens.tickFill }}
            />
            <YAxis
              type="number"
              dataKey="y"
              name={config.metricCol}
              tickFormatter={(v) => formatSmartNumber(v)}
              tick={{ fontSize: 10, fill: tokens.tickFill }}
            />
            <Tooltip content={<CustomTooltip />} cursor={{ strokeDasharray: '3 3' }} />
            <Scatter
              name="Records"
              data={data}
              fill={tokens.accentSelected}
              opacity={0.75}
              className="cursor-pointer"
              onClick={(entry: any) => {
                const payload = entry?.payload || entry;
                if (payload?.categoryCol && payload?.categoryValue) {
                  onSelectDataPoint(payload.categoryCol, String(payload.categoryValue), config.id);
                } else if (payload?.x !== undefined) {
                  onDrillThrough(activeDimension, String(payload.x), config.metricCol);
                }
              }}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Default: Column / Vertical Bar Chart
  return (
    <div className={`aura-recharts ${tokens.isDark ? 'aura-recharts-dark' : ''} h-64 w-full min-w-0`}>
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
          <CartesianGrid strokeDasharray="2 2" stroke={tokens.gridStroke} />
          <XAxis
            dataKey="name"
            tick={{ fontSize: 10, fill: tokens.tickFill, opacity: 0.85 }}
            interval={0}
            angle={-25}
            textAnchor="end"
          />
          <YAxis
            tickFormatter={(v) => formatSmartNumber(v)}
            tick={{ fontSize: 10, fill: tokens.tickFill, opacity: 0.85 }}
          />
          <Tooltip content={<CustomTooltip />} />
          <Bar dataKey="value" className="cursor-pointer" radius={[4, 4, 0, 0]}>
            {data.map((entry, index) => {
              const isSelected = isPointSelected(entry.name);
              const isDimmed = activeValue !== undefined && !isSelected;
              return (
                <Cell
                  key={`cell-bar-${index}`}
                  fill={isSelected ? tokens.accentSelected : tokens.primaryBar}
                  opacity={isDimmed ? 0.25 : 1}
                />
              );
            })}
            {config.showDataLabels && (
              <LabelList
                dataKey="formattedValue"
                position="top"
                style={{ fontSize: 10, fill: tokens.labelFill, fontWeight: 600 }}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
