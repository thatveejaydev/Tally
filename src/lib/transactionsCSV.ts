import { format } from 'date-fns';
import type { Account, Category, Loan, Subscription, Transaction } from '../types/models.ts';
import { centavosToInput } from './money.ts';
import { accountLabel } from './pockets.ts';

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildTransactionsCSV({
  accounts: allAccounts, categories: allCategories, subscriptions: allSubscriptions, transactions, loans: allLoans = [], currency,
}: {
  accounts: readonly Account[];
  categories: readonly Category[];
  subscriptions: readonly Subscription[];
  transactions: readonly Transaction[];
  loans?: readonly Loan[];
  currency: string;
}): string {
  const accounts = new Map(allAccounts.map((a) => [a.id, accountLabel(a, allAccounts)]));
  const categories = new Map(allCategories.map((c) => [c.id, c]));
  const parentName = (id: string | undefined): string => {
    const parentId = id ? categories.get(id)?.parentId : undefined;
    return parentId ? (categories.get(parentId)?.name ?? '') : '';
  };
  const subscriptions = new Map(allSubscriptions.map((s) => [s.id, s.name]));
  const loans = new Map(allLoans.map((l) => [l.id, l.person]));
  const header = ['Date', 'Time', 'Type', 'Amount', 'Currency', 'Account', 'To Account', 'Fee', 'Category', 'Parent Category', 'Note', 'Subscription', 'Loan'];
  const rows = [...transactions]
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
    .map((t) => {
      const d = new Date(t.date);
      return [
        format(d, 'yyyy-MM-dd'),
        format(d, 'HH:mm'),
        t.type,
        centavosToInput(t.amount),
        currency,
        accounts.get(t.accountId) ?? '',
        t.toAccountId ? (accounts.get(t.toAccountId) ?? '') : '',
        t.type === 'transfer' || (t.type === 'expense' && (t.transferFee ?? 0) > 0) ? centavosToInput(t.transferFee ?? 0) : '',
        t.categoryId ? (categories.get(t.categoryId)?.name ?? '') : t.type === 'transfer' ? 'Transfer' : '',
        parentName(t.categoryId),
        t.note ?? '',
        t.subscriptionId ? (subscriptions.get(t.subscriptionId) ?? '') : '',
        t.loanId ? (loans.get(t.loanId) ?? '') : '',
      ]
        .map(csvCell)
        .join(',');
    });
  // BOM so Excel opens UTF-8 (₱) correctly.
  return `﻿${[header.join(','), ...rows].join('\r\n')}`;
}
