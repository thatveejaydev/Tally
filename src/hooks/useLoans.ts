import { useMemo } from 'react';
import { groupLoans, loansNeedingAttention, owedTotals, summarizeLoans, type LoanSummary } from '../lib/loans';
import { useLoansStore } from '../store/loansStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useToday } from './useSubscriptions';

/** Every loan with what's lent, repaid and still owed. Statuses move on at midnight. */
export function useLoanSummaries(): LoanSummary[] {
  const loans = useLoansStore((s) => s.loans);
  const transactions = useTransactionsStore((s) => s.transactions);
  const today = useToday();
  return useMemo(() => (loans.length === 0 ? [] : summarizeLoans(loans, transactions, today)), [loans, transactions, today]);
}

export function useLoanSummary(id: string | undefined): LoanSummary | undefined {
  const all = useLoanSummaries();
  return useMemo(() => all.find((s) => s.loan.id === id), [all, id]);
}

export function useLoanGroups() {
  const all = useLoanSummaries();
  return useMemo(() => groupLoans(all), [all]);
}

export function useOwedTotals() {
  const all = useLoanSummaries();
  return useMemo(() => owedTotals(all), [all]);
}

/** Open loans due today or overdue (the Overview bell). */
export function useLoansNeedingAttention(): LoanSummary[] {
  const all = useLoanSummaries();
  return useMemo(() => loansNeedingAttention(all), [all]);
}
