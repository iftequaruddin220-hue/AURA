/**
 * AURA International Number Parser & Canonical Row Hasher
 * Supports multi-locale numeric formats, currency extraction, percentage normalization,
 * and canonical row hashing for exact deduplication.
 */

export type NumericLocalePolicy = 'AUTO' | 'US' | 'EU' | 'IN';

export type NumericClassification = 'valid' | 'missing' | 'invalid' | 'ambiguous-locale';

export interface NumericParseOptions {
  localePolicy?: NumericLocalePolicy;
  rejectAmbiguousLocale?: boolean;
}

export interface ParsedNumberResult {
  value: number;
  raw: any;
  isCurrency: boolean;
  currencySymbol?: string;
  isPercentage: boolean;
  detectedLocale: 'US' | 'EU' | 'STANDARD';
  isValid: boolean;
  classification: NumericClassification;
}

const CURRENCY_REGEX = /[$€£₹¥]|\b(?:CHF|kr|USD|EUR|GBP|INR|JPY)\b|R\$/i;

function normalizeExtractedCurrency(rawMatch: string): string {
  const upper = rawMatch.toUpperCase();
  if (upper === 'USD') return '$';
  if (upper === 'EUR') return '€';
  if (upper === 'GBP') return '£';
  if (upper === 'INR') return '₹';
  if (upper === 'JPY') return '¥';
  return rawMatch;
}

/**
 * Locale-aware international numeric parser.
 * Correctly parses:
 * - US standard: 1,250.50
 * - EU standard: 1.250,50
 * - Space separated: 1 250,50 or 1 250.50
 * - Swiss format: 1'250.50
 * - Currency symbols: $, €, £, ₹, ¥, CHF, kr, R$, USD, EUR, GBP, INR, JPY
 * - Percentage: 25.5% -> 0.255
 * Strictly rejects NaN, Infinity, -Infinity, and malformed strings.
 */
