import { ColumnProfile, DataContractRule } from '../types';
import { parseInternationalNumber } from './numberParser';
import { parseDateDeterministic } from './calendarEngine';

export function evaluateDataContracts(
  profiles: ColumnProfile[],
  cleanedRows: Record<string, any>[]
): DataContractRule[] {
  const contracts: DataContractRule[] = [];
  if (!cleanedRows || cleanedRows.length === 0) return contracts;

  const total = cleanedRows.length;
  const colNames = Object.keys(cleanedRows[0]);

  // 1. Primary Key Uniqueness Contract
  const idCol = colNames.find(
    (c) => c.toLowerCase() === 'id' || c.toLowerCase().includes('_id') || c.toLowerCase().includes('order_id')
  );
  if (idCol) {
    const seen = new Set<string>();
    let dupCount = 0;
    const offenders: any[] = [];
    for (const r of cleanedRows) {
      const raw = r[idCol];
      const val = raw === null || raw === undefined ? '' : String(raw).trim();
      if (val === '') continue;
      if (seen.has(val)) {
        dupCount++;
        if (offenders.length < 5) offenders.push(val);
      } else {
        seen.add(val);
      }
    }
    contracts.push({
      id: 'contract-pk-unique',
      name: `Entity Key Uniqueness [${idCol}]`,
      description: `Primary key ${idCol} must be strictly unique across all records with zero duplicate collisions.`,
      targetColumn: idCol,
      ruleType: 'uniqueness',
      severity: 'CRITICAL',
      status: dupCount === 0 ? 'PASSED' : 'FAILED',
      passedCount: total - dupCount,
      failedCount: dupCount,
      totalEvaluated: total,
      sampleOffenders: offenders,
      contractVersion: 'v2.2',
    });
  }

  // 2. Non-Null Completeness on Primary Dimensions
  const dimCol = colNames.find(
    (c) =>
      c.toLowerCase().includes('category') ||
      c.toLowerCase().includes('region') ||
      c.toLowerCase().includes('customer') ||
      c.toLowerCase().includes('segment')
  );
  if (dimCol) {
    let nullCount = 0;
    for (const r of cleanedRows) {
      const v = r[dimCol];
      if (v === undefined || v === null || String(v).trim() === '' || String(v).toLowerCase() === 'null') {
        nullCount++;
      }
    }
    contracts.push({
      id: 'contract-non-null-dim',
      name: `Categorical Completeness [${dimCol}]`,
      description: `Dimension ${dimCol} must not contain empty strings, unassigned blanks, or null allocations.`,
      targetColumn: dimCol,
      ruleType: 'non_null',
      severity: 'WARNING',
      status: nullCount === 0 ? 'PASSED' : 'WARNING',
      passedCount: total - nullCount,
      failedCount: nullCount,
      totalEvaluated: total,
      contractVersion: 'v2.2',
    });
  }

  // 3. Non-Negative Monetary Measure Contract
  const revenueCol = colNames.find(
    (c) =>
      c.toLowerCase() === 'sales' ||
      c.toLowerCase() === 'revenue' ||
      c.toLowerCase() === 'amount' ||
      c.toLowerCase() === 'arr'
  );
  if (revenueCol) {
    let negCount = 0;
    let evaluated = 0;
    const offenders: any[] = [];
    for (const r of cleanedRows) {
      const parsed = parseInternationalNumber(r[revenueCol]);
      if (parsed.isValid) {
        evaluated++;
        if (parsed.value < 0) {
          negCount++;
          if (offenders.length < 5) offenders.push(parsed.value);
        }
      }
    }
    contracts.push({
      id: 'contract-non-negative-rev',
      name: `Non-Negative Revenue Invariant [${revenueCol}]`,
      description: `Gross transaction amounts in ${revenueCol} must be >= 0.00 unless explicitly accompanied by a credit concession flag.`,
      targetColumn: revenueCol,
      ruleType: 'non_negative',
      severity: 'CRITICAL',
      status: negCount === 0 ? 'PASSED' : 'FAILED',
      passedCount: Math.max(0, evaluated - negCount),
      failedCount: negCount,
      totalEvaluated: evaluated,
      sampleOffenders: offenders,
      contractVersion: 'v2.2',
    });
  }

  // 4. Date Validity & Format Contract
  const dateCol = colNames.find(
    (c) => c.toLowerCase().includes('date') || c.toLowerCase().includes('day') || c.toLowerCase().includes('time')
  );
  if (dateCol) {
    let invalidDateCount = 0;
    for (const r of cleanedRows) {
      if (parseDateDeterministic(r[dateCol]) === null) {
        invalidDateCount++;
      }
    }
    contracts.push({
      id: 'contract-date-validity',
      name: `Temporal Horizon & Format [${dateCol}]`,
      description: `Date field ${dateCol} must conform to ISO-8601 or unambiguous Gregorian dates.`,
      targetColumn: dateCol,
      ruleType: 'date_validity',
      severity: 'CRITICAL',
      status: invalidDateCount === 0 ? 'PASSED' : 'FAILED',
      passedCount: total - invalidDateCount,
      failedCount: invalidDateCount,
      totalEvaluated: total,
      contractVersion: 'v2.2',
    });
  }

  // 5. Margin Feasibility Contract
  const profitCol = colNames.find(
    (c) => c.toLowerCase() === 'profit' || c.toLowerCase().includes('net_income') || c.toLowerCase() === 'margin'
  );
  if (profitCol && revenueCol) {
    let excessiveLossCount = 0;
    let evaluatedPairs = 0;
    for (const r of cleanedRows) {
      const revParsed = parseInternationalNumber(r[revenueCol]);
      const profParsed = parseInternationalNumber(r[profitCol]);
      if (revParsed.isValid && profParsed.isValid) {
        evaluatedPairs++;
        if (revParsed.value > 0 && profParsed.value < -revParsed.value * 2) {
          excessiveLossCount++;
        }
      }
    }
    contracts.push({
      id: 'contract-margin-feasibility',
      name: `Profit / Revenue Feasibility Boundary`,
      description: `Transaction loss must not exceed 200% of transaction gross revenue without secondary managerial escalation.`,
      targetColumn: `${profitCol}, ${revenueCol}`,
      ruleType: 'range',
      severity: 'WARNING',
      status: excessiveLossCount === 0 ? 'PASSED' : 'WARNING',
      passedCount: Math.max(0, evaluatedPairs - excessiveLossCount),
      failedCount: excessiveLossCount,
      totalEvaluated: evaluatedPairs,
      contractVersion: 'v2.2',
    });
  }

  return contracts;
}
