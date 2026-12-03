/**
 * Month keys ('yyyy-MM') for month-at-a-time screens. Pure: no React Native imports.
 */
import { addMonths, format, startOfMonth } from 'date-fns';

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** 'yyyy-MM' for the month containing `date` (local time). */
export const monthKey = (date: Date): string => format(date, 'yyyy-MM');

/** Local midnight on the 1st of a valid month key. */
export function monthStart(key: string): Date {
  const m = MONTH_KEY.exec(key);
  if (!m) throw new Error(`Invalid month key: ${key}`);
  return new Date(Number(m[1]), Number(m[2]) - 1, 1);
}

export const isMonthKey = (value: unknown): value is string => typeof value === 'string' && MONTH_KEY.test(value);

/** The month in a `period=m:yyyy-MM` route param, or null when missing or malformed. */
export function monthFromPeriodParam(period: string | undefined): string | null {
  if (!period?.startsWith('m:')) return null;
  const key = period.slice(2);
  return isMonthKey(key) ? key : null;
}

export const shiftMonthKey = (key: string, by: number): string => monthKey(addMonths(monthStart(key), by));

/** -1, 0 or 1: whether `to` is before, the same as, or after `from`. Keys sort as strings. */
export const monthDirection = (from: string, to: string): -1 | 0 | 1 => (to === from ? 0 : to > from ? 1 : -1);

export interface MonthStripOptions {
  today: Date;
  selected: string;
  /** Dates of the oldest and newest transactions, if any. */
  oldest?: Date;
  newest?: Date;
  /** Months always listed before and after today's month. */
  past?: number;
  upcoming?: number;
  /** Months kept on each side of the selected one, so swiping never runs into an end. */
  margin?: number;
}

/**
 * Consecutive month keys, oldest first: `past` months before today through `upcoming` after it,
 * stretched to cover every transaction and to stay `margin` months beyond the selection.
 */
export function monthStripKeys({ today, selected, oldest, newest, past = 12, upcoming = 3, margin = 2 }: MonthStripOptions): string[] {
  const now = startOfMonth(today);
  const sel = monthStart(selected);
  const firsts = [addMonths(now, -past), addMonths(sel, -margin)];
  const lasts = [addMonths(now, upcoming), addMonths(sel, margin)];
  if (oldest) firsts.push(startOfMonth(oldest));
  if (newest) lasts.push(startOfMonth(newest));
  const first = Math.min(...firsts.map((d) => d.getTime()));
  const last = Math.max(...lasts.map((d) => d.getTime()));
  const keys: string[] = [];
  for (let d = new Date(first); d.getTime() <= last; d = addMonths(d, 1)) keys.push(monthKey(d));
  return keys;
}