export function parseInternationalNumber(
  input: any,
  options?: NumericParseOptions
): ParsedNumberResult {
  if (input === null || input === undefined || input === '') {
    return {
      value: 0,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'missing',
    };
  }

  if (typeof input === 'number') {
    const finite = Number.isFinite(input);
    const normalizedZero = finite && Object.is(input, -0) ? 0 : input;
    return {
      value: finite ? normalizedZero : 0,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: finite,
      classification: finite ? 'valid' : 'invalid',
    };
  }

  if (typeof input === 'boolean' || input instanceof Date || typeof input === 'object') {
    return {
      value: 0,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'invalid',
    };
  }

  const str = String(input).trim();
  if (str === '') {
    return {
      value: 0,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'missing',
    };
  }

  let isCurrency = false;
  let currencySymbol: string | undefined;
  let isPercentage = false;

  const currencyMatch = str.match(CURRENCY_REGEX);
  if (currencyMatch) {
    isCurrency = true;
    currencySymbol = normalizeExtractedCurrency(currencyMatch[0]);
  }

  if (str.endsWith('%')) {
    isPercentage = true;
  }

  let cleanStr = str
    .replace(/R\$/g, '')
    .replace(/[$€£₹¥]/g, '')
    .replace(/\b(CHF|kr|USD|EUR|GBP|INR|JPY)\b/gi, '')
    .replace(/%/g, '')
    .trim();

  if (/^[+-]{2,}/.test(cleanStr) || /--|\+\+|\+-|-\+/i.test(cleanStr)) {
    return {
      value: 0,
      raw: input,
      isCurrency,
      currencySymbol,
      isPercentage,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'invalid',
    };
  }

  let isNegative = false;
  if (cleanStr.startsWith('(') && cleanStr.endsWith(')')) {
    isNegative = true;
    cleanStr = cleanStr.slice(1, -1).trim();
  } else if (cleanStr.startsWith('-')) {
    isNegative = true;
    cleanStr = cleanStr.slice(1).trim();
  } else if (cleanStr.endsWith('-')) {
    isNegative = true;
    cleanStr = cleanStr.slice(0, -1).trim();
  } else if (cleanStr.startsWith('+')) {
    cleanStr = cleanStr.slice(1).trim();
  }

  if (
    cleanStr === '' ||
    cleanStr.startsWith('-') ||
    cleanStr.startsWith('+') ||
    cleanStr.endsWith('-') ||
    cleanStr.endsWith('+')
  ) {
    return {
      value: 0,
      raw: input,
      isCurrency,
      currencySymbol,
      isPercentage,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'invalid',
    };
  }

  let detectedLocale: 'US' | 'EU' | 'STANDARD' = 'STANDARD';
  let numericValue = NaN;
  const localePolicy: NumericLocalePolicy = options?.localePolicy || 'AUTO';
  const rejectAmbiguous = options?.rejectAmbiguousLocale === true;

  const unifiedSeparators = cleanStr.replace(/['\s]/g, '');

  if (!/^(?:\d+(?:[.,]\d+)*|[.,]\d+)$/.test(unifiedSeparators)) {
    return {
      value: 0,
      raw: input,
      isCurrency,
      currencySymbol,
      isPercentage,
      detectedLocale: 'STANDARD',
      isValid: false,
      classification: 'invalid',
    };
  }

  const isValidGrouping = (parts: string[]): boolean => {
    if (parts.length <= 1) return true;
    if (parts[0].length === 0 || parts[0].length > 3) return false;
    if (parts[parts.length - 1].length !== 3) return false;
    for (let i = 1; i < parts.length - 1; i++) {
      if (parts[i].length !== 3 && parts[i].length !== 2) return false;
    }
    return true;
  };

  const hasComma = unifiedSeparators.includes(',');
  const hasDot = unifiedSeparators.includes('.');

  if (hasComma && hasDot) {
    const lastComma = unifiedSeparators.lastIndexOf(',');
    const lastDot = unifiedSeparators.lastIndexOf('.');

    if (lastDot > lastComma) {
      detectedLocale = 'US';
      const intPart = unifiedSeparators.slice(0, lastDot);
      const commaParts = intPart.split(',');
      if (!isValidGrouping(commaParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
      }
      numericValue = parseFloat(unifiedSeparators.replace(/,/g, ''));
    } else {
      detectedLocale = 'EU';
      const intPart = unifiedSeparators.slice(0, lastComma);
      const dotParts = intPart.split('.');
      if (!isValidGrouping(dotParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
      }
      numericValue = parseFloat(unifiedSeparators.replace(/\./g, '').replace(',', '.'));
    }
  } else if (hasComma) {
    const commaParts = unifiedSeparators.split(',');
    if (commaParts.length > 2 && !isValidGrouping(commaParts)) {
      return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
    }
    if (commaParts.length === 2 && commaParts[1].length === 3 && commaParts[0].length >= 1 && commaParts[0].length <= 3) {
      if (localePolicy === 'EU') {
        detectedLocale = 'EU';
        numericValue = parseFloat(unifiedSeparators.replace(',', '.'));
      } else if (localePolicy === 'AUTO' && rejectAmbiguous) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'ambiguous-locale' };
      } else {
        detectedLocale = 'US';
        numericValue = parseFloat(unifiedSeparators.replace(/,/g, ''));
      }
    } else if (commaParts.length === 2 && commaParts[1].length <= 2) {
      if (localePolicy === 'US' || localePolicy === 'IN') {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
      }
      detectedLocale = 'EU';
      numericValue = parseFloat(unifiedSeparators.replace(',', '.'));
    } else {
      if (!isValidGrouping(commaParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
      }
      detectedLocale = 'US';
      numericValue = parseFloat(unifiedSeparators.replace(/,/g, ''));
    }
  } else if (hasDot) {
    const dotParts = unifiedSeparators.split('.');
    if (dotParts.length > 2) {
      if (!isValidGrouping(dotParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'invalid' };
      }
      detectedLocale = 'EU';
      numericValue = parseFloat(unifiedSeparators.replace(/\./g, ''));
    } else if (dotParts.length === 2 && dotParts[1].length === 3 && dotParts[0].length >= 1 && dotParts[0].length <= 3) {
      if (localePolicy === 'EU') {
        detectedLocale = 'EU';
        numericValue = parseFloat(unifiedSeparators.replace(/\./g, ''));
      } else if (localePolicy === 'AUTO' && rejectAmbiguous) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false, classification: 'ambiguous-locale' };
      } else {
        detectedLocale = 'STANDARD';
        numericValue = parseFloat(unifiedSeparators);
      }
    } else {
      detectedLocale = 'STANDARD';
      numericValue = parseFloat(unifiedSeparators);
    }
  } else {
    numericValue = parseFloat(unifiedSeparators);
  }

  if (!Number.isFinite(numericValue)) {
    return {
      value: 0,
      raw: input,
      isCurrency,
      currencySymbol,
      isPercentage,
      detectedLocale,
      isValid: false,
      classification: 'invalid',
    };
  }

  if (isNegative) {
    numericValue = -numericValue;
  }

  if (isPercentage) {
    numericValue = numericValue / 100;
  }

  if (Object.is(numericValue, -0)) {
    numericValue = 0;
  }

  return {
    value: numericValue,
    raw: input,
    isCurrency,
    currencySymbol,
    isPercentage,
    detectedLocale,
    isValid: true,
    classification: 'valid',
  };
}

/**
 * Audit distinct currency symbols/codes present in a column.
 */
export function detectColumnCurrencies(
  rows: Record<string, any>[],
  colName: string
): {
  currencies: string[];
  hasMixedCurrencies: boolean;
  currencyCellCount: number;
  nonCurrencyNumericCount: number;
} {
  const currencySet = new Set<string>();
  let currencyCellCount = 0;
  let nonCurrencyNumericCount = 0;

  for (const r of rows) {
    const raw = r[colName];
    if (raw === null || raw === undefined || raw === '') continue;
    const parsed = parseInternationalNumber(raw);
    if (!parsed.isValid) continue;
    if (parsed.isCurrency && parsed.currencySymbol) {
      currencySet.add(parsed.currencySymbol);
      currencyCellCount++;
    } else {
      nonCurrencyNumericCount++;
    }
  }

  const currencies = Array.from(currencySet).sort();
  return {
    currencies,
    hasMixedCurrencies: currencies.length > 1,
    currencyCellCount,
    nonCurrencyNumericCount,
  };
}

function canonicalValueToken(val: unknown): unknown {
  if (val === null) return ['null'];
  if (val === undefined) return ['undefined'];
  if (typeof val === 'number') {
    if (Number.isNaN(val)) return ['number', 'NaN'];
    if (val === Infinity) return ['number', 'Infinity'];
    if (val === -Infinity) return ['number', '-Infinity'];
    return ['number', Object.is(val, -0) ? 0 : val];
  }
  if (typeof val === 'boolean') return ['boolean', val];
  if (typeof val === 'string') return ['string', val];
  if (val instanceof Date) {
    return ['date', Number.isNaN(val.getTime()) ? 'invalid' : val.toISOString()];
  }
  if (Array.isArray(val)) {
    return ['array', val.map((item) => canonicalValueToken(item))];
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const sorted = Object.keys(obj).sort();
    return ['object', sorted.map((k) => [k, canonicalValueToken(obj[k])])];
  }
  return [typeof val, String(val)];
}

/**
 * Canonical row serialization/signature.
 * Recursively serializes typed JSON values with deterministic key ordering,
 * -0 normalization, NaN/Infinity distinctions, and exact whitespace preservation.
 */
export function canonicalRowSignature(row: Record<string, any>): string {
  if (!row || typeof row !== 'object') return '';
  const sortedKeys = Object.keys(row).sort();
  const segments: unknown[][] = [];

  for (const k of sortedKeys) {
    segments.push([k, canonicalValueToken(row[k])]);
  }

  return JSON.stringify(segments);
}

/**
 * Backward-compatible alias for canonicalRowSignature.
 */
export function canonicalRowHash(row: Record<string, any>): string {
  return canonicalRowSignature(row);
}

/**
 * Escapes values for CSV export to protect against CSV / Excel Formula Injection (CWE-1236).
 * Values starting with =, +, -, @, or tab are prefixed with a single quote (').
 */
export function sanitizeForCsvExport(val: any): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  const rawFirstChar = str.charAt(0);
  const trimmed = str.trimStart();
  const trimmedFirstChar = trimmed.charAt(0);
  if (['=', '+', '-', '@', '\t', '\r'].includes(rawFirstChar) || ['=', '+', '-', '@'].includes(trimmedFirstChar)) {
    return `'${str}`;
  }
  return str;
}
