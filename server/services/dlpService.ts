/**
 * Server-Side Data Loss Prevention (DLP) Layer for AI Payloads.
 * Inspects and masks potential PII/secret patterns (emails including domain, SSNs,
 * Luhn-verified or grouped payment cards including numeric JSON values, formatted phone numbers,
 * and API secrets) before any payload is transmitted to an external LLM provider.
 */

const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/g;
// Explicitly formatted card patterns (4-4-4-4 or 4-6-5 with spaces/dashes)
const FORMATTED_CARD_PATTERN = /\b(?:\d{4}[-\s]\d{4}[-\s]\d{4}[-\s]\d{4}|\d{4}[-\s]\d{6}[-\s]\d{5})\b/g;
// Unformatted 13-19 digit candidate strings (must pass Luhn + IIN check to avoid corrupting metrics/IDs)
const RAW_CARD_CANDIDATE_PATTERN = /\b[3456]\d{12,18}\b/g;
// Requires explicit phone formatting (+country code, parenthesized area code, or separators) so raw 10-digit metrics/IDs stay intact
const PHONE_PATTERN =
  /(?:\+\d{1,3}[-.\s]\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}|\(\d{3}\)[-.\s]?\d{3}[-.\s]\d{4}|\b\d{3}[-.\s]\d{3}[-.\s]\d{4})\b/g;
const SECRET_KEY_PATTERN =
  /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,})\b/g;

export interface DlpInspectionReport {
  redactedCount: number;
  categoriesDetected: string[];
}

export function passesLuhnCheck(digits: string): boolean {
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (shouldDouble) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function looksLikePaymentCardIin(digits: string): boolean {
  return (
    /^4\d{12}(?:\d{3})?(?:\d{3})?$/.test(digits) || // Visa (13, 16, 19)
    /^(?:5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d{2}|7[01]\d|720)\d{12})$/.test(digits) || // Mastercard (16)
    /^3[47]\d{13}$/.test(digits) || // Amex (15)
    /^(?:6011\d{12}|65\d{14}|64[4-9]\d{13})$/.test(digits) // Discover (16)
  );
}

export function maskEmailValue(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***@***.***';
  const safeLocal = local.length <= 1 ? '*' : `${local[0]}***`;
  return `${safeLocal}@***.***`;
}

export function maskPhoneValue(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const tail = digits.slice(-4) || '****';
  return `***-***-${tail}`;
}

export function maskSecretTail(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  const tail = digits.slice(-4) || '****';
  return `****${tail}`;
}

export function redactStringForAi(
  input: string,
  tracker?: { count: number; categories: Set<string> }
): string {
  let out = input;

  out = out.replace(SECRET_KEY_PATTERN, () => {
    tracker && (tracker.count++, tracker.categories.add('SECRET'));
    return '[REDACTED_SECRET]';
  });

  out = out.replace(EMAIL_PATTERN, (match) => {
    tracker && (tracker.count++, tracker.categories.add('EMAIL'));
    return maskEmailValue(match);
  });

  out = out.replace(SSN_PATTERN, (match) => {
    tracker && (tracker.count++, tracker.categories.add('GOV_ID'));
    return `***-**-${match.slice(-4)}`;
  });

  out = out.replace(FORMATTED_CARD_PATTERN, (match) => {
    const digits = match.replace(/\D/g, '');
    tracker && (tracker.count++, tracker.categories.add('FINANCIAL'));
    return maskSecretTail(digits);
  });

  out = out.replace(RAW_CARD_CANDIDATE_PATTERN, (match) => {
    if (!looksLikePaymentCardIin(match) || !passesLuhnCheck(match)) return match;
    tracker && (tracker.count++, tracker.categories.add('FINANCIAL'));
    return maskSecretTail(match);
  });

  out = out.replace(PHONE_PATTERN, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 10) return match;
    tracker && (tracker.count++, tracker.categories.add('PHONE'));
    return maskPhoneValue(match);
  });

  return out;
}

export function inspectAndRedactAiPayload<T>(payload: T): {
  sanitized: T;
  report: DlpInspectionReport;
} {
  const tracker = { count: 0, categories: new Set<string>() };

  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      return redactStringForAi(node, tracker);
    }
    if (typeof node === 'number' && Number.isSafeInteger(node) && node > 0) {
      const digits = String(node);
      if (digits.length >= 13 && digits.length <= 16 && looksLikePaymentCardIin(digits) && passesLuhnCheck(digits)) {
        tracker.count++;
        tracker.categories.add('FINANCIAL');
        return maskSecretTail(digits);
      }
      return node;
    }
    if (Array.isArray(node)) {
      return node.map(walk);
    }
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
        out[k] = walk(v);
      }
      return out;
    }
    return node;
  };

  return {
    sanitized: walk(payload) as T,
    report: {
      redactedCount: tracker.count,
      categoriesDetected: Array.from(tracker.categories),
    },
  };
}
