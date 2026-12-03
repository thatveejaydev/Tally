/**
 * Pure, chart-ready selectors over transactions. Analytics screens can build on these.
 */
import { addMonths, format, parseISO, startOfMonth } from 'date-fns';
import type { Category, Transaction } from '../types/models';
import { FEE_CATEGORY_ID } from '../constants/categories.ts';
import { dayKey } from './dates.ts';
import { isAdjustmentCategory } from './interest.ts';
import { isLoanCategory } from './loans.ts';

export interface DateRange {
  start: Date;
  /** Exclusive. */
  end: Date;
}

/**
 * Parsed `tx.date` in ms, cached per transaction object. Parsing ISO strings is by far the most
 * expensive part of the range selectors, and store transactions are never mutated (edits
 * replace the object), so each one is parsed once.
 */
const timeCache = new WeakMap<Transaction, number>();

export function txTime(tx: Transaction): number {
  let t = timeCache.get(tx);
  if (t === undefined) {
    t = parseISO(tx.date).getTime();
    timeCache.set(tx, t);
  }
  return t;
}

export function inRange(tx: Transaction, range: DateRange): boolean {
  const t = txTime(tx);
  return t >= range.start.getTime() && t < range.end.getTime();
}

export function monthRange(date: Date = new Date()): DateRange {
  const start = startOfMonth(date);
  return { start, end: addMonths(start, 1) };
}

export interface PeriodSummary {
  income: number;
  /** Expenses, including expense and transfer fees. */
  expenses: number;
  net: number;
}

/** Fee paid on an expense or transfer (centavos, 0 if none). */
export const feeOf = (tx: Transaction): number => (tx.type === 'income' ? 0 : tx.transferFee ?? 0);

/**
 * Spending a transaction adds to the period's expenses: amount + fee for expenses, the fee for
 * transfers. Money lent is still yours (it's owed back), so lending only counts its fee.
 */
const spentBy = (tx: Transaction): number =>
  tx.type === 'expense' && !isLoanCategory(tx.categoryId) ? tx.amount + feeOf(tx) : feeOf(tx);

/** Income a transaction adds: loan repayments are your own money coming back, so they don't count. */
const earnedBy = (tx: Transaction): number => (tx.type === 'income' && !isLoanCategory(tx.categoryId) ? tx.amount : 0);

/**
 * How much of `tx` counts toward `categoryId` in category totals. An expense's amount counts under
 * its own category; fees on expenses and transfers count under the built-in Fees category.
 */
export function categoryShare(tx: Transaction, categoryId: string): number {
  if (isAdjustmentCategory(tx.categoryId)) return 0;
  let share = tx.type !== 'transfer' && tx.categoryId === categoryId && !isLoanCategory(tx.categoryId) ? tx.amount : 0;
  if (categoryId === FEE_CATEGORY_ID) share += feeOf(tx);
  return share;
}

/**
 * Totals for a date range. Transfers are neutral except for their fees (counted as expenses), and
 * so are loans: lending and repayments move your own money (a lending fee still counts).
 * Balance adjustments are corrections, not real income or spending, so they're left out.
 */
export function summarize(transactions: readonly Transaction[], range: DateRange): PeriodSummary {
  const start = range.start.getTime();
  const end = range.end.getTime();
  let income = 0;
  let expenses = 0;
  for (const tx of transactions) {
    const t = txTime(tx);
    if (t < start || t >= end || isAdjustmentCategory(tx.categoryId)) continue;
    income += earnedBy(tx);
    expenses += spentBy(tx);
  }
  return { income, expenses, net: income - expenses };
}

const ALL_TIME: DateRange = { start: new Date(-8.64e15), end: new Date(8.64e15) };

/** `summarize` over every transaction given, whatever its date (e.g. search results). */
export function summarizeAll(transactions: readonly Transaction[]): PeriodSummary {
  return summarize(transactions, ALL_TIME);
}

/** Sum of `value(tx)` over the transactions in a range. */
export function sumInRange(transactions: readonly Transaction[], range: DateRange, value: (tx: Transaction) => number): number {
  const start = range.start.getTime();
  const end = range.end.getTime();
  let sum = 0;
  for (const tx of transactions) {
    const t = txTime(tx);
    if (t >= start && t < end) sum += value(tx);
  }
  return sum;
}

export interface CategoryTotal {
  categoryId: string;
  total: number;
  count: number;
}

/**
 * Totals by category for a type within a range, sorted by total descending. For expenses, fees on
 * expenses and transfers go to the built-in Fees category (see `categoryShare`).
 */
