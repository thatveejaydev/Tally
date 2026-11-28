import { AppState } from 'react-native';
import { useAccountsStore } from '../store/accountsStore';
import { useTransactionsStore, type TransactionInput } from '../store/transactionsStore';
import { computeAccountBalance } from './balance';
import {
  ADJUST_IN_CATEGORY_ID,
  ADJUST_OUT_CATEGORY_ID,
  ADJUSTMENT_NOTE,
  balanceAt,
  INTEREST_CATEGORY_ID,
  interestFor,
  monthKey,
  pendingEstimates,
  periodsDue,
  planInterestTotal,
  planInterestUpdate,
} from './interest';
import type { Account, Transaction } from '../types/models';

/**
 * Adds the month-end interest estimate for every account that earns interest, catching up on
 * months missed while the app was closed. Safe to call often: each month is posted once.
 */
export function postDueInterest(now: Date = new Date()): void {
  const accounts = useAccountsStore.getState().accounts.filter((a) => !a.archived && a.interest);
  for (const account of accounts) {
    const periods = periodsDue(account.interest!, now);
    if (periods.length === 0) continue;
    // Later months earn on the earlier estimates too, so keep a running list.
    const txs: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId' | 'transferFee' | 'date'>[] = [
      ...useTransactionsStore.getState().transactions,
    ];
    const add: TransactionInput[] = [];
    for (const p of periods) {
      const amount = interestFor(balanceAt(account, txs as Transaction[], p.postAt), account.interest!, p.days);
      if (amount <= 0) continue;
      const input: TransactionInput = {
        type: 'income',
        amount,
        accountId: account.id,
        categoryId: INTEREST_CATEGORY_ID,
        date: p.postAt.toISOString(),
        interestMonth: p.month,
        estimated: true,
      };
      add.push(input);
      txs.push(input);
    }
    if (add.length > 0) useTransactionsStore.getState().applyBatch({ add });
    useAccountsStore.getState().setInterestPostedThrough(account.id, periods[periods.length - 1]!.month);
  }
}

/** Accounts with estimated interest waiting to be checked against the bank. */
export function accountsNeedingInterestUpdate(accounts: readonly Account[], transactions: readonly Transaction[]): Account[] {
  return accounts.filter((a) => !a.archived && a.interest && pendingEstimates(transactions, a.id).length > 0);
}

export type BalanceUpdateMode = 'interest' | 'adjustment';

export interface BalanceUpdateResult {
  interest: number;
  adjustment: number;
}

/**
 * Brings an account in line with the balance shown in the bank app. In 'interest' mode the
 * difference corrects the pending estimates (or becomes this month's interest); in
 * 'adjustment' mode it's recorded as a plain balance adjustment.
 */
export function updateAccountBalance(account: Account, actual: number, mode: BalanceUpdateMode, now: Date = new Date()): BalanceUpdateResult {
  const store = useTransactionsStore.getState();
  const diff = actual - computeAccountBalance(account, store.transactions);
  const date = now.toISOString();
  const adjustmentInput = (signed: number): TransactionInput => ({
    type: signed > 0 ? 'income' : 'expense',
    amount: Math.abs(signed),
    accountId: account.id,
    categoryId: signed > 0 ? ADJUST_IN_CATEGORY_ID : ADJUST_OUT_CATEGORY_ID,
    date,
    note: ADJUSTMENT_NOTE,
  });

  // Either way the balance now matches the bank, which clears the interest reminder.
  if (account.interest) useAccountsStore.getState().setInterestCheckedAt(account.id, date);

  if (mode === 'adjustment') {
    if (diff !== 0) store.applyBatch({ add: [adjustmentInput(diff)] });
    return { interest: 0, adjustment: diff };
  }

  const estimates = pendingEstimates(store.transactions, account.id);
  const plan = planInterestUpdate(diff, estimates);
  const month = monthKey(now);
  const add: TransactionInput[] = [];
  if (plan.addInterest > 0) {
    add.push({ type: 'income', amount: plan.addInterest, accountId: account.id, categoryId: INTEREST_CATEGORY_ID, date, interestMonth: month });
  }
  if (plan.adjustment !== 0) add.push(adjustmentInput(plan.adjustment));
  store.applyBatch({
    add,
    update: plan.update.map((u) => ({ id: u.id, patch: { amount: u.amount, estimated: false } })),
    remove: plan.remove,
  });
  // This month now has its interest; don't add an estimate for it at month end.
  if (plan.addInterest > 0 && account.interest) useAccountsStore.getState().setInterestPostedThrough(account.id, month);
  return { interest: planInterestTotal(plan), adjustment: plan.adjustment };
}

/** Posts estimates on launch, when the app returns to the foreground, and when settings change. */
export function startInterest(): () => void {
  postDueInterest();
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') postDueInterest();
  });
  const unsub = useAccountsStore.subscribe((s, prev) => {
    if (s.accounts !== prev.accounts) postDueInterest();
  });
  return () => {
    appState.remove();
    unsub();
  };
}
