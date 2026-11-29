import { useAccountsStore } from '../store/accountsStore';
import { useTransactionsStore, type TransactionInput } from '../store/transactionsStore';
import { computeAccountBalance } from './balance';
import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID, ADJUSTMENT_NOTE, INTEREST_CATEGORY_ID, monthKey } from './interest';
import type { Account } from '../types/models';

export interface BalanceUpdateResult {
  interest: number;
  adjustment: number;
}

/**
 * Brings an account in line with the balance shown in the bank app. `interest` is how much of
 * the difference is interest (from planBalanceMatch, possibly edited by the user); whatever is
 * left is recorded as a balance adjustment.
 */
export function updateAccountBalance(account: Account, actual: number, interest: number, now: Date = new Date()): BalanceUpdateResult {
  const store = useTransactionsStore.getState();
  const diff = actual - computeAccountBalance(account, store.transactions);
  const date = now.toISOString();
  const interestAmount = Math.max(0, interest);
  const adjustment = diff - interestAmount;

  const add: TransactionInput[] = [];
  if (interestAmount > 0) {
    add.push({ type: 'income', amount: interestAmount, accountId: account.id, categoryId: INTEREST_CATEGORY_ID, date, interestMonth: monthKey(now) });
  }
  if (adjustment !== 0) {
    add.push({
      type: adjustment > 0 ? 'income' : 'expense',
      amount: Math.abs(adjustment),
      accountId: account.id,
      categoryId: adjustment > 0 ? ADJUST_IN_CATEGORY_ID : ADJUST_OUT_CATEGORY_ID,
      date,
      note: ADJUSTMENT_NOTE,
    });
  }
  if (add.length > 0) store.applyBatch({ add });

  // The balance now matches the bank, which clears the interest reminder.
  if (account.interest) useAccountsStore.getState().setInterestCheckedAt(account.id, date);
  return { interest: interestAmount, adjustment };
}
