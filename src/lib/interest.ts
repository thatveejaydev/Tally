/**
 * Interest on savings accounts and e-wallets. Pure functions only (no stores), so they're testable.
 *
 * How it works: at the end of each month Tally adds an *estimated* interest entry from the
 * account's rate. When the user later types the real balance from their bank app, the estimates
 * are corrected to the actual amount (see planInterestUpdate). Money is in centavos.
 */
import {
  addMonths,
  differenceInCalendarDays,
  endOfMonth,
  format,
  isAfter,
  parseISO,
  setHours,
  startOfDay,
  startOfMonth,
} from 'date-fns';
import type { Account, AccountInterest, Transaction } from '../types/models';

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
const MAX_CATCH_UP = 24;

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

/**
 * Months that should get an estimate now: every month after the last posted one (or from the
 * tracking start) whose last day has arrived. The current month counts on its last day.
 */
export function periodsDue(interest: AccountInterest, now: Date = new Date()): InterestPeriod[] {
  const since = parseISO(interest.since);
  let cursor = interest.postedThrough ? addMonths(monthFromKey(interest.postedThrough), 1) : startOfMonth(since);
  const out: InterestPeriod[] = [];
  while (startOfDay(endOfMonth(cursor)).getTime() <= now.getTime()) {
    out.push(periodFor(cursor, since));
    cursor = addMonths(cursor, 1);
  }
  return out.slice(-MAX_CATCH_UP);
}

/** Projected interest for the whole current month at today's balance. */
export function monthProjection(balance: number, interest: AccountInterest, now: Date = new Date()): number {
  const p = periodFor(startOfMonth(now), parseISO(interest.since));
  return interestFor(balance, interest, p.days);
}

/** Estimated interest entries for an account that haven't been checked yet, oldest first. */
export function pendingEstimates(transactions: readonly Transaction[], accountId: string): Transaction[] {
  return transactions
    .filter((t) => t.accountId === accountId && t.type === 'income' && t.interestMonth && t.estimated)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Balance of one account counting only transactions dated on or before `at`. */
export function balanceAt(account: Account, transactions: readonly Transaction[], at: Date): number {
  const limit = at.getTime();
  let balance = account.startingBalance;
  for (const tx of transactions) {
    if (Date.parse(tx.date) > limit) continue;
    if (tx.type === 'income' && tx.accountId === account.id) balance += tx.amount;
    else if (tx.type === 'expense' && tx.accountId === account.id) balance -= tx.amount;
    else if (tx.type === 'transfer') {
      if (tx.accountId === account.id) balance -= tx.amount + (tx.transferFee ?? 0);
      if (tx.toAccountId === account.id) balance += tx.amount;
    }
  }
  return balance;
}

export interface InterestUpdatePlan {
  /** Estimates to confirm, with their corrected amounts. */
  update: { id: string; amount: number }[];
  /** Estimates that turned out to be zero. */
  remove: string[];
  /** New actual interest entry (when there were no estimates to correct). */
  addInterest: number;
  /** Signed remainder that isn't interest (the balance dropped more than the estimates). */
  adjustment: number;
}

/**
 * How to turn a balance difference into interest. `diff` = bank balance − Tally balance.
 * A positive difference is added to the latest estimate (or becomes a new interest entry);
 * a negative one is taken from the estimates, newest first, and whatever is left over becomes
 * an adjustment. Every estimate ends up confirmed.
 */
export function planInterestUpdate(diff: number, estimates: readonly Pick<Transaction, 'id' | 'amount'>[]): InterestUpdatePlan {
  const amounts = estimates.map((e) => e.amount);
  let addInterest = 0;
  let adjustment = 0;
  if (diff > 0) {
    if (amounts.length > 0) amounts[amounts.length - 1]! += diff;
    else addInterest = diff;
  } else if (diff < 0) {
    let left = -diff;
    for (let i = amounts.length - 1; i >= 0 && left > 0; i--) {
      const take = Math.min(amounts[i]!, left);
      amounts[i]! -= take;
      left -= take;
    }
    adjustment = left > 0 ? -left : 0;
  }
  const update: InterestUpdatePlan['update'] = [];
  const remove: string[] = [];
  estimates.forEach((e, i) => {
    if (amounts[i]! > 0) update.push({ id: e.id, amount: amounts[i]! });
    else remove.push(e.id);
  });
  return { update, remove, addInterest, adjustment };
}

/** Total interest after applying a plan. */
export function planInterestTotal(plan: InterestUpdatePlan): number {
  return plan.update.reduce((s, u) => s + u.amount, 0) + plan.addInterest;
}
