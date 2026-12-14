/**
 * Shared visual language for every Recharts visualization in AURA.
 *
 * Keep analytical semantics in the owning feature; this module standardizes
 * presentation only (axes, grid, tooltip, legend, and categorical colors).
 */
export const AURA_CHART_COLORS = {
  primary: '#5B5BD6',
  secondary: '#2E90A2',
  teal: '#0F9D91',
  blue: '#3678C8',
  violet: '#7964D8',
  amber: '#D69A36',
  rose: '#D66B83',
  slate: '#7B8798',
  grid: '#E8EDF4',
  axis: '#7A8798',
  text: '#344054',
  tooltip: '#101828',
  tooltipBorder: '#293548',
} as const;

export const AURA_CHART_PALETTE = [
  AURA_CHART_COLORS.primary,
  AURA_CHART_COLORS.secondary,
  AURA_CHART_COLORS.blue,
  AURA_CHART_COLORS.teal,
  AURA_CHART_COLORS.amber,
  AURA_CHART_COLORS.violet,
  AURA_CHART_COLORS.rose,
  AURA_CHART_COLORS.slate,
] as const;

export const AURA_CHART_GRID = {
  stroke: AURA_CHART_COLORS.grid,
  strokeDasharray: '3 5',
  vertical: false,
} as const;

export const AURA_CHART_TICK = {
  fill: AURA_CHART_COLORS.axis,
  fontSize: 11,
  fontWeight: 500,
} as const;

export const AURA_CHART_AXIS = {
  axisLine: false,
  tickLine: false,
  tick: AURA_CHART_TICK,
  tickMargin: 8,
} as const;

export const AURA_CHART_TOOLTIP = {
  contentStyle: {
    backgroundColor: '#FFFFFF',
    border: '1px solid #E4E7EC',
    borderRadius: 12,
    boxShadow: '0 12px 32px rgba(16, 24, 40, 0.12)',
    padding: '10px 12px',
    fontSize: 12,
  },
  labelStyle: {
    color: '#667085',
    fontSize: 11,
    fontWeight: 600,
    paddingBottom: 4,
  },
  itemStyle: {
    color: '#101828',
    fontWeight: 600,
  },
} as const;

export const AURA_CHART_LEGEND_STYLE = {
  fontSize: 11,
  color: '#667085',
  paddingTop: 8,
} as const;
