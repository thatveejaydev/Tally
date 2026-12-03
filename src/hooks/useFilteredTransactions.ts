import { useMemo } from 'react';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { categoryPathName } from '../lib/categoryTree';
import { matchesQuery, sortedNewestFirst } from '../lib/selectors';
import type { Transaction } from '../types/models';

export interface TransactionFilter {
  /** Only transactions touching this account (as source or destination). */
  accountId?: string | null;
  query?: string;
  limit?: number;
}

/** Newest-first transactions, filtered by account and/or free-text query. Read-only. */
export function useFilteredTransactions(filter: TransactionFilter = {}): readonly Transaction[] {
  const { accountId, query, limit } = filter;
  const searching = query !== undefined && query.trim() !== '';
  const transactions = useTransactionsStore((s) => s.transactions);
  // Names only matter while searching, so category/account edits don't re-filter otherwise.
  const categories = useCategoriesStore((s) => (searching ? s.categories : null));
  const accounts = useAccountsStore((s) => (searching ? s.accounts : null));

  return useMemo(() => {
    // One shared sort per store snapshot (Overview, card screens and the full list all use it).
    let list: readonly Transaction[] = sortedNewestFirst(transactions);
    if (accountId) list = list.filter((t) => t.accountId === accountId || t.toAccountId === accountId);
    if (searching && categories && accounts) {
      // "Food › Groceries", so searching a parent's name also finds its sub-categories.
      const byId = new Map(categories.map((c) => [c.id, c]));
      const catName = new Map(categories.map((c) => [c.id, categoryPathName(byId, c.id)]));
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
  }, [transactions, categories, accounts, accountId, query, searching, limit]);
}
