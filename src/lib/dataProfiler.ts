import { ColumnProfile, SemanticCategory, AnomalyItem } from '../types';

export function inferDataType(values: any[]): 'number' | 'string' | 'date' | 'boolean' {
  const nonNulls = values.filter((v) => v !== null && v !== undefined && v !== '');
  if (nonNulls.length === 0) return 'string';

  // Sample across the full dataset. Comparing counts from a 150-row sample with
  // 70% of all rows caused large datasets to classify every column as STRING.
  const sampleSize = Math.min(nonNulls.length, 1000);
  const sample = sampleSize === nonNulls.length
    ? nonNulls
    : Array.from({ length: sampleSize }, (_, i) => nonNulls[Math.floor((i * nonNulls.length) / sampleSize)]);

  let numCount = 0;
  let dateCount = 0;
  let boolCount = 0;

  for (const val of sample) {
    if (typeof val === 'boolean') {
      boolCount++;
      continue;
    }
    const str = String(val).trim();
    if (str.toLowerCase() === 'true' || str.toLowerCase() === 'false') {
      boolCount++;
      continue;
    }

    // Clean currency, percent, and comma characters for numeric check
    const cleanNumStr = str.replace(/[$,€£¥%]/g, '').replace(/,/g, '').trim();
    if (!isNaN(Number(cleanNumStr)) && cleanNumStr !== '') {
      numCount++;
    }

    // Date check (only check if not a pure number with commas)
    if (isNaN(Number(cleanNumStr)) && (str.includes('-') || str.includes('/') || (str.includes(',') && isNaN(Number(cleanNumStr))))) {
      const parsedDate = Date.parse(str);
      if (!isNaN(parsedDate) && parsedDate > 0) {
        dateCount++;
      }
    }
  }

  const threshold = sample.length * 0.7;
  if (numCount >= threshold) return 'number';
  if (dateCount >= threshold) return 'date';
  if (boolCount >= threshold) return 'boolean';
  return 'string';
}

export function detectSemanticCategory(columnName: string, inferredType: string, cardinalityRatio: number): SemanticCategory {
  const lower = columnName.toLowerCase().replace(/[^a-z0-9]/g, '_');

  if (lower.includes('id') || lower.endsWith('_id') || lower.includes('code') || lower.includes('key') || lower.includes('uuid')) {
    return 'ID';
  }
  if (inferredType === 'date' || lower.includes('date') || lower.includes('time') || lower.includes('day') || lower.includes('month') || lower.includes('year') || lower.includes('quarter')) {
    return 'DATE';
  }
  if (lower.includes('country') || lower.includes('city') || lower.includes('region') || lower.includes('state') || lower.includes('postal') || lower.includes('zip') || lower.includes('territory')) {
    return 'LOCATION';
  }
  if (lower.includes('customer') || lower.includes('client') || lower.includes('buyer') || lower.includes('subscriber')) {
    return 'CUSTOMER';
  }
  if (lower.includes('product') || lower.includes('item') || lower.includes('sku') || lower.includes('brand') || lower.includes('material')) {
    return 'PRODUCT';
  }
  if (lower.includes('status') || lower.includes('stage') || lower.includes('state') || lower.includes('priority')) {
    return 'STATUS';
  }
  if (lower.includes('pct') || lower.includes('percent') || lower.includes('rate') || lower.includes('ratio') || lower.includes('discount')) {
    return 'PERCENTAGE';
  }
  if (lower.includes('revenue') || lower.includes('sales') || lower.includes('profit') || lower.includes('price') || lower.includes('cost') || lower.includes('arr') || lower.includes('mrr') || lower.includes('fee') || lower.includes('margin') || lower.includes('amount')) {
    return 'CURRENCY';
  }
  if (inferredType === 'number') {
    return 'MEASURE';
  }
  if (inferredType === 'boolean') {
    return 'BOOLEAN';
  }
  if (cardinalityRatio < 0.2) {
    return 'CATEGORY';
  }
  return 'DIMENSION';
}

