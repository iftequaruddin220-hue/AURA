import { ColumnProfile, PiiFinding } from '../types';

/**
 * Masks a potentially sensitive sample value so raw PII is never stored in
 * diagnostic findings, logs, or UI previews.
 */
export function maskPiiValue(value: string, piiType: PiiFinding['piiType']): string {
  const trimmed = String(value || '').trim();
  if (!trimmed) return '[EMPTY]';

  switch (piiType) {
    case 'EMAIL': {
      const [local = '', domain = ''] = trimmed.split('@');
      if (!domain) return '***@***';
      const prefix = local.length > 1 ? `${local[0]}***` : '***';
      const domainParts = domain.split('.');
      const tld = domainParts.length > 1 ? `.${domainParts[domainParts.length - 1]}` : '';
      return `${prefix}@***${tld}`;
    }
    case 'PHONE': {
      const digits = trimmed.replace(/\D/g, '');
      const tail = digits.slice(-4) || '****';
      return `***-***-${tail}`;
    }
    case 'GOV_ID': {
      const digits = trimmed.replace(/\D/g, '');
      const tail = digits.slice(-4) || '****';
      return `***-**-${tail}`;
    }
    case 'FINANCIAL': {
      const digits = trimmed.replace(/\D/g, '');
      const tail = digits.slice(-4) || '****';
      return `****-****-****-${tail}`;
    }
    case 'NAME': {
      return trimmed
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => `${part[0]}***`)
        .join(' ');
    }
    case 'ADDRESS': {
      return '[REDACTED_ADDRESS]';
    }
    default:
      return trimmed.length <= 2 ? '***' : `${trimmed[0]}***${trimmed[trimmed.length - 1]}`;
  }
}

/**
 * Heuristic PII scanner combining column-name patterns with value-level regex checks.
 * All detected sample values are masked before being returned.
 * Server-side DLP inspection additionally redacts sensitive strings before any AI request.
 */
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
    const maskedSamples: string[] = [];
    let matchCount = 0;

    // 1. Column name heuristics
    if (colName.includes('email') || colName.includes('e-mail')) {
      detectedType = 'EMAIL';
      riskLevel = 'HIGH';
      recommendation = 'Apply SHA-256 pseudonymization or mask prefix (e.g., j***@***.com) before sharing.';
    } else if (colName.includes('phone') || colName.includes('mobile') || colName.includes('cell')) {
      detectedType = 'PHONE';
      riskLevel = 'HIGH';
      recommendation = 'Mask all digits except the last 4 (***-***-1234) before analytical egress.';
    } else if (colName.includes('ssn') || colName.includes('tax_id') || colName.includes('social_security')) {
      detectedType = 'GOV_ID';
      riskLevel = 'HIGH';
      recommendation = 'Critical PII. Strictly redact or tokenize before storage or AI synthesis.';
    } else if (
      colName.includes('card') ||
      colName.includes('credit') ||
      colName.includes('account_number') ||
      colName.includes('iban')
    ) {
      detectedType = 'FINANCIAL';
      riskLevel = 'HIGH';
      recommendation = 'PCI-DSS risk. Mask all digits except last 4 before export or analysis.';
    } else if (
      colName.includes('address') ||
      colName.includes('street') ||
      colName.includes('postal') ||
      colName.includes('zipcode')
    ) {
      detectedType = 'ADDRESS';
      riskLevel = 'MEDIUM';
      recommendation = 'Aggregate to city or regional level to prevent individual re-identification.';
    } else if (colName === 'customer_name' || colName === 'employee_name' || colName === 'full_name') {
      detectedType = 'NAME';
      riskLevel = 'MEDIUM';
      recommendation = 'Tokenize to a surrogate CustomerKey in the dimensional warehouse.';
    }

    // 2. Sample value verification (all stored samples are masked immediately)
    for (const r of rows.slice(0, 100)) {
      const val = String(r[prof.name] || '').trim();
      if (!val) continue;

      if (emailRegex.test(val)) {
        detectedType = 'EMAIL';
        riskLevel = 'HIGH';
        matchCount++;
        if (maskedSamples.length < 3) maskedSamples.push(maskPiiValue(val, 'EMAIL'));
      } else if (phoneRegex.test(val)) {
        detectedType = 'PHONE';
        riskLevel = 'HIGH';
        matchCount++;
        if (maskedSamples.length < 3) maskedSamples.push(maskPiiValue(val, 'PHONE'));
      } else if (ssnRegex.test(val)) {
        detectedType = 'GOV_ID';
        riskLevel = 'HIGH';
        matchCount++;
        if (maskedSamples.length < 3) maskedSamples.push(maskPiiValue(val, 'GOV_ID'));
      } else if (creditCardRegex.test(val)) {
        detectedType = 'FINANCIAL';
        riskLevel = 'HIGH';
        matchCount++;
        if (maskedSamples.length < 3) maskedSamples.push(maskPiiValue(val, 'FINANCIAL'));
      }
    }

    if (detectedType !== 'NONE') {
      const fallbackRaw = String(rows[0]?.[prof.name] || '').trim();
      const safeSamples =
        maskedSamples.length > 0
          ? maskedSamples
          : fallbackRaw
          ? [maskPiiValue(fallbackRaw, detectedType)]
          : ['[REDACTED]'];

      findings.push({
        id: `pii-${prof.name}`,
        column: prof.name,
        piiType: detectedType,
        confidence: matchCount > 0 ? 0.98 : 0.85,
        detectedCount: matchCount || rows.length,
        sampleDetected: safeSamples,
        riskLevel,
        recommendation,
      });
    }
  }

  return findings;
}
