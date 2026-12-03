import { ColumnProfile, PiiFinding } from '../types';

export function scanPii(
  profiles: ColumnProfile[],
  rows: Record<string, any>[]
): PiiFinding[] {
  const findings: PiiFinding[] = [];
  if (!rows || rows.length === 0) return findings;

  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  const phoneRegex = /^(\+?\d{1,3}[- ]?)?\(?\d{3}\)?[- ]?\d{3}[- ]?\d{4}$/;
  const ssnRegex = /^\d{3}-\d{2}-\d{4}$/;
  const creditCardRegex = /^\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{4}$/;

  for (const prof of profiles) {
    const colName = prof.name.toLowerCase();
    let detectedType: PiiFinding['piiType'] = 'NONE';
    let riskLevel: PiiFinding['riskLevel'] = 'SAFE';
    let recommendation = 'No privacy masking necessary for standard analytical warehousing.';
    const samples: string[] = [];
    let matchCount = 0;

    // 1. Column name heuristics
    if (colName.includes('email') || colName.includes('e-mail')) {
      detectedType = 'EMAIL';
      riskLevel = 'HIGH';
      recommendation = 'Apply SHA-256 pseudonymization or mask prefix (e.g., j***@domain.com) in production.';
    } else if (colName.includes('phone') || colName.includes('mobile') || colName.includes('cell')) {
      detectedType = 'PHONE';
      riskLevel = 'HIGH';
      recommendation = 'Mask last 4 digits (e.g. ***-***-1234) before analytical egress.';
    } else if (colName.includes('ssn') || colName.includes('tax_id') || colName.includes('social_security')) {
      detectedType = 'GOV_ID';
      riskLevel = 'HIGH';
      recommendation = 'Critical PII. Must be strictly redacted or encrypted with vault tokens.';
    } else if (colName.includes('card') || colName.includes('credit') || colName.includes('account_number') || colName.includes('iban')) {
      detectedType = 'FINANCIAL';
      riskLevel = 'HIGH';
      recommendation = 'PCI-DSS Violation risk. Mask all except last 4 digits.';
    } else if (colName.includes('address') || colName.includes('street') || colName.includes('postal') || colName.includes('zipcode')) {
      detectedType = 'ADDRESS';
      riskLevel = 'MEDIUM';
      recommendation = 'Aggregate to city or regional level to prevent re-identification.';
    } else if (colName === 'customer_name' || colName === 'employee_name' || colName === 'full_name') {
      detectedType = 'NAME';
      riskLevel = 'MEDIUM';
      recommendation = 'Tokenize to surrogate CustomerKey in dimensional warehouse.';
    }

    // 2. Sample value verification
    for (const r of rows.slice(0, 100)) {
      const val = String(r[prof.name] || '').trim();
      if (!val) continue;

      if (emailRegex.test(val)) {
        detectedType = 'EMAIL';
        riskLevel = 'HIGH';
        matchCount++;
        if (samples.length < 3) samples.push(val);
      } else if (phoneRegex.test(val)) {
        detectedType = 'PHONE';
        riskLevel = 'HIGH';
        matchCount++;
        if (samples.length < 3) samples.push(val);
      } else if (ssnRegex.test(val)) {
        detectedType = 'GOV_ID';
        riskLevel = 'HIGH';
        matchCount++;
        if (samples.length < 3) samples.push(val);
      } else if (creditCardRegex.test(val)) {
        detectedType = 'FINANCIAL';
        riskLevel = 'HIGH';
        matchCount++;
        if (samples.length < 3) samples.push(val);
      }
    }

    if (detectedType !== 'NONE') {
      findings.push({
        id: `pii-${prof.name}`,
        column: prof.name,
        piiType: detectedType,
        confidence: matchCount > 0 ? 0.98 : 0.85,
        detectedCount: matchCount || rows.length,
        sampleDetected: samples.length > 0 ? samples : [String(rows[0]?.[prof.name] || '')],
        riskLevel,
        recommendation,
      });
    }
  }

  return findings;
}
