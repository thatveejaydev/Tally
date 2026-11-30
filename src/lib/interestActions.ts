import { useAccountsStore } from '../store/accountsStore';
import { useTransactionsStore, type TransactionInput } from '../store/transactionsStore';
import { computeAccountBalance } from './balance';
import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID, ADJUSTMENT_NOTE, INTEREST_CATEGORY_ID, monthKey } from './interest';
import type { Account } from '../types/models';

export interface BalanceUpdateResult {
  interest: number;
  adjustment: number;
  /**
   * Removes exactly the entries this match recorded and restores the previous check time.
   * False (and nothing changes) if any of them was edited or removed since, or the account was
   * matched again: a later reconciliation stays authoritative.
   */
  undo: () => boolean;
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
  const created = add.map((input) => store.addTransaction(input));
  const prevCheckedAt = currentCheckedAt(account.id);

  // The balance now matches the bank, which clears the interest reminder.
  markBalanceChecked(account, now);
  const checkedAt = currentCheckedAt(account.id);

  const undo = (): boolean => {
    const ledger = useTransactionsStore.getState();
    // Store transactions are replaced, never mutated: identity means "unchanged since".
    if (!created.every((tx) => ledger.transactions.includes(tx))) return false;
    if (currentCheckedAt(account.id) !== checkedAt) return false;
    ledger.applyBatch({ remove: created.map((tx) => tx.id) });
    restoreCheckedAt(account.id, prevCheckedAt);
    return true;
  };
  return { interest: interestAmount, adjustment, undo };
}

function currentCheckedAt(accountId: string): string | undefined {
  return useAccountsStore.getState().accounts.find((a) => a.id === accountId)?.interest?.checkedAt;
}

/** Puts back the check time from before a match (or none). */
function restoreCheckedAt(accountId: string, checkedAt: string | undefined): void {
  useAccountsStore.setState((s) => ({
    accounts: s.accounts.map((a) => {
      if (a.id !== accountId || !a.interest) return a;
      const { checkedAt: _now, ...interest } = a.interest;
      return { ...a, interest: checkedAt ? { ...interest, checkedAt } : interest };
    }),
  }));
}

/**
 * Records that the user compared this account with the bank, which clears the interest
 * reminder. Also used when the bank already matches Tally, so nothing needs recording.
 */
export function markBalanceChecked(account: Account, now: Date = new Date()): void {
  if (account.interest) useAccountsStore.getState().setInterestCheckedAt(account.id, now.toISOString());
}
