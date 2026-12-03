/**
 * AURA Time Intelligence & Calendar Engine
 * Provides formal calendar dimension generation and deterministic time intelligence calculations.
 * Eliminates naive dataset-halving algorithms and row-position heuristics.
 */

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  year: number;
  month: number; // 1 - 12
  monthName: string;
  monthShort: string;
  monthKey: string; // YYYY-MM
  day: number;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat)
  dayName: string;
  week: number; // 1 - 53
  isoWeek: number;
  quarter: number; // 1 - 4
  quarterName: string; // Q1 - Q4
  quarterKey: string; // YYYY-Q1
  fiscalYear: number;
  fiscalQuarter: number;
  isWeekend: boolean;
  isMonthStart: boolean;
  isMonthEnd: boolean;
  isQuarterStart: boolean;
  isQuarterEnd: boolean;
  isYearStart: boolean;
  isYearEnd: boolean;
}

export interface TimeComparisonResult {
  currentValue: number;
  priorValue: number;
  absoluteChange: number;
  percentageChange: number;
  direction: 'up' | 'down' | 'neutral';
  comparisonPeriodLabel: string;
  currentPeriodLabel: string;
  hasSufficientData: boolean;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  formulaLineage: string;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const MONTH_SHORTS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const DAY_NAMES = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
];

/**
 * Deterministically parse any date string, timestamp, or Excel serial date into a standard JS Date.
 */
export function parseDateDeterministic(raw: any): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date) {
    return isNaN(raw.getTime()) ? null : raw;
  }

  // Handle Excel Serial Date (e.g. 44927 = 2023-01-01)
  if (typeof raw === 'number' && raw > 20000 && raw < 70000) {
    // Excel epoch: Dec 30, 1899 (due to Lotus 1-2-3 leap year bug)
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const msPerDay = 86400000;
    const date = new Date(excelEpoch.getTime() + raw * msPerDay);
    return isNaN(date.getTime()) ? null : date;
  }

  // Handle Unix timestamp (milliseconds or seconds)
  if (typeof raw === 'number') {
    const isSeconds = raw < 10000000000;
    const date = new Date(isSeconds ? raw * 1000 : raw);
    return isNaN(date.getTime()) ? null : date;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // 1. ISO format: YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    const hh = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
    const mm = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
    const ss = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
    if (m < 0 || m > 11 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
    const date = new Date(Date.UTC(y, m, d, hh, mm, ss));
    if (isNaN(date.getTime())
      || date.getUTCFullYear() !== y
      || date.getUTCMonth() !== m
      || date.getUTCDate() !== d
      || date.getUTCHours() !== hh
      || date.getUTCMinutes() !== mm
      || date.getUTCSeconds() !== ss) return null;
    return date;
  }

  // 2. Common formats: DD/MM/YYYY vs MM/DD/YYYY or DD-MM-YYYY vs MM-DD-YYYY
  const partsMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s](\d{1,2}):(\d{1,2}))?/);
  if (partsMatch) {
    const p1 = parseInt(partsMatch[1], 10);
    const p2 = parseInt(partsMatch[2], 10);
    let y = parseInt(partsMatch[3], 10);
    if (y < 100) y += y > 50 ? 1900 : 2000;

    // Disambiguation: if p1 > 12, p1 must be day, p2 must be month (DD/MM/YYYY)
    if (p1 > 12 && p2 <= 12) {
      const date = new Date(Date.UTC(y, p2 - 1, p1));
      return !isNaN(date.getTime()) && date.getUTCFullYear() === y && date.getUTCMonth() === p2 - 1 && date.getUTCDate() === p1 ? date : null;
    }
    // If p2 > 12, p2 must be day, p1 must be month (MM/DD/YYYY)
    if (p2 > 12 && p1 <= 12) {
      const date = new Date(Date.UTC(y, p1 - 1, p2));
      return !isNaN(date.getTime()) && date.getUTCFullYear() === y && date.getUTCMonth() === p1 - 1 && date.getUTCDate() === p2 ? date : null;
    }
    // Default standard fallback: MM/DD/YYYY (or check if standard JS parse matches)
    const date = new Date(Date.UTC(y, p1 - 1, p2));
    return !isNaN(date.getTime()) && date.getUTCFullYear() === y && date.getUTCMonth() === p1 - 1 && date.getUTCDate() === p2 ? date : null;
  }

  // 3. Fallback to native parsing
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Format a Date to standard YYYY-MM-DD
 */
