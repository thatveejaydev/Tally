import {
  endOfMonth,
  format,
  isSameDay,
  isToday,
  isYesterday,
  parseISO,
  startOfDay,
  startOfMonth,
  subDays,
} from 'date-fns';

/** Date-only values are local calendar days. Legacy ISO timestamps retain their original instant. */
export function parseBillingDay(value: string): Date {
  return parseISO(value);
}

/** Legacy timestamps are migrated using the device's current timezone. */
export function billingDayKey(value: Date | string): string {
  return format(typeof value === 'string' ? parseBillingDay(value) : value, 'yyyy-MM-dd');
}

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

/** "Today", "Yesterday", or "Nov 24, 2026", relative to `today` (default: now). */
export function dayLabel(iso: string, today?: Date): string {
  const d = parseISO(iso);
  if (today ? isSameDay(d, today) : isToday(d)) return 'Today';
  if (today ? isSameDay(d, subDays(today, 1)) : isYesterday(d)) return 'Yesterday';
  return format(d, 'MMM d, yyyy');
}

/** dayKey results by ISO string: formatting is slow and long histories regroup on every change. */
const dayKeys = new Map<string, string>();
const DAY_KEYS_MAX = 50_000;

/** Stable local-day key used for grouping: "2026-11-24". */
export function dayKey(iso: string): string {
  let key = dayKeys.get(iso);
  if (key === undefined) {
    if (dayKeys.size >= DAY_KEYS_MAX) dayKeys.clear();
    key = format(parseISO(iso), 'yyyy-MM-dd');
    dayKeys.set(iso, key);
  }
  return key;
}

/** An hour of the day (0-23) as "9 AM" / "12 PM" / "6 PM". */
export function hourLabel(hour: number): string {
  return `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function formatTime(iso: string): string {
  return format(parseISO(iso), 'h:mm a');
}

export function formatLongDate(iso: string): string {
  return format(parseISO(iso), 'EEE, MMM d, yyyy');
}

/** Keeps the time-of-day of `timeSource` but moves it to the calendar day of `day`. */
export function withTimeOf(day: Date, timeSource: Date): Date {
  const d = new Date(day);
  d.setHours(timeSource.getHours(), timeSource.getMinutes(), timeSource.getSeconds(), 0);
  return d;
}

export function todayAtNow(): Date {
  return new Date();
}

export function yesterdayAtNow(): Date {
  return subDays(new Date(), 1);
}

export function isFutureDay(d: Date): boolean {
  return startOfDay(d).getTime() > startOfDay(new Date()).getTime();
}

export { isSameDay, isToday, isYesterday, parseISO, startOfMonth, endOfMonth, format };
