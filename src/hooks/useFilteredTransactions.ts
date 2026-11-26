import { useMemo } from 'react';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { matchesQuery, sortNewestFirst } from '../lib/selectors';
import type { Transaction } from '../types/models';

export interface TransactionFilter {
  /** Only transactions touching this account (as source or destination). */
  accountId?: string | null;
  query?: string;
  limit?: number;
}

/** Newest-first transactions, filtered by account and/or free-text query. */
export function useFilteredTransactions(filter: TransactionFilter = {}): Transaction[] {
  const transactions = useTransactionsStore((s) => s.transactions);
  const categories = useCategoriesStore((s) => s.categories);
  const accounts = useAccountsStore((s) => s.accounts);
  const { accountId, query, limit } = filter;

  return useMemo(() => {
    let list = sortNewestFirst(transactions);
    if (accountId) list = list.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
    if (query && query.trim() !== '') {
      const catName = new Map(categories.map((c) => [c.id, c.name]));
      const accName = new Map(accounts.map((a) => [a.id, a.name]));
      list = list.filter((t) =>
        matchesQuery(
          t,
          query,
          t.categoryId ? catName.get(t.categoryId) : undefined,
          [accName.get(t.accountId) ?? '', t.toAccountId ? (accName.get(t.toAccountId) ?? '') : ''],
        ),
      );
    }
    return limit !== undefined ? list.slice(0, limit) : list;
  }, [transactions, categories, accounts, accountId, query, limit]);
}
