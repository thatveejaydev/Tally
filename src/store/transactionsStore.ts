import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Transaction, TransactionType } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';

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
  /** With subscriptionId: the price of this charge in the subscription's currency. */
  subscriptionPrice?: number;
}

interface TransactionsState {
  transactions: Transaction[];
  addTransaction: (input: TransactionInput) => Transaction;
  updateTransaction: (id: string, input: TransactionInput) => void;
  removeTransaction: (id: string) => Transaction | undefined;
  /** Re-inserts a previously removed transaction (Undo). */
  restoreTransaction: (tx: Transaction) => void;
  removeByAccount: (accountId: string) => void;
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
  return {
    ...base,
    ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : null),
    ...(input.type === 'expense' && input.subscriptionId ? { subscriptionId: input.subscriptionId } : null),
    ...(input.type === 'expense' && input.subscriptionId && input.subscriptionPrice !== undefined
      ? { subscriptionPrice: Math.abs(Math.round(input.subscriptionPrice)) }
      : null),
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
                  // The edit form doesn't know about subscriptions; keep the link while it's still an expense.
                  ...normalizeTransactionInput({ subscriptionId: t.subscriptionId, subscriptionPrice: t.subscriptionPrice, ...input }),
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

      removeByAccount: (accountId) =>
        set((s) => ({
          transactions: s.transactions.filter(
            (t) => t.accountId !== accountId && t.toAccountId !== accountId,
          ),
        })),

      reassignCategory: (fromCategoryId, toCategoryId) =>
        set((s) => ({
          transactions: s.transactions.map((t) =>
            t.categoryId === fromCategoryId ? { ...t, categoryId: toCategoryId, updatedAt: nowISO() } : t,
          ),
        })),

      replaceAll: (transactions) => set({ transactions }),
    }),
    {
      name: STORAGE_KEYS.transactions,
      version: 1,
      storage: asyncJSONStorage<Pick<TransactionsState, 'transactions'>>(),
      partialize: (s) => ({ transactions: s.transactions }),
    },
  ),
);