export function formatDateKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Format a Date to YYYY-MM
 */
export function formatMonthKey(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

/**
 * Generate a continuous calendar dimension between minDate and maxDate
 */
export function generateDateDimension(
  minDate: Date,
  maxDate: Date,
  fiscalYearStartMonth = 1
): CalendarDay[] {
  const dimension: CalendarDay[] = [];
  const start = new Date(Date.UTC(minDate.getUTCFullYear(), minDate.getUTCMonth(), minDate.getUTCDate()));
  const end = new Date(Date.UTC(maxDate.getUTCFullYear(), maxDate.getUTCMonth(), maxDate.getUTCDate()));

  // Cap generated calendar to reasonable bounds (max 10 years / ~3650 days)
  const maxDays = 3650;
  let count = 0;

  const current = new Date(start);
  while (current <= end && count < maxDays) {
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth() + 1;
    const day = current.getUTCDate();
    const dayOfWeek = current.getUTCDay();

    // Week calculation (ISO 8601)
    const target = new Date(current.valueOf());
    const dayNr = (current.getUTCDay() + 6) % 7;
    target.setUTCDate(target.getUTCDate() - dayNr + 3);
    const firstThursday = target.valueOf();
    target.setUTCMonth(0, 1);
    if (target.getUTCDay() !== 4) {
      target.setUTCMonth(0, 1 + ((4 - target.getUTCDay() + 7) % 7));
    }
    const isoWeek = 1 + Math.ceil((firstThursday - target.valueOf()) / 604800000);

    const quarter = Math.floor((month - 1) / 3) + 1;

    // Fiscal year offset calculation
    let fiscalYear = year;
    let fiscalMonth = month - (fiscalYearStartMonth - 1);
    if (fiscalMonth <= 0) {
      fiscalMonth += 12;
      fiscalYear -= 1;
    }
    const fiscalQuarter = Math.floor((fiscalMonth - 1) / 3) + 1;

    // Month / Quarter / Year boundary checks
    const nextDay = new Date(current);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);

    const isMonthStart = day === 1;
    const isMonthEnd = nextDay.getUTCMonth() !== current.getUTCMonth();
    const isQuarterStart = isMonthStart && [1, 4, 7, 10].includes(month);
    const isQuarterEnd = isMonthEnd && [3, 6, 9, 12].includes(month);
    const isYearStart = month === 1 && day === 1;
    const isYearEnd = month === 12 && day === 31;

    dimension.push({
      date: formatDateKey(current),
      year,
      month,
      monthName: MONTH_NAMES[month - 1],
      monthShort: MONTH_SHORTS[month - 1],
      monthKey: `${year}-${String(month).padStart(2, '0')}`,
      day,
      dayOfWeek,
      dayName: DAY_NAMES[dayOfWeek],
      week: isoWeek,
      isoWeek,
      quarter,
      quarterName: `Q${quarter}`,
      quarterKey: `${year}-Q${quarter}`,
      fiscalYear,
      fiscalQuarter,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
      isMonthStart,
      isMonthEnd,
      isQuarterStart,
      isQuarterEnd,
      isYearStart,
      isYearEnd,
    });

    current.setUTCDate(current.getUTCDate() + 1);
    count++;
  }

  return dimension;
}

/**
 * Scan rows to detect the primary temporal column and find exact date bounds.
 */
