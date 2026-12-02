/**
 * Money lent to people. Pure (no React Native / Expo imports) so it can be unit tested.
 *
 * A loan's money moves as ordinary transactions linked by `loanId`: lending is an expense under
 * "Lent out", a repayment is income under "Loan repayment". Both change card balances but are
 * left out of income and spending totals (a fee paid to send the money still counts under Fees).
 * What's still owed and the loan's status are derived here, never stored.
 */
import { addDays, differenceInCalendarDays, format, parseISO, setHours, setMinutes, startOfDay } from 'date-fns';
import type { Loan, Transaction } from '../types/models.ts';

export const LENT_CATEGORY_ID = 'exp-lent';
export const LOAN_REPAID_CATEGORY_ID = 'inc-loan-repaid';

/** The hidden system categories for lending and repayments. */
export function isLoanCategory(id: string | undefined): boolean {
  return id === LENT_CATEGORY_ID || id === LOAN_REPAID_CATEGORY_ID;
}

/** Lending or repayment of a loan (extra paid on top is linked too, but is ordinary income). */
export function isLoanPrincipal(tx: Pick<Transaction, 'type' | 'categoryId' | 'loanId'>): boolean {
  if (tx.loanId === undefined) return false;
  return (tx.type === 'expense' && tx.categoryId === LENT_CATEGORY_ID) || (tx.type === 'income' && tx.categoryId === LOAN_REPAID_CATEGORY_ID);
}

/** Amount lent by `tx` (0 unless it's a lending entry). */
export const lentBy = (tx: Transaction): number => (isLoanPrincipal(tx) && tx.type === 'expense' ? tx.amount : 0);
/** Amount repaid by `tx` (0 unless it's a repayment entry). */
export const repaidBy = (tx: Transaction): number => (isLoanPrincipal(tx) && tx.type === 'income' ? tx.amount : 0);

/** A due date within this many days counts as "due soon". */
export const DUE_SOON_DAYS = 7;
/** Second reminder this many days after the due date, if still unpaid. */
export const OVERDUE_REMINDER_DAYS = 3;
export const PERSON_MAX = 40;

export type LoanStatus = 'overdue' | 'dueSoon' | 'open' | 'paid' | 'writtenOff';

export interface LoanSummary {
  loan: Loan;
  /** Everything lent, including what was owed before tracking. */
  lent: number;
  repaid: number;
  /** Still owed (0 once paid or written off). */
  remaining: number;
  /** Still owed when it was written off (0 otherwise). */
  writtenOff: number;
  status: LoanStatus;
  /** Local due day, if set. */
  due: Date | null;
  /** Calendar days until the due date (negative = overdue), null without one. */
  daysUntilDue: number | null;
  /** Latest lending or repayment (ISO), or when the loan was created. */
  lastActivity: string;
}

interface Totals {
  lent: number;
  repaid: number;
  last: string;
}

/** Lent and repaid per loan, from the ledger. One pass over the transactions. */
export function loanTotals(transactions: readonly Transaction[]): Map<string, Totals> {
  const map = new Map<string, Totals>();
  for (const tx of transactions) {
    if (!isLoanPrincipal(tx)) continue;
    const cur = map.get(tx.loanId!) ?? { lent: 0, repaid: 0, last: '' };
    if (tx.type === 'expense') cur.lent += tx.amount;
    else cur.repaid += tx.amount;
    if (tx.date > cur.last) cur.last = tx.date;
    map.set(tx.loanId!, cur);
  }
  return map;
}

export function parseDueDate(dueDate: string | undefined): Date | null {
  if (!dueDate) return null;
  const d = parseISO(dueDate);
  return Number.isFinite(d.getTime()) ? startOfDay(d) : null;
}

export function summarizeLoan(loan: Loan, totals: Totals | undefined, today: Date): LoanSummary {
  const lent = (loan.openingAmount ?? 0) + (totals?.lent ?? 0);
  const repaid = (loan.openingRepaid ?? 0) + (totals?.repaid ?? 0);
  const owed = Math.max(0, lent - repaid);
  const due = parseDueDate(loan.dueDate);
  const daysUntilDue = due ? differenceInCalendarDays(due, today) : null;
  const writtenOff = loan.writtenOffAt ? owed : 0;
  const remaining = loan.writtenOffAt ? 0 : owed;
  let status: LoanStatus;
  if (loan.writtenOffAt) status = 'writtenOff';
  else if (remaining === 0) status = 'paid';
  else if (daysUntilDue !== null && daysUntilDue < 0) status = 'overdue';
  else if (daysUntilDue !== null && daysUntilDue <= DUE_SOON_DAYS) status = 'dueSoon';
  else status = 'open';
  const last = totals?.last && totals.last > loan.createdAt ? totals.last : loan.createdAt;
  return { loan, lent, repaid, remaining, writtenOff, status, due, daysUntilDue, lastActivity: last };
}

