/**
 * Interest on savings accounts and e-wallets. Pure functions only (no stores), so they're testable.
 *
 * How it works: nothing is recorded automatically. The card shows the interest it's expected to
 * earn (monthProjection); when the user types the real balance from their bank app, the
 * difference is split into interest and an adjustment (planBalanceMatch). Money is in centavos.
 */
import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isAfter,
  parseISO,
  setHours,
  setMinutes,
  startOfDay,
  startOfMonth,
} from 'date-fns';
import type { Account, AccountInterest, InterestReminderMonthDay, Settings, Transaction } from '../types/models';

// ───────────────────────── Reminder schedule ─────────────────────────

/** Default reminder hour (Settings → Reminders can change it). */
export const INTEREST_REMINDER_HOUR = 9;

export interface InterestSchedule {
  on: boolean;
  /** Last day of the month, or the 1st of the next. */
  monthDay: InterestReminderMonthDay;
  /** Hour of day (0-23) the reminder goes off. Defaults to 9. */
  hour?: number;
}

/** The reminder schedule from Settings. Older "weekly" settings count as monthly. */
export function interestScheduleOf(s: Pick<Settings, 'interestReminder' | 'interestReminderMonthDay'> & { reminderHour?: number }): InterestSchedule {
  const sch: InterestSchedule = { on: s.interestReminder !== 'off', monthDay: s.interestReminderMonthDay === 'first' ? 'first' : 'last' };
  return s.reminderHour === undefined ? sch : { ...sch, hour: s.reminderHour };
}

/** Reminder time in the month containing `d`. */
function monthlyAt(d: Date, sch: InterestSchedule): Date {
  return setMinutes(setHours(startOfDay(sch.monthDay === 'first' ? startOfMonth(d) : endOfMonth(d)), sch.hour ?? INTEREST_REMINDER_HOUR), 0);
}

/** The next `count` reminder times strictly after `from`. Empty when off. */
export function interestReminderTimes(sch: InterestSchedule, from: Date, count: number): Date[] {
  const out: Date[] = [];
  if (!sch.on) return out;
  for (let k = 0; out.length < count; k++) {
    const t = monthlyAt(addMonths(from, k), sch);
    if (t > from) out.push(t);
  }
  return out;
}

/** The most recent reminder time at or before `now`, or null when off. */
export function lastInterestReminder(sch: InterestSchedule, now: Date): Date | null {
  if (!sch.on) return null;
  const thisMonth = monthlyAt(now, sch);
  return thisMonth <= now ? thisMonth : monthlyAt(addMonths(now, -1), sch);
}

/**
 * Whether the account should show "Update your interest": a reminder has gone off since the
 * balance was last matched against the bank (or since tracking started).
 */
export function interestReminderDue(interest: Pick<AccountInterest, 'since' | 'checkedAt'>, sch: InterestSchedule, now: Date): boolean {
  const last = lastInterestReminder(sch, now);
  if (!last) return false;
  return last > new Date(interest.checkedAt ?? interest.since);
}

export const INTEREST_CATEGORY_ID = 'inc-interest';
/** System "Balance adjustment" categories (one per type). Excluded from analytics totals. */
export const ADJUST_IN_CATEGORY_ID = 'inc-adjustment';
export const ADJUST_OUT_CATEGORY_ID = 'exp-adjustment';
export const ADJUSTMENT_NOTE = 'Balance adjustment';

export function isAdjustmentCategory(id: string | undefined): boolean {
  return id === ADJUST_IN_CATEGORY_ID || id === ADJUST_OUT_CATEGORY_ID;
}

/**
 * Adjustments recorded before the dedicated category existed were filed under "Others" with
 * the note "Balance adjustment". Moves them to the adjustment category; anything else is returned as is.
 */
export function migrateLegacyAdjustment<T extends Pick<Transaction, 'type' | 'categoryId' | 'note'>>(tx: T): T {
  if (tx.note !== ADJUSTMENT_NOTE) return tx;
  if (tx.type === 'income' && tx.categoryId === 'inc-others') return { ...tx, categoryId: ADJUST_IN_CATEGORY_ID };
  if (tx.type === 'expense' && tx.categoryId === 'exp-others') return { ...tx, categoryId: ADJUST_OUT_CATEGORY_ID };
  return tx;
}
/** Longest gap Tally fills in one go (app unopened for months). */

export const monthKey = (d: Date): string => format(d, 'yyyy-MM');

export function monthFromKey(key: string): Date {
  const [y, m] = key.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, 1);
}

/** "November 2026" */
export const monthLabel = (key: string): string => format(monthFromKey(key), 'MMMM yyyy');