export function extractDatasetDateBounds(
  rows: Record<string, any>[],
  candidateCol?: string
): { dateCol: string | null; minDate: Date | null; maxDate: Date | null; parsedDatesCount: number } {
  if (!rows || rows.length === 0) {
    return { dateCol: null, minDate: null, maxDate: null, parsedDatesCount: 0 };
  }

  const columns = Object.keys(rows[0]);
  let targetCol = candidateCol;

  if (!targetCol) {
    targetCol = columns.find((c) => {
      const lower = c.toLowerCase();
      return (
        lower.includes('date') ||
        lower.includes('timestamp') ||
        lower.includes('day') ||
        lower.includes('time') ||
        lower.endsWith('_dt')
      );
    });
  }

  if (!targetCol) {
    // Check columns by sampling values
    for (const col of columns) {
      let validDates = 0;
      const sampleSize = Math.min(rows.length, 30);
      for (let i = 0; i < sampleSize; i++) {
        if (parseDateDeterministic(rows[i][col]) !== null) {
          validDates++;
        }
      }
      if (validDates >= sampleSize * 0.7) {
        targetCol = col;
        break;
      }
    }
  }

  if (!targetCol) {
    return { dateCol: null, minDate: null, maxDate: null, parsedDatesCount: 0 };
  }

  let minTime = Infinity;
  let maxTime = -Infinity;
  let parsedCount = 0;

  for (const r of rows) {
    const d = parseDateDeterministic(r[targetCol]);
    if (d) {
      const t = d.getTime();
      if (t < minTime) minTime = t;
      if (t > maxTime) maxTime = t;
      parsedCount++;
    }
  }

  if (parsedCount === 0 || minTime === Infinity || maxTime === -Infinity) {
    return { dateCol: null, minDate: null, maxDate: null, parsedDatesCount: 0 };
  }

  return {
    dateCol: targetCol,
    minDate: new Date(minTime),
    maxDate: new Date(maxTime),
    parsedDatesCount: parsedCount,
  };
}

/**
 * Deterministically compute Month-over-Month (MoM), Year-over-Year (YoY), or Quarter-over-Quarter (QoQ)
 * growth on a measure column by partitioning rows into strict calendar periods.
 * Completely replaces row-halving algorithms.
 */
