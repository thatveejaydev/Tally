import { useMemo } from 'react';
import { buildAccountLabelMap } from '../lib/accountLabels';
import { computeBalances, computeTotalBalance } from '../lib/balance';
import { accountLabel, spendableSplit, withPocketsGrouped } from '../lib/pockets';
import { sortAccounts, useAccountsStore } from '../store/accountsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import type { Account, Transaction } from '../types/models';

/**
 * Shared cache: every card on screen calls this hook, so compute balances once per
 * store change instead of once per card. Store arrays are immutable, so identity is enough.
 */
let cache: { accounts: Account[]; transactions: Transaction[]; balances: Record<string, number> } | null = null;

function sharedBalances(accounts: Account[], transactions: Transaction[]): Record<string, number> {
  if (cache?.accounts !== accounts || cache.transactions !== transactions) {
    cache = { accounts, transactions, balances: computeBalances(accounts, transactions) };
  }
  return cache.balances;
}

/** Live derived balances for every account (centavos). */
export function useBalances(): Record<string, number> {
  const accounts = useAccountsStore((s) => s.accounts);
  const transactions = useTransactionsStore((s) => s.transactions);
  return sharedBalances(accounts, transactions);
}

export function useAccountBalance(accountId: string | undefined): number {
  const balances = useBalances();
  return accountId ? (balances[accountId] ?? 0) : 0;
}

export function useTotalBalance(): number {
  const accounts = useAccountsStore((s) => s.accounts);
  const balances = useBalances();
  return useMemo(() => computeTotalBalance(accounts, balances), [accounts, balances]);
}

/**
 * Accounts in manual order, each card followed by its pockets, split into active and archived.
 * `cards` / `archivedCards` leave pockets out (they're drawn inside their card).
 */
export function useSortedAccounts(): {
  active: Account[];
  archived: Account[];
  all: Account[];
  cards: Account[];
  archivedCards: Account[];
} {
  const accounts = useAccountsStore((s) => s.accounts);
  return useMemo(() => {
    const all = withPocketsGrouped(sortAccounts(accounts));
    const active = all.filter((a) => !a.archived);
    const archived = all.filter((a) => a.archived);
    return {
      all,
      active,
      archived,
      cards: active.filter((a) => a.parentId === undefined),
      archivedCards: archived.filter((a) => a.parentId === undefined),
    };
  }, [accounts]);
}

/** Spendable vs. set-aside totals (non-spendable pockets such as savings). */
export function useSpendableSplit(): { spendable: number; saved: number } {
  const accounts = useAccountsStore((s) => s.accounts);
  const balances = useBalances();
  return useMemo(() => spendableSplit(accounts, balances), [accounts, balances]);
}

let labelCache: {
  accounts: Account[];
  labels: ReadonlyMap<string, string>;
  labeler: (a: Account | undefined, fallback?: string) => string;
} | null = null;

function sharedLabelCache(accounts: Account[]) {
  if (labelCache?.accounts !== accounts) {
    const labels = buildAccountLabelMap(accounts);
    const labeler = (a: Account | undefined, fallback = ''): string => {
      if (!a) return fallback;
      return labels.get(a.id) ?? accountLabel(a, accounts);
    };
    labelCache = { accounts, labels, labeler };
  }
  return labelCache;
}

/** O(1) lookup for a single account's display label; only re-renders when that label changes. */
export function useAccountLabel(id: string | undefined, fallback = ''): string {
  return useAccountsStore((s) => (id ? (sharedLabelCache(s.accounts).labels.get(id) ?? fallback) : fallback));
}

/** Labels for pickers and rows: "Maya · Savings" for pockets (precomputed Map per accounts change). */
export function useAccountLabeler(): (a: Account | undefined, fallback?: string) => string {
  const accounts = useAccountsStore((s) => s.accounts);
  return sharedLabelCache(accounts).labeler;
}

export function useAccount(id: string | undefined): Account | undefined {
  return useAccountsStore((s) => (id ? s.accounts.find((a) => a.id === id) : undefined));
}
