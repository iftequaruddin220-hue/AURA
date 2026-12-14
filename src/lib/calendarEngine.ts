/**
 * AURA Time Intelligence & Calendar Engine
 * Provides formal calendar dimension generation and deterministic time intelligence calculations.
 * Eliminates naive dataset-halving algorithms and row-position heuristics.
 */

import { parseInternationalNumber, type NumericParseOptions } from './numberParser';
import {
  computePeriodChangePct,
  isCellMissing,
  type AnalyticalStatus,
  type PopulationAccounting,
} from './analyticalContract';

export type DateLocalePolicy = 'AUTO' | 'US' | 'DMY';

export interface DateParseOptions {
  localePolicy?: DateLocalePolicy;
  rejectAmbiguous?: boolean;
}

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
  percentageChange: number | null;
  signedPercentageChange: number | null;
  comparisonStatus: AnalyticalStatus;
  direction: 'up' | 'down' | 'neutral';
  comparisonPeriodLabel: string;
  currentPeriodLabel: string;
  hasSufficientData: boolean;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  formulaLineage: string;
  isPartialLatestPeriod?: boolean;
  windowWarning?: string;
  populationAccounting?: PopulationAccounting;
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

const MONTH_NAME_LOOKUP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function buildValidatedUtcDate(
  y: number,
  m: number,
  d: number,
  hh = 0,
  mm = 0,
  ss = 0,
  ms = 0,
  tzOffsetMinutes = 0
): Date | null {
  if (m < 0 || m > 11 || d < 1 || d > 31 || hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59) {
    return null;
  }
  const baseCheck = new Date(Date.UTC(y, m, d, hh, mm, ss, ms));
  if (
    Number.isNaN(baseCheck.getTime()) ||
    baseCheck.getUTCFullYear() !== y ||
    baseCheck.getUTCMonth() !== m ||
    baseCheck.getUTCDate() !== d ||
    baseCheck.getUTCHours() !== hh ||
    baseCheck.getUTCMinutes() !== mm ||
    baseCheck.getUTCSeconds() !== ss
  ) {
    return null;
  }
  if (tzOffsetMinutes === 0) return baseCheck;
  const shifted = new Date(baseCheck.getTime() - tzOffsetMinutes * 60000);
  return Number.isNaN(shifted.getTime()) ? null : shifted;
}

function parseTzOffsetMinutes(tz?: string): number | null {
  if (!tz || tz === 'Z' || tz === 'z') return 0;
  const match = tz.match(/^([+-])(\d{2}):?(\d{2})$/);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const hrs = parseInt(match[2], 10);
  const mins = parseInt(match[3], 10);
  if (hrs > 23 || mins > 59) return null;
  return sign * (hrs * 60 + mins);
}

/**
 * Deterministically parse a date string, timestamp, or Excel serial date into a UTC Date.
 * Enforces full-string matching, explicit timezone offset handling, and explicit ambiguity rejection
 * when no localePolicy ('US' | 'DMY') is configured.
 */