export function summarizeLoans(loans: readonly Loan[], transactions: readonly Transaction[], today: Date): LoanSummary[] {
  const totals = loanTotals(transactions);
  return loans.map((loan) => summarizeLoan(loan, totals.get(loan.id), today));
}

export const isClosed = (s: Pick<LoanSummary, 'status'>): boolean => s.status === 'paid' || s.status === 'writtenOff';

export interface LoanGroups {
  overdue: LoanSummary[];
  dueSoon: LoanSummary[];
  open: LoanSummary[];
  /** Paid and written off, most recent first. */
  closed: LoanSummary[];
}

const byDue = (a: LoanSummary, b: LoanSummary) =>
  (a.due?.getTime() ?? Infinity) - (b.due?.getTime() ?? Infinity) || a.loan.person.localeCompare(b.loan.person);

export function groupLoans(summaries: readonly LoanSummary[]): LoanGroups {
  const groups: LoanGroups = { overdue: [], dueSoon: [], open: [], closed: [] };
  for (const s of summaries) {
    if (isClosed(s)) groups.closed.push(s);
    else groups[s.status as 'overdue' | 'dueSoon' | 'open'].push(s);
  }
  groups.overdue.sort(byDue);
  groups.dueSoon.sort(byDue);
  groups.open.sort(byDue);
  groups.closed.sort((a, b) => (a.lastActivity < b.lastActivity ? 1 : a.lastActivity > b.lastActivity ? -1 : 0));
  return groups;
}

export interface OwedTotals {
  /** Still owed across open loans. */
  outstanding: number;
  /** Still owed on loans past their due date. */
  overdue: number;
  openCount: number;
  overdueCount: number;
  /** Written off, all time. */
  writtenOff: number;
}

export function owedTotals(summaries: readonly LoanSummary[]): OwedTotals {
  const t: OwedTotals = { outstanding: 0, overdue: 0, openCount: 0, overdueCount: 0, writtenOff: 0 };
  for (const s of summaries) {
    t.writtenOff += s.writtenOff;
    if (isClosed(s)) continue;
    t.outstanding += s.remaining;
    t.openCount += 1;
    if (s.status === 'overdue') {
      t.overdue += s.remaining;
      t.overdueCount += 1;
    }
  }
  return t;
}

/** Open loans due today or earlier: what the Overview bell counts. Most overdue first. */
export function loansNeedingAttention(summaries: readonly LoanSummary[]): LoanSummary[] {
  return summaries
    .filter((s) => !isClosed(s) && s.daysUntilDue !== null && s.daysUntilDue <= 0)
    .sort(byDue);
}

/** Who owes the most, largest first. */
export function topBorrowers(summaries: readonly LoanSummary[], limit = 5): { person: string; owed: number; loans: LoanSummary[] }[] {
  const byPerson = new Map<string, { person: string; owed: number; loans: LoanSummary[] }>();
  for (const s of summaries) {
    if (isClosed(s)) continue;
    const key = s.loan.person.trim().toLowerCase();
    const cur = byPerson.get(key) ?? { person: s.loan.person.trim(), owed: 0, loans: [] };
    cur.owed += s.remaining;
    cur.loans.push(s);
    byPerson.set(key, cur);
  }
  return [...byPerson.values()].sort((a, b) => b.owed - a.owed || a.person.localeCompare(b.person)).slice(0, limit);
}