export function profileColumns(rows: Record<string, any>[]): { profiles: ColumnProfile[]; anomalies: AnomalyItem[] } {
  if (!rows || rows.length === 0) {
    return { profiles: [], anomalies: [] };
  }

  const columns = Object.keys(rows[0]);
  const rowCount = rows.length;
  const profiles: ColumnProfile[] = [];
  const anomalies: AnomalyItem[] = [];

  for (const col of columns) {
    const rawValues = rows.map((r) => r[col]);
    const nullCount = rawValues.filter((v) => v === null || v === undefined || String(v).trim() === '').length;
    const nullPercentage = Number(((nullCount / rowCount) * 100).toFixed(1));

    const nonNullValues = rawValues.filter((v) => v !== null && v !== undefined && String(v).trim() !== '');
    const distinctSet = new Set(nonNullValues.map((v) => String(v).trim().toLowerCase()));
    const uniqueCount = distinctSet.size;
    const cardinalityRatio = rowCount > 0 ? uniqueCount / rowCount : 0;

    let cardinality: 'LOW' | 'MEDIUM' | 'HIGH' = 'MEDIUM';
    if (cardinalityRatio <= 0.05 || uniqueCount <= 10) cardinality = 'LOW';
    else if (cardinalityRatio > 0.6) cardinality = 'HIGH';

    const inferredType = inferDataType(rawValues);
    const semanticCategory = detectSemanticCategory(col, inferredType, cardinalityRatio);

    const isPrimaryKeyCandidate = nullCount === 0 && uniqueCount === rowCount && (semanticCategory === 'ID' || col.toLowerCase().includes('id'));

    // Compute stats
    const stats: ColumnProfile['stats'] = {};
    const qualityIssues: string[] = [];

    if (nullPercentage > 20) {
      qualityIssues.push(`High null rate (${nullPercentage}%)`);
    }

    if (inferredType === 'number') {
      const numericValues: number[] = [];
      for (const val of nonNullValues) {
        const cleanStr = String(val).replace(/[$,€£¥%]/g, '').replace(/,/g, '').trim();
        const num = Number(cleanStr);
        if (!isNaN(num)) {
          numericValues.push(num);
        }
      }

      if (numericValues.length > 0) {
        numericValues.sort((a, b) => a - b);
        const min = numericValues[0];
        const max = numericValues[numericValues.length - 1];
        const sum = numericValues.reduce((acc, v) => acc + v, 0);
        const mean = sum / numericValues.length;
        const mid = Math.floor(numericValues.length / 2);
        const median = numericValues.length % 2 === 0 ? (numericValues[mid - 1] + numericValues[mid]) / 2 : numericValues[mid];

        // Standard deviation
        const variance = numericValues.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / numericValues.length;
        const stdDev = Math.sqrt(variance);

        stats.min = Number(min.toFixed(2));
        stats.max = Number(max.toFixed(2));
        stats.sum = Number(sum.toFixed(2));
        stats.mean = Number(mean.toFixed(2));
        stats.median = Number(median.toFixed(2));
        stats.stdDev = Number(stdDev.toFixed(2));

        // Anomaly / Outlier detection using IQR (Q1, Q3)
        const q1Idx = Math.floor(numericValues.length * 0.25);
        const q3Idx = Math.floor(numericValues.length * 0.75);
        const q1 = numericValues[q1Idx];
        const q3 = numericValues[q3Idx];
        const iqr = q3 - q1;
        const highThreshold = q3 + 2.8 * iqr;
        const lowThreshold = q1 - 2.8 * iqr;

        if (stdDev > 0 && iqr > 0) {
          rows.forEach((r, idx) => {
            const val = Number(String(r[col]).replace(/[$,€£¥%]/g, '').replace(/,/g, '').trim());
            if (!isNaN(val)) {
              if (val > highThreshold || val < lowThreshold) {
                const zScore = (val - mean) / stdDev;
                if (Math.abs(zScore) >= 2.8 && anomalies.length < 10) {
                  anomalies.push({
                    id: `anomaly-${col}-${idx}`,
                    column: col,
                    rowIdx: idx + 1,
                    value: val,
                    expectedRange: `[${Number(lowThreshold.toFixed(1))}, ${Number(highThreshold.toFixed(1))}]`,
                    zScore: Number(zScore.toFixed(2)),
                    reason: val > highThreshold ? 'Upper extreme spike (> 2.8x IQR)' : 'Lower extreme drop (< 2.8x IQR)',
                    severity: Math.abs(zScore) > 3.5 ? 'HIGH' : 'MEDIUM',
                  });
                }
              }
            }
          });
        }

        // Negative check for non-margin quantities
        if (min < 0 && (col.toLowerCase().includes('quantity') || col.toLowerCase().includes('sales') || col.toLowerCase().includes('units'))) {
          qualityIssues.push('Contains negative values in positive-only domain measure');
        }
      }
    } else if (inferredType === 'date') {
      const dates = nonNullValues.map((v) => new Date(String(v)).getTime()).filter((t) => !isNaN(t)).sort((a, b) => a - b);
      if (dates.length > 0) {
        stats.min = new Date(dates[0]).toISOString().split('T')[0];
        stats.max = new Date(dates[dates.length - 1]).toISOString().split('T')[0];
      }
    }

    // Sample values
    const sampleValues = Array.from(new Set(nonNullValues)).slice(0, 5);

    profiles.push({
      name: col,
      originalType: typeof rawValues.find((v) => v !== null && v !== undefined),
      inferredType,
      nullCount,
      nullPercentage,
      uniqueCount,
      cardinality,
      sampleValues,
      stats,
      semanticCategory,
      isPrimaryKeyCandidate,
      qualityIssues,
    });
  }

  return { profiles, anomalies };
}
