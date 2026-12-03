import { ColumnProfile, DataContractRule } from '../types';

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
      const val = String(r[idCol] || '').trim();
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
      contractVersion: 'v2.1',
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
      contractVersion: 'v2.1',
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
    const offenders: any[] = [];
    for (const r of cleanedRows) {
      const val = Number(r[revenueCol]);
      if (!isNaN(val) && val < 0) {
        negCount++;
        if (offenders.length < 5) offenders.push(val);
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
      passedCount: total - negCount,
      failedCount: negCount,
      totalEvaluated: total,
      sampleOffenders: offenders,
      contractVersion: 'v2.1',
    });
  }

  // 4. Date Validity & Format Contract
  const dateCol = colNames.find(
    (c) => c.toLowerCase().includes('date') || c.toLowerCase().includes('day') || c.toLowerCase().includes('time')
  );
  if (dateCol) {
    let invalidDateCount = 0;
    for (const r of cleanedRows) {
      const dStr = String(r[dateCol] || '').trim();
      const parsed = Date.parse(dStr);
      if (isNaN(parsed)) {
        invalidDateCount++;
      }
    }
    contracts.push({
      id: 'contract-date-validity',
      name: `Temporal Horizon & Format [${dateCol}]`,
      description: `Date field ${dateCol} must conform to ISO-8601 or standard Gregorian dates with valid epoch representations.`,
      targetColumn: dateCol,
      ruleType: 'date_validity',
      severity: 'CRITICAL',
      status: invalidDateCount === 0 ? 'PASSED' : 'FAILED',
      passedCount: total - invalidDateCount,
      failedCount: invalidDateCount,
      totalEvaluated: total,
      contractVersion: 'v2.1',
    });
  }

  // 5. Margin Feasibility Contract
  const profitCol = colNames.find(
    (c) => c.toLowerCase() === 'profit' || c.toLowerCase().includes('net_income') || c.toLowerCase() === 'margin'
  );
  if (profitCol && revenueCol) {
    let excessiveLossCount = 0;
    for (const r of cleanedRows) {
      const rev = Number(r[revenueCol]) || 0;
      const prof = Number(r[profitCol]) || 0;
      if (rev > 0 && prof < -rev * 2) {
        excessiveLossCount++;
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
      passedCount: total - excessiveLossCount,
      failedCount: excessiveLossCount,
      totalEvaluated: total,
      contractVersion: 'v2.1',
    });
  }

  return contracts;
}
