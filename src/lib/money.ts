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

/**
 * Number-only formatter. The currency symbol is added by formatMoney from CURRENCIES, because
 * Intl's narrow symbols collapse USD, SGD, AUD, CAD and HKD into the same "$".
 */
function getFormatter(compact: boolean): Intl.NumberFormat | null {
  const key = compact ? 'c' : 'f';
  const cached = formatterCache.get(key);
  if (cached) return cached;
  try {
    const f = new Intl.NumberFormat('en-PH', {
      style: 'decimal',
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

/** "₱", "S$", or "AED " (a letter symbol gets a space before the number). */
function symbolPrefix(currency: string): string {
  const symbol = currencySymbol(currency);
  return /[A-Za-z]$/.test(symbol) ? `${symbol} ` : symbol;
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
  return `${negative ? '-' : ''}${symbolPrefix(currency)}${groupDigits(whole)}.${frac}`;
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
  const formatter = getFormatter(opts.compact === true && abs >= 1_000_000);
  const body = formatter ? symbolPrefix(currency) + formatter.format(abs / 100) : formatCentavosPlain(abs, currency);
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

/** Longest whole-number part accepted from input (9 digits → under 1 billion). */
const MAX_INT_DIGITS = 9;
export const AMOUNT_TOO_LARGE = 'Amount is too large (max 999,999,999.99).';

export interface AmountEdit {
  /** The new sanitised raw value ("1250.5"). Unchanged from before when the edit was rejected. */
  raw: string;
  /** Why the edit was rejected, if it was. */
  error: string | null;
}

/**
 * Reads a pasted amount, accepting either decimal separator when the meaning is unambiguous:
 * "1,250.50", "1.250,50", "12,50" (12.50), "1,000" (1000). Returns the sanitised raw value or
 * an error. Grouping must be in threes, so "1,25" from a paste is read as 1.25.
 */
export function parsePastedAmount(text: string): AmountEdit {
  const NOT_AMOUNT = { raw: '', error: 'That doesn’t look like an amount.' };
  const t = text.replace(/[\u00a0\u202f\u2009]/g, ' ').trim();
  // Negative amounts in any spelling: "-500", "−500" (U+2212), "–500", "(500)" (accounting).
  if (/^[^\d]*[-\u2212\u2012\u2013\u2014]/.test(t) || /\(\s*[^\d()]*\d[\d.,\s]*\)/.test(t)) {
    return { raw: '', error: 'Enter the amount without a minus sign.' };
  }
  // A currency symbol or code may lead or trail ("₱1,250", "PHP 500", "500 PHP"); anything else
  // inside the number ("2026-11-30", "#42: 50") is not an amount, rather than digits to glue together.
  let s = t.replace(/^[^\d.,]+/, '').replace(/[^\d.,]+$/, '');
  if (/\s/.test(s)) {
    // Spaces are only allowed as thousands grouping: "1 250 000" or "1 250,50".
    if (!/^\d{1,3}(?: \d{3})+(?:[.,]\d{0,2})?$/.test(s)) return NOT_AMOUNT;
    s = s.replace(/ /g, '');
  }
  if (!/\d/.test(s) || /[^\d.,]/.test(s)) return NOT_AMOUNT;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let whole: string;
  let frac = '';
  if (lastDot !== -1 && lastComma !== -1) {
    const dec = Math.max(lastDot, lastComma);
    const group = dec === lastDot ? ',' : '.';
    const head = s.slice(0, dec);
    if (head.includes(s[dec]!)) return { raw: '', error: 'That doesn’t look like an amount.' };
    if (!validGrouping(head, group)) return { raw: '', error: 'That doesn’t look like an amount.' };
    whole = head.split(group).join('');
    frac = s.slice(dec + 1);
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? '.' : ',';
    const parts = s.split(sep);
    if (parts.length === 2 && parts[1]!.length <= 2) {
      // One separator with up to 2 digits after it: a decimal point ("12.5", "12,50").
      whole = parts[0]!;
      frac = parts[1]!;
    } else if (sep === '.' && parts.length === 2) {
      // "1.250" is 1.25 with a third decimal here, not 1,250.
      return { raw: '', error: 'Use at most 2 decimals.' };
    } else if (validGrouping(s, sep)) {
      whole = parts.join('');
    } else {
      return { raw: '', error: 'That doesn’t look like an amount.' };
    }
  } else {
    whole = s;
  }
  if (frac.length > 2) return { raw: '', error: 'Use at most 2 decimals.' };
  whole = whole.replace(/^0+(?=\d)/, '') || '0';
  if (whole.length > MAX_INT_DIGITS) return { raw: '', error: AMOUNT_TOO_LARGE };
  const hasDecimal = lastDot !== -1 || lastComma !== -1 ? frac !== '' || /[.,]$/.test(s) : false;
  return { raw: hasDecimal ? `${whole}.${frac}` : whole, error: null };
}

/** "1,234,567" style grouping: first group 1-3 digits, the rest exactly 3. */
function validGrouping(s: string, sep: string): boolean {
  const groups = s.split(sep);
  return groups.length > 1 && /^\d{1,3}$/.test(groups[0]!) && groups.slice(1).every((g) => /^\d{3}$/.test(g));
}

/**
 * Applies a change from the amount text field. `nextText` is the field's new text, which starts
 * from the prettified previous value. Typing keeps working as before (commas shown are grouping;
 * a typed "," becomes the decimal point). A paste is read as a whole with parsePastedAmount, so
 * "12,50" is ₱12.50, not ₱1,250. Too-large amounts are rejected with an error, never clipped.
 */
export function applyAmountEdit(
  prevRaw: string,
  nextText: string,
  /** The field's selection just before this change, if known (a select-all paste replaces it). */
  prevSelection?: { start: number; end: number },
): AmountEdit {
  const prevText = prettifyAmountInput(prevRaw);
  let start = 0;
  let endPrev = prevText.length;
  let endNext = nextText.length;
  const sel = prevSelection;
  if (sel && sel.end > sel.start && sel.start >= 0 && sel.end <= prevText.length) {
    // A selected range was replaced: that range is what changed, even when the new text happens
    // to share characters with it ("1,25" pasted over a selected "1,250" is not a backspace).
    start = sel.start;
    endPrev = sel.end;
    endNext = nextText.length - (prevText.length - sel.end);
    if (endNext < start || nextText.slice(0, start) !== prevText.slice(0, start) || nextText.slice(endNext) !== prevText.slice(endPrev)) {
      start = 0;
      endPrev = prevText.length;
      endNext = nextText.length;
    }
  } else {
    while (start < prevText.length && start < nextText.length && prevText[start] === nextText[start]) start++;
    while (endPrev > start && endNext > start && prevText[endPrev - 1] === nextText[endNext - 1]) {
      endPrev--;
      endNext--;
    }
  }
  const inserted = nextText.slice(start, endNext);
  const removed = prevText.slice(start, endPrev);
  const replacedRange = sel !== undefined && sel.end > sel.start && inserted.length > 0;

  if (/[-\u2212\u2012\u2013\u2014(]/.test(inserted)) return { raw: prevRaw, error: 'Enter the amount without a minus sign.' };

  // Paste (or autofill): several characters arrived at once. Read the field as a whole amount
  // first ("1,250,000", or "1,25" pasted over everything); if that fails, the commas already on
  // screen around the paste are only display grouping ("1,250" + "00" → 125000).
  // (A single "." or "," typed over a selection is ordinary typing, e.g. starting "0.50".)
  if (inserted.length > 1 || (replacedRange && !/^[\d.,]$/.test(inserted))) {
    const whole = parsePastedAmount(nextText);
    if (!whole.error) return whole;
    const around = (x: string) => x.replace(/,/g, '');
    const merged = parsePastedAmount(`${around(nextText.slice(0, start))}${inserted}${around(nextText.slice(endNext))}`);
    return merged.error ? { raw: prevRaw, error: merged.error } : merged;
  }

  let text = nextText;
  if (inserted === ',' && !prevRaw.includes('.')) {
    // A typed comma with no decimal point yet is the decimal key on comma-locale keyboards.
    text = `${nextText.slice(0, start)}.${nextText.slice(endNext)}`;
  } else if (inserted === '' && removed === ',' && start > 0 && !(sel && sel.end > sel.start)) {
    // Backspace over a grouping comma deletes the digit before it, instead of doing nothing.
    text = `${nextText.slice(0, start - 1)}${nextText.slice(start)}`;
  }
  const s = text.replace(/,/g, '').replace(/[^0-9.]/g, '');
  const intDigits = (s.split('.')[0] ?? '').replace(/^0+(?=\d)/, '');
  if (intDigits.length > MAX_INT_DIGITS) return { raw: prevRaw, error: AMOUNT_TOO_LARGE };
  return { raw: sanitizeAmountInput(text), error: null };
}

/** Formats a sanitised input string with thousands separators for display: "1250.5" → "1,250.5". */
export function prettifyAmountInput(input: string): string {
  if (input === '') return '';
  const [whole = '', frac] = input.split('.');
  const grouped = groupDigits(whole === '' ? '0' : whole);
  return frac !== undefined ? `${grouped}.${frac}` : grouped;
}
