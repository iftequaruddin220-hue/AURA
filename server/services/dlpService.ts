/**
 * Server-Side Data Loss Prevention (DLP) Layer for AI Payloads.
 * Inspects and masks potential PII patterns (emails, SSNs, credit cards, phone numbers)
 * before any payload is transmitted to an external LLM provider.
 */

const EMAIL_PATTERN = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g;
const SSN_PATTERN = /\b\d{3}-\d{2}-\d{4}\b/g;
const CARD_PATTERN = /\b(?:\d[ -]*?){13,19}\b/g;
const PHONE_PATTERN = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
const SECRET_KEY_PATTERN = /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{20,})\b/g;

export interface DlpInspectionReport {
  redactedCount: number;
  categoriesDetected: string[];
}

export function maskEmailValue(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***@***';
  const safeLocal = local.length <= 1 ? '*' : `${local[0]}***`;
  return `${safeLocal}@${domain}`;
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

  out = out.replace(CARD_PATTERN, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return match;
    tracker && (tracker.count++, tracker.categories.add('FINANCIAL'));
    return maskSecretTail(digits);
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
