import { useMemo } from 'react';
import { computeBalances, computeTotalBalance } from '../lib/balance';
import { sortAccounts, useAccountsStore } from '../store/accountsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import type { Account } from '../types/models';

/** Live derived balances for every account (centavos). */
export function useBalances(): Record<string, number> {
  const accounts = useAccountsStore((s) => s.accounts);
  const transactions = useTransactionsStore((s) => s.transactions);
  return useMemo(() => computeBalances(accounts, transactions), [accounts, transactions]);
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
