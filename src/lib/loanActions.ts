/**
 * Loans across stores: the loan record plus its lending and repayment transactions. Screens call
 * these rather than poking both stores. Each change offers Undo.
 */
import { useLoansStore, type LoanInput } from '../store/loansStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Loan, Transaction } from '../types/models';
import { haptic } from './haptics';
import { nowISO } from './id';
import {
  extraNote,
  isLoanPrincipal,
  LENT_CATEGORY_ID,
  lendingNote,
  LOAN_REPAID_CATEGORY_ID,
  loanTotals,
  planRepayment,
  renameInNote,
  repaymentNote,
  summarizeLoan,
  withNote,
  type LoanSummary,
} from './loans';
import { formatMoney } from './money';
import { flushStorage } from './storage';
import { useSettingsStore } from '../store/settingsStore';

const money = (centavos: number) => formatMoney(centavos, { currency: useSettingsStore.getState().currency });
const toast = useUIStore.getState().showToast;

function currentLoan(id: string): Loan | undefined {
  return useLoansStore.getState().loans.find((l) => l.id === id);
}

/** The loan as it stands now (from the live stores). */
export function currentLoanSummary(id: string, today = new Date()): LoanSummary | undefined {
  const loan = currentLoan(id);
  if (!loan) return undefined;
  return summarizeLoan(loan, loanTotals(useTransactionsStore.getState().transactions).get(id), today);
}

function changed(): void {
  toast({ message: 'This loan changed since. Open it to review.' });
}

/** Removes transactions added by an action, if they are still exactly as added. */
function removeAdded(added: readonly Transaction[]): boolean {
  const ledger = useTransactionsStore.getState();
  if (!added.every((tx) => ledger.transactions.includes(tx))) return false;
  for (const tx of added) ledger.removeTransaction(tx.id);
  return true;
}

export interface NewLoanInput {
  person: string;
  amount: number;
  /** Card the money left from. Omit for a loan made before tracking (nothing is deducted). */
  accountId?: string;
  /** ISO time it was lent. */
  date: string;
  dueDate?: string | null;
  /** Fee for sending the money (counted under Fees). */
  fee?: number;
  note?: string;
}

/** Records a new loan; with a card, the money leaves that card as a "Lent out" entry. */
export function createLoan(input: NewLoanInput): Loan {
  const before = !input.accountId;
  const loan = useLoansStore.getState().addLoan({
    person: input.person,
    dueDate: input.dueDate,
    note: input.note,
    ...(before ? { openingAmount: input.amount } : null),
  });
  const tx = input.accountId
    ? useTransactionsStore.getState().addTransaction({
        type: 'expense',
        amount: input.amount,
        accountId: input.accountId,
        categoryId: LENT_CATEGORY_ID,
        transferFee: input.fee ?? 0,
        date: input.date,
        note: withNote(lendingNote(loan.person), input.note),
        loanId: loan.id,
      })
    : undefined;
  void flushStorage();
  haptic.success();
  toast({
    message: `Loan to ${loan.person} saved`,
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      if (currentLoan(loan.id) !== loan || (tx && !removeAdded([tx]))) return changed();
      useLoansStore.getState().removeLoan(loan.id);
    },
  });
  return loan;
}

/** Edits the loan's details. A new name also updates the notes Tally wrote on its entries. */
export function updateLoanDetails(id: string, input: LoanInput): void {
  const prev = currentLoan(id);
  if (!prev) return;
  useLoansStore.getState().updateLoan(id, input);
  const next = currentLoan(id);
  if (next && next.person !== prev.person) {
    useTransactionsStore.setState((s) => ({
      transactions: s.transactions.map((t) => {
        if (t.loanId !== id) return t;
        const note = renameInNote(t.note, prev.person, next.person);
        return note === t.note ? t : { ...t, note };
      }),
    }));
  }
  void flushStorage();
  haptic.success();
  toast({ message: 'Loan updated', tone: 'success' });
}

export interface RepaymentInput {
  amount: number;
  accountId: string;
  date: string;
  note?: string;
  /** Income category for anything paid above what's owed. */
  extraCategoryId: string;
}