/** Interest kinds of accounts can earn (cash and credit cards don't). */
export function canEarnInterest(kind: Account['kind']): boolean {
  return kind !== 'cash' && kind !== 'credit';
}

/** Interest for `days` days on `balance` at the yearly rate. */
export function interestFor(balance: number, interest: Pick<AccountInterest, 'rate'>, days: number): number {
  if (balance <= 0 || interest.rate <= 0 || days <= 0) return 0;
  return Math.round(balance * (interest.rate / 100) * (days / 365));
}

export interface InterestPeriod {
  /** 'yyyy-MM' */
  month: string;
  /** First day counted (the tracking start in the first month). */
  start: Date;
  /** Last day of the month. */
  end: Date;
  days: number;
  /** When the estimate is dated: noon on the last day. */
  postAt: Date;
}

function periodFor(monthStart: Date, since: Date): InterestPeriod {
  const end = endOfMonth(monthStart);
  const start = isAfter(startOfDay(since), monthStart) ? startOfDay(since) : monthStart;
  return {
    month: monthKey(monthStart),
    start,
    end,
    days: differenceInCalendarDays(end, start) + 1,
    postAt: setHours(startOfDay(end), 12),
  };
}

/** Projected interest for the whole current month at today's balance. */
export function monthProjection(balance: number, interest: AccountInterest, now: Date = new Date()): number {
  const p = periodFor(startOfMonth(now), parseISO(interest.since));
  return interestFor(balance, interest, p.days);
}

// ───────────────────────── Match bank: interest vs. the rest ─────────────────────────

/** Leeway on top of the expected interest before a difference looks like a missed transaction (₱50). */
export const INTEREST_LEEWAY = 5000;

/** Date of the latest interest entry (estimated or actual) on an account. */
export function lastInterestDate(transactions: readonly Transaction[], accountId: string): string | undefined {
  let latest: string | undefined;
  for (const t of transactions) {
    if (t.accountId === accountId && t.type === 'income' && t.categoryId === INTEREST_CATEGORY_ID && (!latest || t.date > latest)) latest = t.date;
  }
  return latest;
}

/**
 * Interest earned but not recorded yet: from the latest of tracking start, last match and last
 * interest entry, up to `now`, on `balance`.
 */
export function accruedInterest(
  interest: Pick<AccountInterest, 'rate' | 'since' | 'checkedAt'>,
  balance: number,
  lastInterestAt: string | undefined,
  now: Date = new Date(),
): number {
  const from = [interest.since, interest.checkedAt, lastInterestAt]
    .filter((d): d is string => !!d)
    .reduce((a, b) => (a > b ? a : b));
  return interestFor(balance, interest, differenceInCalendarDays(now, parseISO(from)));
}

export interface BalanceMatchPlan {
  /** Interest Tally expects the bank to have paid since the last match. */
  expected: number;
  /** Suggested interest to record. */
  interest: number;
  /** The rest of the difference, signed. */
  adjustment: number;
  /** The difference doesn't look like interest: probably a missed transaction. */
  suspicious: boolean;
}

/**
 * Splits a Match bank difference into interest and an adjustment, so a missed transaction is
 * never booked as interest. `diff` = bank balance − Tally balance.
 *
 * - Nothing expected (just matched, or no rate): an increase is an adjustment, never assumed
 *   to be interest; the user can still type an interest amount.
 * - Up to about 2× the expected interest (min. ₱50 leeway): all of it is interest.
 * - A small shortfall (within the leeway): no interest paid yet, the rest is an adjustment.
 * - Much more is suspicious: the expected interest is suggested, the rest is an adjustment.
 * - Much less is suspicious too: no interest is suggested, all of it is an adjustment.
 */
export function planBalanceMatch(diff: number, expected: number): BalanceMatchPlan {
  if (expected <= 0 && diff > 0) return { expected, interest: 0, adjustment: diff, suspicious: diff > INTEREST_LEEWAY };
  const ceiling = Math.max(expected * 2, expected + INTEREST_LEEWAY);
  if (diff >= 0 && diff <= ceiling) return { expected, interest: diff, adjustment: 0, suspicious: false };
  if (diff < 0 && diff >= -INTEREST_LEEWAY) return { expected, interest: 0, adjustment: diff, suspicious: false };
  const interest = diff > 0 ? expected : 0;
  return { expected, interest, adjustment: diff - interest, suspicious: true };
}

/**
 * Store migration: interest estimates from older versions become ordinary interest entries,
 * so balances and history stay exactly as they were.
 */
export function confirmEstimate<T extends object>(tx: T): T {
  if (!('estimated' in tx)) return tx;
  const { estimated: _estimated, ...rest } = tx as T & { estimated?: unknown };
  return rest as T;
}