export function computeCalendarTimeIntelligence(
  rows: Record<string, any>[],
  measureCol: string,
  dateCol: string,
  comparisonType: 'YoY' | 'MoM' | 'QoQ' | 'AUTO' = 'AUTO'
): TimeComparisonResult {
  if (!rows || rows.length === 0 || !measureCol || !dateCol) {
    return {
      currentValue: 0,
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: 0,
      direction: 'neutral',
      comparisonPeriodLabel: 'No Data',
      currentPeriodLabel: 'No Data',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: 'Insufficient records or missing temporal column',
    };
  }

  // 1. Group records by calendar month (YYYY-MM) and calendar quarter (YYYY-Q)
  const monthSums = new Map<string, number>();
  const yearSums = new Map<number, number>();
  const quarterSums = new Map<string, number>();

  let validDateRecords = 0;

  for (const r of rows) {
    const d = parseDateDeterministic(r[dateCol]);
    if (!d) continue;

    const val = Number(r[measureCol]) || 0;
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const q = Math.floor((m - 1) / 3) + 1;

    const mKey = `${y}-${String(m).padStart(2, '0')}`;
    const qKey = `${y}-Q${q}`;

    monthSums.set(mKey, (monthSums.get(mKey) || 0) + val);
    yearSums.set(y, (yearSums.get(y) || 0) + val);
    quarterSums.set(qKey, (quarterSums.get(qKey) || 0) + val);
    validDateRecords++;
  }

  if (validDateRecords < 2) {
    // Single or no temporal records
    const totalVal = rows.reduce((s, r) => s + (Number(r[measureCol]) || 0), 0);
    return {
      currentValue: totalVal,
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: 0,
      direction: 'neutral',
      comparisonPeriodLabel: 'Baseline',
      currentPeriodLabel: 'Total',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `SUM(${measureCol}) - single period baseline`,
    };
  }

  const sortedMonths = Array.from(monthSums.keys()).sort();
  const sortedYears = Array.from(yearSums.keys()).sort((a, b) => a - b);
  const sortedQuarters = Array.from(quarterSums.keys()).sort();

  const previousMonthKey = (key: string) => {
    const [year, month] = key.split('-').map(Number);
    const previous = new Date(Date.UTC(year, month - 2, 1));
    return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const previousQuarterKey = (key: string) => {
    const match = key.match(/^(\d{4})-Q([1-4])$/);
    if (!match) return '';
    const year = Number(match[1]);
    const quarter = Number(match[2]);
    return quarter === 1 ? `${year - 1}-Q4` : `${year}-Q${quarter - 1}`;
  };

  const latestYear = sortedYears[sortedYears.length - 1];
  const latestMonth = sortedMonths[sortedMonths.length - 1];
  const latestQuarter = sortedQuarters[sortedQuarters.length - 1];
  let mode = comparisonType;
  if (mode === 'AUTO') {
    if (Number.isFinite(latestYear) && yearSums.has(latestYear - 1)) mode = 'YoY';
    else if (latestQuarter && quarterSums.has(previousQuarterKey(latestQuarter))) mode = 'QoQ';
    else if (latestMonth && monthSums.has(previousMonthKey(latestMonth))) mode = 'MoM';
    else mode = 'MoM';
  }

  let curVal: number | undefined;
  let priVal: number | undefined;
  let curLabel = '';
  let priLabel = '';
  let lineage = '';

  if (mode === 'YoY' && Number.isFinite(latestYear)) {
    const prevYear = latestYear - 1;
    curVal = yearSums.get(latestYear);
    priVal = yearSums.get(prevYear);
    curLabel = `FY ${latestYear}`;
    priLabel = `FY ${prevYear}`;
    lineage = `YoY: SUM(${measureCol} in ${latestYear}) vs SUM(${measureCol} in ${prevYear})`;
  } else if (mode === 'QoQ' && latestQuarter) {
    const prevQuarter = previousQuarterKey(latestQuarter);
    curVal = quarterSums.get(latestQuarter);
    priVal = quarterSums.get(prevQuarter);
    curLabel = latestQuarter;
    priLabel = prevQuarter;
    lineage = `QoQ: SUM(${measureCol} in ${latestQuarter}) vs SUM(${measureCol} in ${prevQuarter})`;
  } else if (latestMonth) {
    const prevMonth = previousMonthKey(latestMonth);
    curVal = monthSums.get(latestMonth);
    priVal = monthSums.get(prevMonth);
    curLabel = latestMonth;
    priLabel = prevMonth;
    lineage = `MoM: SUM(${measureCol} in ${latestMonth}) vs SUM(${measureCol} in ${prevMonth})`;
  }

  if (curVal === undefined || priVal === undefined) {
    const currentValue = curVal ?? (Number.isFinite(latestYear) ? yearSums.get(latestYear) || 0 : 0);
    return {
      currentValue,
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: 0,
      direction: 'neutral',
      comparisonPeriodLabel: priLabel || 'Preceding period unavailable',
      currentPeriodLabel: curLabel || latestMonth || 'No Data',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `No adjacent ${mode} comparison period exists for the latest observation.`,
    };
  }

  if (priVal === 0 && curVal !== 0) {
    return {
      currentValue: curVal,
      priorValue: priVal,
      absoluteChange: curVal,
      percentageChange: 0,
      direction: 'neutral',
      comparisonPeriodLabel: priLabel,
      currentPeriodLabel: curLabel,
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `${lineage}; percentage change is undefined because the prior period is zero.`,
    };
  }

  const absDiff = curVal - priVal;
  let pctChange = 0;
  let direction: 'up' | 'down' | 'neutral' = 'neutral';

  if (priVal === 0 && curVal === 0) {
    pctChange = 0;
    direction = 'neutral';
  } else if (priVal === 0) {
    pctChange = 100;
    direction = 'up';
  } else {
    pctChange = Number(((absDiff / Math.abs(priVal)) * 100).toFixed(1));
    direction = pctChange > 0 ? 'up' : pctChange < 0 ? 'down' : 'neutral';
  }

  return {
    currentValue: Number(curVal.toFixed(2)),
    priorValue: Number(priVal.toFixed(2)),
    absoluteChange: Number(absDiff.toFixed(2)),
    percentageChange: Math.abs(pctChange),
    direction,
    comparisonPeriodLabel: priLabel,
    currentPeriodLabel: curLabel,
    hasSufficientData: true,
    confidence: 'HIGH',
    formulaLineage: lineage,
  };
}