/**
 * Records money received back. Up to what's still owed repays the loan; anything above that is
 * saved as ordinary income in `extraCategoryId`, linked to the loan so it shows in its history.
 */
export function recordRepayment(loanId: string, input: RepaymentInput): void {
  const summary = currentLoanSummary(loanId);
  if (!summary || summary.status === 'writtenOff') return changed();
  const { principal, extra } = planRepayment(summary.remaining, input.amount);
  const person = summary.loan.person;
  const ledger = useTransactionsStore.getState();
  const added: Transaction[] = [];
  if (principal > 0) {
    added.push(ledger.addTransaction({
      type: 'income',
      amount: principal,
      accountId: input.accountId,
      categoryId: LOAN_REPAID_CATEGORY_ID,
      date: input.date,
      note: withNote(repaymentNote(person), input.note),
      loanId,
    }));
  }
  if (extra > 0) {
    added.push(ledger.addTransaction({
      type: 'income',
      amount: extra,
      accountId: input.accountId,
      categoryId: input.extraCategoryId,
      date: input.date,
      note: withNote(extraNote(person), input.note),
      loanId,
    }));
  }
  if (added.length === 0) return;
  void flushStorage();
  haptic.success();
  const left = summary.remaining - principal;
  toast({
    message: left === 0 ? `${person} paid in full` : `${money(principal)} received · ${money(left)} left`,
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      if (!removeAdded(added)) changed();
    },
  });
}

/** Closes the loan without the rest being paid. Balances don't change; reminders stop. */
export function writeOffWithUndo(id: string): void {
  const prev = currentLoan(id);
  if (!prev || prev.writtenOffAt) return;
  useLoansStore.getState().setWrittenOff(id, nowISO());
  const updated = currentLoan(id);
  haptic.success();
  toast({
    message: `Loan to ${prev.person} written off`,
    actionLabel: 'Undo',
    onAction: () => {
      if (!updated || currentLoan(id) !== updated) return changed();
      useLoansStore.setState((s) => ({ loans: s.loans.map((l) => (l === updated ? prev : l)) }));
    },
  });
}

/** Undoes a write-off later on (e.g. they paid after all). */
export function reopenLoan(id: string): void {
  const prev = currentLoan(id);
  if (!prev?.writtenOffAt) return;
  useLoansStore.getState().setWrittenOff(id, null);
  haptic.success();
  toast({ message: `Loan to ${prev.person} reopened`, tone: 'success' });
}

/**
 * Deletes a loan and its lending and repayment entries (card balances go back to how they were).
 * Extra income received with it stays as ordinary income.
 */
export function deleteLoanWithUndo(id: string): void {
  const loan = currentLoan(id);
  if (!loan) return;
  const before = useTransactionsStore.getState().transactions;
  const linked = before.filter((t) => t.loanId === id);
  const principal = new Set(linked.filter(isLoanPrincipal).map((t) => t.id));
  const unlinked = new Map<string, Transaction>();
  useTransactionsStore.setState((s) => ({
    transactions: s.transactions.flatMap((t) => {
      if (t.loanId !== id) return [t];
      if (principal.has(t.id)) return [];
      const { loanId: _drop, ...rest } = t;
      unlinked.set(t.id, rest);
      return [rest];
    }),
  }));
  useLoansStore.getState().removeLoan(id);
  void flushStorage();
  haptic.warning();
  toast({
    message: `Loan to ${loan.person} deleted`,
    tone: 'danger',
    actionLabel: 'Undo',
    onAction: () => {
      const store = useTransactionsStore.getState();
      // Only if the extras weren't edited meanwhile; the removed entries go back as they were.
      const current = new Map(store.transactions.map((t) => [t.id, t]));
      if ([...unlinked].some(([txId, tx]) => current.get(txId) !== tx)) return changed();
      useLoansStore.getState().restoreLoan(loan);
      useTransactionsStore.setState((s) => ({
        transactions: [
          ...s.transactions.map((t) => (unlinked.has(t.id) ? linked.find((l) => l.id === t.id)! : t)),
          ...linked.filter((t) => principal.has(t.id) && !current.has(t.id)),
        ],
      }));
    },
  });
}