/** Names used on earlier loans, most recent first, without duplicates (case-insensitive). */
export function pastPeople(loans: readonly Loan[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const loan of [...loans].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))) {
    const name = loan.person.trim();
    const key = name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/** Splits a repayment: up to what's owed repays the loan; anything above is ordinary income. */
export function planRepayment(remaining: number, amount: number): { principal: number; extra: number } {
  const principal = Math.max(0, Math.min(amount, remaining));
  return { principal, extra: Math.max(0, amount - principal) };
}

/** "3 days overdue", "Due today", "Due in 5 days", "Due Dec 20", "Paid", "Written off", "No due date". */
export function loanStatusText(s: Pick<LoanSummary, 'status' | 'due' | 'daysUntilDue'>): string {
  if (s.status === 'paid') return 'Paid';
  if (s.status === 'writtenOff') return 'Written off';
  if (!s.due || s.daysUntilDue === null) return 'No due date';
  const d = s.daysUntilDue;
  if (d < 0) return `${-d} ${d === -1 ? 'day' : 'days'} overdue`;
  if (d === 0) return 'Due today';
  if (d === 1) return 'Due tomorrow';
  if (d <= DUE_SOON_DAYS) return `Due in ${d} days`;
  return `Due ${format(s.due, s.due.getFullYear() === new Date().getFullYear() ? 'MMM d' : 'MMM d, yyyy')}`;
}

// ───────────────────────── Notes ─────────────────────────

export const lendingNote = (person: string) => `Lent to ${person.trim()}`;
export const repaymentNote = (person: string) => `Repayment from ${person.trim()}`;
export const extraNote = (person: string) => `Extra from ${person.trim()}`;

/** "Lent to Marco" + an optional note: "Lent to Marco · for rent". */
export function withNote(base: string, note: string | undefined): string {
  const n = note?.trim();
  return n ? `${base} · ${n}` : base;
}

/** Updates the name in a generated note after the person is renamed; other notes are returned as is. */
export function renameInNote(note: string | undefined, from: string, to: string): string | undefined {
  if (note === undefined) return note;
  for (const make of [lendingNote, repaymentNote, extraNote]) {
    const old = make(from);
    if (note === old || note.startsWith(`${old} · `)) return make(to) + note.slice(old.length);
  }
  return note;
}

// ───────────────────────── Reminders ─────────────────────────

export interface PlannedLoanReminder {
  id: string;
  loanId: string;
  kind: 'due' | 'overdue';
  fireAt: Date;
}

/**
 * Local notifications for open loans with a due date: on the due day, and again
 * OVERDUE_REMINDER_DAYS later. Only future times; soonest first.
 */
export function plannedLoanReminders(summaries: readonly LoanSummary[], now: Date, hour: number): PlannedLoanReminder[] {
  const out: PlannedLoanReminder[] = [];
  for (const s of summaries) {
    if (isClosed(s) || !s.due) continue;
    const dueAt = setMinutes(setHours(s.due, hour), 0);
    const times: [PlannedLoanReminder['kind'], Date][] = [['due', dueAt], ['overdue', addDays(dueAt, OVERDUE_REMINDER_DAYS)]];
    for (const [kind, fireAt] of times) {
      if (fireAt > now) out.push({ id: `loan:${s.loan.id}:${kind}:${format(s.due, 'yyyy-MM-dd')}`, loanId: s.loan.id, kind, fireAt });
    }
  }
  return out.sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime());
}

// ───────────────────────── Card deletion ─────────────────────────

/**
 * Deleting a card removes its expenses and income. Lending and repayments on it would vanish
 * from their loans, so their amounts move into the loan's opening figures first: what's
 * still owed stays the same.
 */
export function loansAfterAccountDeletion(
  loans: readonly Loan[],
  transactions: readonly Transaction[],
  removedIds: ReadonlySet<string>,
  timestamp: string,
): Loan[] {
  const moved = new Map<string, { lent: number; repaid: number }>();
  for (const tx of transactions) {
    if (!isLoanPrincipal(tx) || !removedIds.has(tx.accountId)) continue;
    const cur = moved.get(tx.loanId!) ?? { lent: 0, repaid: 0 };
    if (tx.type === 'expense') cur.lent += tx.amount;
    else cur.repaid += tx.amount;
    moved.set(tx.loanId!, cur);
  }
  if (moved.size === 0) return [...loans];
  return loans.map((loan) => {
    const m = moved.get(loan.id);
    if (!m) return loan;
    const openingAmount = (loan.openingAmount ?? 0) + m.lent;
    const openingRepaid = (loan.openingRepaid ?? 0) + m.repaid;
    return {
      ...loan,
      ...(openingAmount > 0 ? { openingAmount } : null),
      ...(openingRepaid > 0 ? { openingRepaid } : null),
      updatedAt: timestamp,
    };
  });
}