export function totalsByCategory(
  transactions: readonly Transaction[],
  type: 'expense' | 'income',
  range?: DateRange,
): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  const add = (categoryId: string, value: number) => {
    const cur = map.get(categoryId) ?? { categoryId, total: 0, count: 0 };
    cur.total += value;
    cur.count += 1;
    map.set(categoryId, cur);
  };
  for (const tx of transactions) {
    if (isAdjustmentCategory(tx.categoryId)) continue;
    if (range && !inRange(tx, range)) continue;
    const fee = type === 'expense' ? feeOf(tx) : 0;
    // Loan principal isn't income or spending; a lending fee still goes to Fees below.
    const ownCategory = tx.type === type && !isLoanCategory(tx.categoryId) ? tx.categoryId : undefined;
    // An expense already in Fees counts there once, with its fee included.
    if (ownCategory !== undefined && ownCategory === FEE_CATEGORY_ID) add(ownCategory, tx.amount + fee);
    else {
      if (ownCategory !== undefined) add(ownCategory, tx.amount);
      if (fee > 0) add(FEE_CATEGORY_ID, fee);
    }
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface MonthTotal extends PeriodSummary {
  /** "2026-11" */
  month: string;
  label: string;
}

/** Start of each of `count` consecutive months ending with the month of `until`, plus the end of the last one. */
function monthBounds(count: number, until: Date): Date[] {
  const first = startOfMonth(addMonths(until, -(count - 1)));
  return Array.from({ length: count + 1 }, (_, i) => addMonths(first, i));
}

/** Index of the month bucket `t` falls in, or -1 outside them all. `bounds` are ascending ms. */
function bucketOf(bounds: readonly number[], t: number): number {
  if (t < bounds[0]! || t >= bounds[bounds.length - 1]!) return -1;
  let i = 0;
  while (t >= bounds[i + 1]!) i++;
  return i;
}

/**
 * Per-month sums of `value(tx)` for the last `count` months (oldest first), including the
 * month of `until`. One pass over the transactions.
 */
export function sumByMonth(
  transactions: readonly Transaction[],
  count: number,
  until: Date,
  value: (tx: Transaction) => number,
): number[] {
  const bounds = monthBounds(count, until).map((d) => d.getTime());
  const out = new Array<number>(count).fill(0);
  for (const tx of transactions) {
    const i = bucketOf(bounds, txTime(tx));
    if (i >= 0) out[i]! += value(tx);
  }
  return out;
}

/** Last `count` months (oldest first), including the month of `until`. One pass over the transactions. */
export function totalsByMonth(
  transactions: readonly Transaction[],
  count: number,
  until: Date = new Date(),
): MonthTotal[] {
  const starts = monthBounds(count, until);
  const bounds = starts.map((d) => d.getTime());
  const income = new Array<number>(count).fill(0);
  const expenses = new Array<number>(count).fill(0);
  for (const tx of transactions) {
    if (isAdjustmentCategory(tx.categoryId)) continue;
    const i = bucketOf(bounds, txTime(tx));
    if (i < 0) continue;
    income[i]! += earnedBy(tx);
    expenses[i]! += spentBy(tx);
  }
  return starts.slice(0, count).map((start, i) => ({
    income: income[i]!,
    expenses: expenses[i]!,
    net: income[i]! - expenses[i]!,
    month: format(start, 'yyyy-MM'),
    label: format(start, 'MMM'),
  }));
}

/** Sorts newest first (by date, then createdAt). Returns a new array. */
export function sortNewestFirst(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
}

/**
 * `sortNewestFirst`, memoized on the input array. Store arrays are immutable, so every screen
 * listing the same store snapshot shares one sort. Treat the result as read-only.
 */
let sortedCache: { input: readonly Transaction[]; output: Transaction[] } | null = null;

export function sortedNewestFirst(transactions: readonly Transaction[]): readonly Transaction[] {
  if (sortedCache?.input !== transactions) sortedCache = { input: transactions, output: sortNewestFirst(transactions) };
  return sortedCache.output;
}

export interface TransactionSection {
  key: string;
  title: string;
  data: Transaction[];
}

/** Groups already-sorted transactions into day sections. */
export function groupByDay(
  sorted: readonly Transaction[],
  labelFor: (iso: string) => string,
): TransactionSection[] {
  const sections: TransactionSection[] = [];
  let current: TransactionSection | null = null;
  for (const tx of sorted) {
    const key = dayKey(tx.date);
    if (!current || current.key !== key) {
      current = { key, title: labelFor(tx.date), data: [] };
      sections.push(current);
    }
    current.data.push(tx);
  }
  return sections;
}

/** Free-text match against note, category name, account names and amount. */
export function matchesQuery(
  tx: Transaction,
  query: string,
  categoryName: string | undefined,
  accountNames: string[],
): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  const amount = (tx.amount / 100).toFixed(2);
  const haystack = [tx.note ?? '', categoryName ?? '', ...accountNames, amount, tx.type]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

export function categoryLookup(categories: readonly Category[]): Map<string, Category> {
  return new Map(categories.map((c) => [c.id, c]));
}
