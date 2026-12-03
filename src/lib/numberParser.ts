/**
 * AURA International Number Parser & Canonical Row Hasher
 * Supports multi-locale numeric formats, currency extraction, percentage normalization,
 * and canonical row hashing for exact deduplication.
 */

export interface ParsedNumberResult {
  value: number;
  raw: any;
  isCurrency: boolean;
  currencySymbol?: string;
  isPercentage: boolean;
  detectedLocale: 'US' | 'EU' | 'STANDARD';
  isValid: boolean;
}

/**
 * Locale-aware international numeric parser.
 * Correctly parses:
 * - US standard: 1,250.50
 * - EU standard: 1.250,50
 * - Space separated: 1 250,50 or 1 250.50
 * - Swiss format: 1'250.50
 * - Currency symbols: $, €, £, ₹, ¥, CHF, kr, R$
 * - Percentage: 25.5% -> 0.255
 */
export function parseInternationalNumber(input: any): ParsedNumberResult {
  if (input === null || input === undefined || input === '') {
    return {
      value: 0,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: false,
    };
  }

  if (typeof input === 'number') {
    return {
      value: isNaN(input) ? 0 : input,
      raw: input,
      isCurrency: false,
      isPercentage: false,
      detectedLocale: 'STANDARD',
      isValid: !isNaN(input),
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
    };
  }

  let isCurrency = false;
  let currencySymbol: string | undefined;
  let isPercentage = false;

  // Currency symbols check
  const currencyMatch = str.match(/[$€£₹¥]|CHF|kr|R\$/);
  if (currencyMatch) {
    isCurrency = true;
    currencySymbol = currencyMatch[0];
  }

  // Percentage check
  if (str.endsWith('%')) {
    isPercentage = true;
  }

  // Strip currency symbols and whitespace
  let cleanStr = str
    .replace(/[$€£₹¥]/g, '')
    .replace(/\b(CHF|kr|USD|EUR|GBP|INR|JPY)\b/gi, '')
    .replace(/%/g, '')
    .trim();

  // Check for repeated or invalid multiple signs (e.g. "--50", "++100", "+-10")
  if (/^[+-]{2,}/.test(cleanStr) || /--|\+\+|\+-/i.test(cleanStr)) {
    return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
  }

  // Handle accounting parentheses negative format: (1,250.50) -> -1250.50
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
  }

  // If after removing one leading sign another sign remains, reject
  if (cleanStr.startsWith('-') || cleanStr.startsWith('+') || cleanStr.endsWith('-') || cleanStr.endsWith('+')) {
    return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
  }

  // Detect locale format by analyzing separators:
  // Examples:
  // "1,250.50" -> comma at pos -6, period at pos -3 => US
  // "1.250,50" -> period at pos -6, comma at pos -3 => EU
  // "1250,50" -> single comma followed by 1 or 2 digits => EU
  // "1,250" -> single comma followed by 3 digits => US thousands
  let detectedLocale: 'US' | 'EU' | 'STANDARD' = 'STANDARD';
  let numericValue = NaN;

  // Remove single quotes (Swiss format: 1'250.50) or spaces (1 250,50)
  const unifiedSeparators = cleanStr.replace(/['\s]/g, '');

  // Reject partially numeric values instead of letting parseFloat accept "12abc"
  // or malformed grouping such as "1,2,3" as a valid measurement.
  if (!/^[+-]?(?:\d+(?:[.,]\d+)*|[.,]\d+)$/.test(unifiedSeparators)) {
    return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
  }

  // Helper to validate thousands grouping (standard Western 3-digit or Indian 2/3-digit system)
  const isValidGrouping = (parts: string[]): boolean => {
    if (parts.length <= 1) return true;
    if (parts[0].length === 0 || parts[0].length > 3) return false;
    // Last thousands group before decimal must have exactly 3 digits
    if (parts[parts.length - 1].length !== 3) return false;
    // Intermediate groups can be 3 (Western) or 2 (Indian Lakhs/Crores e.g. 1,00,000)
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
      // e.g. 1,250,000.50 (US format)
      detectedLocale = 'US';
      const intPart = unifiedSeparators.slice(0, lastDot);
      const commaParts = intPart.split(',');
      if (!isValidGrouping(commaParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
      }
      const normalized = unifiedSeparators.replace(/,/g, '');
      numericValue = parseFloat(normalized);
    } else {
      // e.g. 1.250.000,50 (EU format)
      detectedLocale = 'EU';
      const intPart = unifiedSeparators.slice(0, lastComma);
      const dotParts = intPart.split('.');
      if (!isValidGrouping(dotParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
      }
      const normalized = unifiedSeparators.replace(/\./g, '').replace(',', '.');
      numericValue = parseFloat(normalized);
    }
  } else if (hasComma) {
    // Only commas present
    const commaParts = unifiedSeparators.split(',');
    if (commaParts.length > 2 && !isValidGrouping(commaParts)) {
      return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
    }
    if (commaParts.length === 2 && commaParts[1].length <= 2) {
      // e.g. "1250,50" or "42,5" -> EU decimal
      detectedLocale = 'EU';
      numericValue = parseFloat(unifiedSeparators.replace(',', '.'));
    } else {
      // e.g. "1,250" or "1,250,000" -> US thousands separator
      if (!isValidGrouping(commaParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
      }
      detectedLocale = 'US';
      numericValue = parseFloat(unifiedSeparators.replace(/,/g, ''));
    }
  } else if (hasDot) {
    // Only dots present: standard or EU thousands
    const dotParts = unifiedSeparators.split('.');
    if (dotParts.length > 2) {
      if (!isValidGrouping(dotParts)) {
        return { value: 0, raw: input, isCurrency, currencySymbol, isPercentage, detectedLocale: 'STANDARD', isValid: false };
      }
      // e.g. 1.250.000 -> EU thousands separator
      detectedLocale = 'EU';
      numericValue = parseFloat(unifiedSeparators.replace(/\./g, ''));
    } else {
      // Standard decimal e.g. 1250.50
      detectedLocale = 'STANDARD';
      numericValue = parseFloat(unifiedSeparators);
    }
  } else {
    // Pure integer
    numericValue = parseFloat(unifiedSeparators);
  }

  if (isNaN(numericValue)) {
    return {
      value: 0,
      raw: input,
      isCurrency,
      currencySymbol,
      isPercentage,
      detectedLocale,
      isValid: false,
    };
  }

  if (isNegative) {
    numericValue = -numericValue;
  }

  if (isPercentage) {
    numericValue = numericValue / 100;
  }

  return {
    value: numericValue,
    raw: input,
    isCurrency,
    currencySymbol,
    isPercentage,
    detectedLocale,
    isValid: true,
  };
}

/**
 * Canonical row serialization and hashing.
 * Sorts all property keys and normalizes types (null, numbers, strings)
 * to ensure that identical rows with different object key ordering produce the exact same signature.
 */
export function canonicalRowHash(row: Record<string, any>): string {
  if (!row || typeof row !== 'object') return '';
  const sortedKeys = Object.keys(row).sort();
  const segments: unknown[][] = [];

  for (const k of sortedKeys) {
    const val = row[k];
    if (val === null || val === undefined) {
      segments.push([k, 'null']);
    } else if (typeof val === 'number') {
      segments.push([k, 'number', Number.isFinite(val) ? (Object.is(val, -0) ? 0 : val) : String(val)]);
    } else if (typeof val === 'boolean') {
      segments.push([k, 'boolean', val]);
    } else if (val instanceof Date) {
      segments.push([k, 'date', Number.isNaN(val.getTime()) ? 'invalid' : val.toISOString()]);
    } else {
      // Normalize string: trim whitespace and collapse internal spaces
      const str = String(val).trim().replace(/\s+/g, ' ');
      segments.push([k, 'string', str]);
    }
  }

  return JSON.stringify(segments);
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