export function parseDateDeterministic(raw: any, options?: DateParseOptions): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;

  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime()) ? null : raw;
  }

  // Handle Excel Serial Date (e.g. 44927 = 2023-01-01)
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return null;
    if (raw > 20000 && raw < 70000) {
      const excelEpochMs = Date.UTC(1899, 11, 30);
      const msPerDay = 86400000;
      const date = new Date(Math.round(excelEpochMs + raw * msPerDay));
      return Number.isNaN(date.getTime()) ? null : date;
    }
    const isSeconds = raw < 10000000000;
    const date = new Date(isSeconds ? raw * 1000 : raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (typeof raw !== 'string') return null;
  const str = raw.trim();
  if (!str) return null;

  // 1. Strict full-string ISO format: YYYY-MM-DD or YYYY/MM/DD with optional time and Z/offset
  const isoMatch = str.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:?\d{2})?)?$/i
  );
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10);
    const m = parseInt(isoMatch[2], 10) - 1;
    const d = parseInt(isoMatch[3], 10);
    const hh = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;
    const mm = isoMatch[5] ? parseInt(isoMatch[5], 10) : 0;
    const ss = isoMatch[6] ? parseInt(isoMatch[6], 10) : 0;
    const ms = isoMatch[7] ? parseInt(isoMatch[7].padEnd(3, '0'), 10) : 0;
    const tzMinutes = isoMatch[8] ? parseTzOffsetMinutes(isoMatch[8]) : 0;
    if (tzMinutes === null) return null;
    return buildValidatedUtcDate(y, m, d, hh, mm, ss, ms, tzMinutes);
  }

  // 2. Numeric slash/dash/dot dates: DD/MM/YYYY vs MM/DD/YYYY (strict full-string match)
  const partsMatch = str.match(
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/
  );
  if (partsMatch) {
    const p1 = parseInt(partsMatch[1], 10);
    const p2 = parseInt(partsMatch[2], 10);
    let y = parseInt(partsMatch[3], 10);
    if (y < 100) y += y > 50 ? 1900 : 2000;
    const hh = partsMatch[4] ? parseInt(partsMatch[4], 10) : 0;
    const mm = partsMatch[5] ? parseInt(partsMatch[5], 10) : 0;
    const ss = partsMatch[6] ? parseInt(partsMatch[6], 10) : 0;

    if (p1 > 12 && p2 <= 12) {
      return buildValidatedUtcDate(y, p2 - 1, p1, hh, mm, ss);
    }
    if (p2 > 12 && p1 <= 12) {
      return buildValidatedUtcDate(y, p1 - 1, p2, hh, mm, ss);
    }
    if (p1 === p2 && p1 >= 1 && p1 <= 12) {
      return buildValidatedUtcDate(y, p1 - 1, p2, hh, mm, ss);
    }

    // Both <= 12 and p1 !== p2: ambiguous unless localePolicy is explicitly configured
    if (options?.localePolicy === 'DMY') {
      return buildValidatedUtcDate(y, p2 - 1, p1, hh, mm, ss);
    }
    if (options?.localePolicy === 'US') {
      return buildValidatedUtcDate(y, p1 - 1, p2, hh, mm, ss);
    }
    return null;
  }

  // 3. Deterministic named-month formats: "Jan 15, 2025" or "15 Jan 2025" or "15-Jan-2025"
  const mdyTextMatch = str.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (mdyTextMatch) {
    const monthIdx = MONTH_NAME_LOOKUP[mdyTextMatch[1].toLowerCase()];
    if (monthIdx === undefined) return null;
    const day = parseInt(mdyTextMatch[2], 10);
    const year = parseInt(mdyTextMatch[3], 10);
    return buildValidatedUtcDate(year, monthIdx, day);
  }

  const dmyTextMatch = str.match(/^(\d{1,2})[\s-]([A-Za-z]+)[\s-](\d{4})$/);
  if (dmyTextMatch) {
    const day = parseInt(dmyTextMatch[1], 10);
    const monthIdx = MONTH_NAME_LOOKUP[dmyTextMatch[2].toLowerCase()];
    if (monthIdx === undefined) return null;
    const year = parseInt(dmyTextMatch[3], 10);
    return buildValidatedUtcDate(year, monthIdx, day);
  }

  return null;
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
function daysInUtcMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function computeCalendarTimeIntelligence(
  rows: Record<string, any>[],
  measureCol: string,
  dateCol: string,
  comparisonType: 'YoY' | 'MoM' | 'QoQ' | 'AUTO' = 'AUTO',
  options?: DateParseOptions & NumericParseOptions & { imputeMissingAsZero?: boolean }
): TimeComparisonResult {
  if (!rows || rows.length === 0 || !measureCol || !dateCol) {
    return {
      currentValue: 0,
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: null,
      signedPercentageChange: null,
      comparisonStatus: 'INSUFFICIENT_DATA',
      direction: 'neutral',
      comparisonPeriodLabel: 'No Data',
      currentPeriodLabel: 'No Data',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: 'Insufficient records or missing temporal column',
      populationAccounting: {
        totalRows: rows?.length || 0,
        validRows: 0,
        missingRows: 0,
        invalidRows: 0,
        excludedRows: rows?.length || 0,
      },
    };
  }

  // 1. Group valid records by calendar month (YYYY-MM), quarter (YYYY-Q), and year
  const monthSums = new Map<string, number>();
  const yearSums = new Map<number, number>();
  const quarterSums = new Map<string, number>();

  const monthMinDay = new Map<string, number>();
  const monthMaxDay = new Map<string, number>();
  const quarterMonths = new Map<string, Set<number>>();
  const yearMonths = new Map<number, Set<number>>();

  let validRows = 0;
  let missingRows = 0;
  let invalidRows = 0;
  let excludedRows = 0;
  let validSumTotal = 0;

  for (const r of rows) {
    const d = parseDateDeterministic(r[dateCol], options);
    if (!d) {
      excludedRows++;
      continue;
    }

    const rawMetric = r[measureCol];
    let val: number;
    if (isCellMissing(rawMetric)) {
      missingRows++;
      if (options?.imputeMissingAsZero) {
        val = 0;
      } else {
        excludedRows++;
        continue;
      }
    } else {
      const parsedNum = parseInternationalNumber(rawMetric, options);
      if (!parsedNum.isValid || !Number.isFinite(parsedNum.value)) {
        invalidRows++;
        excludedRows++;
        continue;
      }
      val = parsedNum.value;
    }

    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    const q = Math.floor((m - 1) / 3) + 1;

    const mKey = `${y}-${String(m).padStart(2, '0')}`;
    const qKey = `${y}-Q${q}`;

    monthSums.set(mKey, (monthSums.get(mKey) || 0) + val);
    yearSums.set(y, (yearSums.get(y) || 0) + val);
    quarterSums.set(qKey, (quarterSums.get(qKey) || 0) + val);

    monthMinDay.set(mKey, Math.min(monthMinDay.get(mKey) ?? 31, day));
    monthMaxDay.set(mKey, Math.max(monthMaxDay.get(mKey) ?? 1, day));
    if (!quarterMonths.has(qKey)) quarterMonths.set(qKey, new Set());
    quarterMonths.get(qKey)!.add(m);
    if (!yearMonths.has(y)) yearMonths.set(y, new Set());
    yearMonths.get(y)!.add(m);

    validSumTotal += val;
    validRows++;
  }

  const populationAccounting: PopulationAccounting = {
    totalRows: rows.length,
    validRows,
    missingRows,
    invalidRows,
    excludedRows,
  };

  if (validRows < 2) {
    return {
      currentValue: Number(validSumTotal.toFixed(2)),
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: null,
      signedPercentageChange: null,
      comparisonStatus: 'INSUFFICIENT_DATA',
      direction: 'neutral',
      comparisonPeriodLabel: 'Baseline',
      currentPeriodLabel: 'Total',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `SUM(${measureCol}) - fewer than 2 valid dated observations (${validRows} valid of ${rows.length} rows)`,
      populationAccounting,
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
  let isPartialLatestPeriod = false;
  let windowWarning: string | undefined;

  if (mode === 'YoY' && Number.isFinite(latestYear)) {
    const prevYear = latestYear - 1;
    curVal = yearSums.get(latestYear);
    priVal = yearSums.get(prevYear);
    curLabel = `FY ${latestYear}`;
    priLabel = `FY ${prevYear}`;
    lineage = `YoY: SUM(${measureCol} in ${latestYear}) vs SUM(${measureCol} in ${prevYear})`;
    const curMonthSet = yearMonths.get(latestYear);
    const prevMonthSet = yearMonths.get(prevYear);
    if (curMonthSet && prevMonthSet && curMonthSet.size < prevMonthSet.size) {
      isPartialLatestPeriod = true;
      windowWarning = `Partial year window: FY ${latestYear} covers ${curMonthSet.size} month(s) vs ${prevMonthSet.size} month(s) in FY ${prevYear}.`;
    }
  } else if (mode === 'QoQ' && latestQuarter) {
    const prevQuarter = previousQuarterKey(latestQuarter);
    curVal = quarterSums.get(latestQuarter);
    priVal = quarterSums.get(prevQuarter);
    curLabel = latestQuarter;
    priLabel = prevQuarter;
    lineage = `QoQ: SUM(${measureCol} in ${latestQuarter}) vs SUM(${measureCol} in ${prevQuarter})`;
    const curQMonths = quarterMonths.get(latestQuarter);
    const prevQMonths = quarterMonths.get(prevQuarter);
    if (curQMonths && prevQMonths && curQMonths.size < prevQMonths.size) {
      isPartialLatestPeriod = true;
      windowWarning = `Partial quarter window: ${latestQuarter} covers ${curQMonths.size} month(s) vs ${prevQMonths.size} month(s) in ${prevQuarter}.`;
    }
  } else if (latestMonth) {
    const prevMonth = previousMonthKey(latestMonth);
    curVal = monthSums.get(latestMonth);
    priVal = monthSums.get(prevMonth);
    curLabel = latestMonth;
    priLabel = prevMonth;
    lineage = `MoM: SUM(${measureCol} in ${latestMonth}) vs SUM(${measureCol} in ${prevMonth})`;
    const [ly, lm] = latestMonth.split('-').map(Number);
    const curMaxDay = monthMaxDay.get(latestMonth) ?? 31;
    const prevMaxDay = monthMaxDay.get(prevMonth) ?? 31;
    const curDaysInMonth = daysInUtcMonth(ly, lm);
    if (curMaxDay < prevMaxDay && curMaxDay < curDaysInMonth - 3) {
      isPartialLatestPeriod = true;
      windowWarning = `Partial month window: ${latestMonth} stops at day ${curMaxDay} of ${curDaysInMonth}, whereas ${prevMonth} extends to day ${prevMaxDay}.`;
    }
  }

  if (curVal === undefined || priVal === undefined) {
    const currentValue = curVal ?? (Number.isFinite(latestYear) ? yearSums.get(latestYear) || 0 : 0);
    return {
      currentValue: Number(currentValue.toFixed(2)),
      priorValue: 0,
      absoluteChange: 0,
      percentageChange: null,
      signedPercentageChange: null,
      comparisonStatus: 'INSUFFICIENT_DATA',
      direction: 'neutral',
      comparisonPeriodLabel: priLabel || 'Preceding period unavailable',
      currentPeriodLabel: curLabel || latestMonth || 'No Data',
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `No adjacent ${mode} comparison period exists for the latest observation.`,
      isPartialLatestPeriod,
      windowWarning,
      populationAccounting,
    };
  }

  const pctResult = computePeriodChangePct(curVal, priVal);
  const absDiff = pctResult.absDiff ?? curVal - priVal;
  const roundedCur = Number(curVal.toFixed(2));
  const roundedPri = Number(priVal.toFixed(2));
  const roundedDiff = Number(absDiff.toFixed(2));

  if (pctResult.status === 'UNDEFINED_ZERO_BASELINE') {
    return {
      currentValue: roundedCur,
      priorValue: roundedPri,
      absoluteChange: roundedDiff,
      percentageChange: null,
      signedPercentageChange: null,
      comparisonStatus: 'UNDEFINED_ZERO_BASELINE',
      direction: absDiff > 0 ? 'up' : absDiff < 0 ? 'down' : 'neutral',
      comparisonPeriodLabel: priLabel,
      currentPeriodLabel: curLabel,
      hasSufficientData: false,
      confidence: 'LOW',
      formulaLineage: `${lineage}; percentage change is undefined because the prior period (${priLabel}) is zero.`,
      isPartialLatestPeriod,
      windowWarning,
      populationAccounting,
    };
  }

  const signedPct = Number((pctResult.signedPctChange ?? 0).toFixed(1));
  const magPct = Math.abs(signedPct);
  const direction: 'up' | 'down' | 'neutral' =
    absDiff > 0 ? 'up' : absDiff < 0 ? 'down' : 'neutral';

  return {
    currentValue: roundedCur,
    priorValue: roundedPri,
    absoluteChange: roundedDiff,
    percentageChange: magPct,
    signedPercentageChange: signedPct,
    comparisonStatus: 'AVAILABLE',
    direction,
    comparisonPeriodLabel: priLabel,
    currentPeriodLabel: curLabel,
    hasSufficientData: true,
    confidence: isPartialLatestPeriod ? 'MEDIUM' : 'HIGH',
    formulaLineage: windowWarning ? `${lineage} (${windowWarning})` : lineage,
    isPartialLatestPeriod,
    windowWarning,
    populationAccounting,
  };
}
