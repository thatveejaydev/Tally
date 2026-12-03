/**
 * Calculator keypad used to enter amounts in the transaction form.
 *
 * The expression is a plain string of digits, "." and the operators + − × ÷ (stored as
 * "+", "-", "×", "÷"), e.g. "1250.5+35×2". Each number keeps at most 2 decimals and
 * 9 whole digits, matching what an amount field accepts. Evaluation works in centavos and
 * rounds once at the end. Pure: no React Native imports.
 */
import { centavosToInput, MAX_CENTAVOS, parseToCentavos, prettifyAmountInput } from './money.ts';

export type CalcOperator = '+' | '-' | '×' | '÷';
export type CalcKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | CalcOperator | '=' | 'back';

const OPERATORS: readonly string[] = ['+', '-', '×', '÷'];
const MAX_INT_DIGITS = 9;
const MAX_DECIMALS = 2;
/** Keeps a runaway expression from growing without bound. */
const MAX_LENGTH = 60;

export const isOperator = (c: string | undefined): c is CalcOperator => c !== undefined && OPERATORS.includes(c);

/** The number being typed: everything after the last operator. */
function currentNumber(expr: string): string {
  let i = expr.length - 1;
  while (i >= 0 && !isOperator(expr[i])) i--;
  return expr.slice(i + 1);
}

/** True when the expression has an operator between two numbers, i.e. "=" would change it. */
export function hasPendingOperation(expr: string): boolean {
  return /\d[+\-×÷]\.?\d/.test(expr);
}

/** Applies one key press and returns the new expression. Invalid presses leave it unchanged. */
export function pressKey(expr: string, key: CalcKey): string {
  if (key === 'back') return expr.slice(0, -1);
  if (key === '=') {
    const value = evaluateExpression(expr);
    return value === null || value < 0 ? expr : value === 0 ? '' : centavosToInput(value);
  }
  if (expr.length >= MAX_LENGTH) return expr;

  if (isOperator(key)) {
    if (expr === '') return expr; // Amounts are never negative: nothing to apply it to yet.
    const last = expr[expr.length - 1];
    if (isOperator(last)) return expr.slice(0, -1) + key;
    // "12." + "+" → "12+"
    return (last === '.' ? expr.slice(0, -1) : expr) + key;
  }

  const num = currentNumber(expr);
  if (key === '.') {
    if (num.includes('.')) return expr;
    return expr + (num === '' ? '0.' : '.');
  }

  // Digit.
  const [whole = '', frac] = num.split('.');
  if (frac !== undefined) return frac.length >= MAX_DECIMALS ? expr : expr + key;
  if (whole === '0') return expr.slice(0, -1) + key; // No leading zeros: "0" + "5" → "5".
  if (whole.length >= MAX_INT_DIGITS) return expr;
  return expr + key;
}

/**
 * Value of the expression in centavos (× and ÷ before + and −), or null when it is empty,
 * divides by zero, or exceeds the maximum amount. A trailing operator or "." is ignored.
 * May be negative (e.g. "5-10"); callers decide whether that is allowed.
 */
export function evaluateExpression(expr: string): number | null {
  let s = expr;
  while (s !== '' && (isOperator(s[s.length - 1]) || s.endsWith('.'))) s = s.slice(0, -1);
  if (s === '') return null;

  const tokens = s.split(/([+\-×÷])/).filter((t) => t !== '');
  // Alternating number, operator, number, ...
  const terms: number[] = [];
  const signs: (1 | -1)[] = [];
  let current: number | null = null;
  let pending: CalcOperator = '+';
  for (const tok of tokens) {
    if (isOperator(tok)) {
      pending = tok;
      continue;
    }
    const value = parseToCentavos(tok);
    if (value === null) return null;
    if (pending === '×' || pending === '÷') {
      if (current === null) return null;
      if (pending === '÷' && value === 0) return null;
      current = pending === '×' ? (current * value) / 100 : (current * 100) / value;
    } else {
      if (current !== null) terms.push(current);
      signs.push(pending === '-' ? -1 : 1);
      current = value;
    }
  }
  if (current !== null) terms.push(current);
  const total = Math.round(terms.reduce((sum, t, i) => sum + signs[i]! * t, 0));
  if (!Number.isFinite(total) || Math.abs(total) > MAX_CENTAVOS) return null;
  return Object.is(total, -0) ? 0 : total;
}

/** Display form: grouped numbers and spaced operators, "1250.5+35" → "1,250.5 + 35". */
export function formatExpression(expr: string): string {
  return expr
    .split(/([+\-×÷])/)
    .filter((t) => t !== '')
    .map((t) => (isOperator(t) ? (t === '-' ? '−' : t) : prettifyAmountInput(t)))
    .join(' ');
}
