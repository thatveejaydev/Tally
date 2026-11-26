import { useMemo } from 'react';
import { computeBalances, computeTotalBalance } from '../lib/balance';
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

/** Accounts in manual order, split into active and archived. */
export function useSortedAccounts(): { active: Account[]; archived: Account[]; all: Account[] } {
  const accounts = useAccountsStore((s) => s.accounts);
  return useMemo(() => {
    const all = sortAccounts(accounts);
    return { all, active: all.filter((a) => !a.archived), archived: all.filter((a) => a.archived) };
  }, [accounts]);
}

export function useAccount(id: string | undefined): Account | undefined {
  return useAccountsStore((s) => (id ? s.accounts.find((a) => a.id === id) : undefined));
}
