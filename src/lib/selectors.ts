/**
 * Pure, chart-ready selectors over transactions. Analytics screens can build on these.
 */
import { addMonths, format, parseISO, startOfMonth } from 'date-fns';
import type { Category, Transaction } from '../types/models';
import { dayKey } from './dates';
import { isAdjustmentCategory } from './interest';

export interface DateRange {
  start: Date;
  /** Exclusive. */
  end: Date;
}

export function inRange(tx: Transaction, range: DateRange): boolean {
  const t = parseISO(tx.date).getTime();
  return t >= range.start.getTime() && t < range.end.getTime();
}

export function monthRange(date: Date = new Date()): DateRange {
  const start = startOfMonth(date);
  return { start, end: addMonths(start, 1) };
}

export interface PeriodSummary {
  income: number;
  /** Expenses + transfer fees. */
  expenses: number;
  net: number;
}

/**
 * Totals for a date range. Transfers are neutral except for their fees (counted as expenses).
 * Balance adjustments are corrections, not real income or spending, so they're left out.
 */
export function summarize(transactions: readonly Transaction[], range: DateRange): PeriodSummary {
  let income = 0;
  let expenses = 0;
  for (const tx of transactions) {
    if (!inRange(tx, range) || isAdjustmentCategory(tx.categoryId)) continue;
    if (tx.type === 'income') income += tx.amount;
    else if (tx.type === 'expense') expenses += tx.amount;
    else expenses += tx.transferFee ?? 0;
  }
  return { income, expenses, net: income - expenses };
}

export interface CategoryTotal {
  categoryId: string;
  total: number;
  count: number;
}

/** Totals by category for a type within a range, sorted by total descending. */
export function totalsByCategory(
  transactions: readonly Transaction[],
  type: 'expense' | 'income',
  range?: DateRange,
): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const tx of transactions) {
    if (tx.type !== type || tx.categoryId === undefined || isAdjustmentCategory(tx.categoryId)) continue;
    if (range && !inRange(tx, range)) continue;
    const cur = map.get(tx.categoryId) ?? { categoryId: tx.categoryId, total: 0, count: 0 };
    cur.total += tx.amount;
    cur.count += 1;
    map.set(tx.categoryId, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface MonthTotal extends PeriodSummary {
  /** "2026-11" */
  month: string;
  label: string;
}

/** Last `count` months (oldest first), including the month of `until`. */
export function totalsByMonth(
  transactions: readonly Transaction[],
  count: number,
  until: Date = new Date(),
): MonthTotal[] {
  const out: MonthTotal[] = [];
  const first = startOfMonth(addMonths(until, -(count - 1)));
  for (let i = 0; i < count; i++) {
    const start = addMonths(first, i);
    const s = summarize(transactions, { start, end: addMonths(start, 1) });
    out.push({ ...s, month: format(start, 'yyyy-MM'), label: format(start, 'MMM') });
  }
  return out;
}

/** Sorts newest first (by date, then createdAt). Returns a new array. */
export function sortNewestFirst(transactions: readonly Transaction[]): Transaction[] {
  return [...transactions].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.createdAt < b.createdAt ? 1 : -1;
  });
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
