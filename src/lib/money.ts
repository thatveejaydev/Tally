/**
 * Money utilities. Money is ALWAYS an integer number of centavos (minor units).
 * Floats are only produced transiently for Intl formatting at display time.
 */

export interface CurrencyInfo {
  code: string;
  symbol: string;
  name: string;
}

/** Only 2-decimal currencies, since amounts are stored in hundredths. */
export const CURRENCIES: CurrencyInfo[] = [
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar' },
  { code: 'HKD', symbol: 'HK$', name: 'Hong Kong Dollar' },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
];

export const DEFAULT_CURRENCY = 'PHP';
export const HIDDEN_MASK = '•••••';
/** Largest amount accepted from input: ₱999,999,999.99 */
export const MAX_CENTAVOS = 99_999_999_999;

export function currencySymbol(code: string): string {
  return CURRENCIES.find((c) => c.code === code)?.symbol ?? code;
}

const formatterCache = new Map<string, Intl.NumberFormat>();

function getFormatter(currency: string, compact: boolean): Intl.NumberFormat | null {
  const key = `${currency}|${compact ? 'c' : 'f'}`;
  const cached = formatterCache.get(key);
  if (cached) return cached;
  try {
    const f = new Intl.NumberFormat('en-PH', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: compact ? 0 : 2,
      maximumFractionDigits: compact ? 1 : 2,
      ...(compact ? { notation: 'compact' as const } : null),
    });
    formatterCache.set(key, f);
    return f;
  } catch {
    return null;
  }
}

/** Adds thousands separators to a string of digits. */
function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Deterministic fallback formatter (used if Intl is unavailable). */
export function formatCentavosPlain(centavos: number, currency: string = DEFAULT_CURRENCY): string {
  const negative = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  const whole = Math.floor(abs / 100).toString();
  const frac = (abs % 100).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${currencySymbol(currency)}${groupDigits(whole)}.${frac}`;
}

export interface FormatOptions {
  currency?: string;
  /** Hide the value behind a mask (privacy mode). */
  hidden?: boolean;
  /** Prefix a sign: '+' / '−' (uses a real minus sign). */
  signed?: boolean;
  /** Compact notation, e.g. ₱1.2M. */
  compact?: boolean;
}

/** Formats centavos for display, e.g. 125050 → "₱1,250.50". */
export function formatMoney(centavos: number, opts: FormatOptions = {}): string {
  const currency = opts.currency ?? DEFAULT_CURRENCY;
  if (opts.hidden) return `${currencySymbol(currency)} ${HIDDEN_MASK}`;
  const abs = Math.abs(centavos);
  const formatter = getFormatter(currency, opts.compact === true && abs >= 1_000_000);
  let body = formatter ? formatter.format(abs / 100) : formatCentavosPlain(abs, currency);
  // Some engines render "PHP" instead of the narrow symbol; normalise it.
  if (body.startsWith(currency)) body = currencySymbol(currency) + body.slice(currency.length).trim();
  const sign = centavos < 0 ? '−' : opts.signed && centavos > 0 ? '+' : '';
  return `${sign}${body}`;
}

/**
 * Sanitises raw text typed into an amount field:
 * keeps digits and one dot, max 2 decimals, strips leading zeros.
 */
export function sanitizeAmountInput(raw: string): string {
  let s = raw.replace(/,/g, '').replace(/[^0-9.]/g, '');
  const firstDot = s.indexOf('.');
  if (firstDot !== -1) {
    s = s.slice(0, firstDot + 1) + s.slice(firstDot + 1).replace(/\./g, '');
    const [whole = '', frac = ''] = s.split('.');
    s = `${whole}.${frac.slice(0, 2)}`;
  }
  if (s.startsWith('.')) s = `0${s}`;
  // strip leading zeros like "007" → "7" (but keep "0" and "0.x")
  s = s.replace(/^0+(?=\d)/, '');
  // cap integer part length (9 digits → < 1 billion)
  const [intPart = '', fracPart] = s.split('.');
  const cappedInt = intPart.slice(0, 9);
  return fracPart !== undefined ? `${cappedInt}.${fracPart}` : cappedInt;
}

/**
 * Parses a user-entered amount string into centavos without float math.
 * "1,250.5" → 125050. Returns null if not a valid non-negative amount.
 */
export function parseToCentavos(input: string): number | null {
  const s = input.replace(/,/g, '').trim();
  if (s === '' || s === '.') return null;
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(s);
  if (!match) return null;
  const whole = match[1] === '' || match[1] === undefined ? '0' : match[1];
  const frac = (match[2] ?? '').padEnd(2, '0');
  const value = parseInt(whole, 10) * 100 + parseInt(frac, 10);
  if (!Number.isSafeInteger(value) || value > MAX_CENTAVOS) return null;
  return value;
}

/** Converts centavos to an editable input string: 125050 → "1250.50", 100000 → "1000". */
export function centavosToInput(centavos: number): string {
  const negative = centavos < 0;
  const abs = Math.abs(Math.trunc(centavos));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const body = frac === 0 ? `${whole}` : `${whole}.${frac.toString().padStart(2, '0')}`;
  return negative ? `-${body}` : body;
}

/** Formats a sanitised input string with thousands separators for display: "1250.5" → "1,250.5". */
export function prettifyAmountInput(input: string): string {
  if (input === '') return '';
  const [whole = '', frac] = input.split('.');
  const grouped = groupDigits(whole === '' ? '0' : whole);
  return frac !== undefined ? `${grouped}.${frac}` : grouped;
}
