import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Transaction, TransactionType } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { confirmEstimate, migrateLegacyAdjustment } from '../lib/interest';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { billingDayKey } from '../lib/dates';

/** Brings a stored (or imported) transaction up to date. */
const migrateTransaction = (t: Transaction): Transaction => confirmEstimate(migrateLegacyAdjustment(
  t.subscriptionChargeDate ? { ...t, subscriptionChargeDate: billingDayKey(t.subscriptionChargeDate) } : t,
));

export interface TransactionInput {
  type: TransactionType;
  amount: number;
  accountId: string;
  toAccountId?: string;
  transferFee?: number;
  categoryId?: string;
  date: string;
  note?: string;
  /** Expense only: the subscription this pays. */
  subscriptionId?: string;
  subscriptionChargeDate?: string;
  /** With subscriptionId: the price of this charge in the subscription's currency. */
  subscriptionPrice?: number;
  /** Income only: interest month ('yyyy-MM'). */
  interestMonth?: string;
  /** Expense/income only: the loan this lends, repays or (extra income) came with. */
  loanId?: string;
}

interface TransactionsState {
  transactions: Transaction[];
  addTransaction: (input: TransactionInput) => Transaction;
  updateTransaction: (id: string, input: TransactionInput) => void;
  removeTransaction: (id: string) => Transaction | undefined;
  /** Re-inserts a previously removed transaction (Undo). */
  restoreTransaction: (tx: Transaction) => void;
  /** Adds, changes and removes several transactions in one update (interest reconciling). */
  applyBatch: (batch: { add?: TransactionInput[]; update?: { id: string; patch: Partial<TransactionInput> }[]; remove?: string[] }) => void;
  reassignCategory: (fromCategoryId: string, toCategoryId: string) => void;
  replaceAll: (transactions: Transaction[]) => void;
}

/** Strips fields that don't apply to the transaction type, and trims the note. */
export function normalizeTransactionInput(input: TransactionInput): TransactionInput {
  const note = input.note?.trim();
  const base: TransactionInput = {
    type: input.type,
    amount: Math.abs(Math.round(input.amount)),
    accountId: input.accountId,
    date: input.date,
    ...(note ? { note } : null),
  };
  if (input.type === 'transfer') {
    return {
      ...base,
      ...(input.toAccountId !== undefined ? { toAccountId: input.toAccountId } : null),
      transferFee: Math.max(0, Math.round(input.transferFee ?? 0)),
      ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : null),
    };
  }
  const expenseFee = input.type === 'expense' ? Math.max(0, Math.round(input.transferFee ?? 0)) : 0;
  return {
    ...base,
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : null),
    ...(expenseFee > 0 ? { transferFee: expenseFee } : null),
    ...(input.type === 'expense' && input.subscriptionId ? { subscriptionId: input.subscriptionId } : null),
    ...(input.type === 'expense' && input.subscriptionId && input.subscriptionChargeDate
      ? { subscriptionChargeDate: billingDayKey(input.subscriptionChargeDate) }
      : null),
    ...(input.type === 'expense' && input.subscriptionId && input.subscriptionPrice !== undefined
      ? { subscriptionPrice: Math.abs(Math.round(input.subscriptionPrice)) }
      : null),
    ...(input.type === 'income' && input.interestMonth ? { interestMonth: input.interestMonth } : null),
    ...(input.loanId ? { loanId: input.loanId } : null),
  };
}

export const useTransactionsStore = create<TransactionsState>()(
  persist(
    (set) => ({
      transactions: [],

      addTransaction: (input) => {
        const ts = nowISO();
        const tx: Transaction = {
          ...normalizeTransactionInput(input),
          id: newId(),
          createdAt: ts,
          updatedAt: ts,
        };
        set((s) => ({ transactions: [...s.transactions, tx] }));
        return tx;
      },

      updateTransaction: (id, input) =>
        set((s) => ({
          transactions: s.transactions.map((t) =>
            t.id === id
              ? {
                  // The edit form doesn't know about subscriptions, interest or loans; keep those links
                  // while the type still fits. Editing an interest estimate by hand makes it an actual amount.
                  ...normalizeTransactionInput({
                    subscriptionId: t.subscriptionId,
                    subscriptionChargeDate: t.subscriptionChargeDate,
                    subscriptionPrice: t.subscriptionPrice,
                    interestMonth: t.interestMonth,
                    loanId: t.loanId,
                    ...input,
                  }),
                  id,
                  createdAt: t.createdAt,
                  updatedAt: nowISO(),
                }
              : t,
          ),
        })),

      removeTransaction: (id) => {
        let removed: Transaction | undefined;
        set((s) => {
          removed = s.transactions.find((t) => t.id === id);
          return { transactions: s.transactions.filter((t) => t.id !== id) };
        });
        return removed;
      },

      restoreTransaction: (tx) =>
        set((s) =>
          s.transactions.some((t) => t.id === tx.id) ? s : { transactions: [...s.transactions, tx] },
        ),

      reassignCategory: (fromCategoryId, toCategoryId) =>
        set((s) => ({
          transactions: s.transactions.map((t) =>
            t.categoryId === fromCategoryId ? { ...t, categoryId: toCategoryId, updatedAt: nowISO() } : t,
          ),
        })),

      applyBatch: ({ add = [], update = [], remove = [] }) =>
        set((s) => {
          const ts = nowISO();
          const patches = new Map(update.map((u) => [u.id, u.patch]));
          const gone = new Set(remove);
          const next = s.transactions
            .filter((t) => !gone.has(t.id))
            .map((t) => {
              const patch = patches.get(t.id);
              if (!patch) return t;
              const merged = { ...t, ...patch };
              return { ...normalizeTransactionInput(merged), id: t.id, createdAt: t.createdAt, updatedAt: ts };
            });
          for (const input of add) next.push({ ...normalizeTransactionInput(input), id: newId(), createdAt: ts, updatedAt: ts });
          return { transactions: next };
        }),

      replaceAll: (transactions) => set({ transactions: transactions.map(migrateTransaction) }),
    }),
    {
      name: STORAGE_KEYS.transactions,
      version: 4,
      skipHydration: true,
      storage: asyncJSONStorage<Pick<TransactionsState, 'transactions'>>(),
      // v2: balance adjustments move from "Others" to their own category.
      // v3: interest estimates become ordinary interest entries.
      // v4: subscription billing dates use local calendar-day keys.
      migrate: (persisted) => {
        const s = persisted as Partial<Pick<TransactionsState, 'transactions'>> | undefined;
        return { transactions: (s?.transactions ?? []).map(migrateTransaction) };
      },
      partialize: (s) => ({ transactions: s.transactions }),
    },
  ),
);
