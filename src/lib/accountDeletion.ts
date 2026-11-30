import type { Account, Transaction } from '../types/models.ts';
import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID } from './interest.ts';

/** Preserve the exact ledger effect on surviving accounts, including outbound fees. */
export function ledgerAfterAccountDeletion(
  transactions: readonly Transaction[],
  accounts: readonly Account[],
  removedIds: ReadonlySet<string>,
  feeCategoryId: string | undefined,
  newFeeId: () => string,
): Transaction[] {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  return transactions.flatMap((tx): Transaction[] => {
    const fromRemoved = removedIds.has(tx.accountId);
    const toRemoved = tx.toAccountId !== undefined && removedIds.has(tx.toAccountId);
    if (!fromRemoved && !toRemoved) return [tx];
    if (tx.type !== 'transfer' || fromRemoved === toRemoved || !tx.toAccountId) return [];

    const removedId = fromRemoved ? tx.accountId : tx.toAccountId;
    const accountId = fromRemoved ? tx.toAccountId : tx.accountId;
    if (!byId.has(accountId)) return [];
    const counterparty = `${fromRemoved ? 'from' : 'to'} deleted card ${byId.get(removedId)?.name ?? removedId}`;
    const { id, date, createdAt, updatedAt, amount } = tx;
    const principal: Transaction = {
      id, date, createdAt, updatedAt, amount, accountId,
      note: `Transfer ${counterparty}`,
      type: fromRemoved ? 'income' : 'expense',
      categoryId: fromRemoved ? ADJUST_IN_CATEGORY_ID : ADJUST_OUT_CATEGORY_ID,
    };
    const fee = tx.transferFee ?? 0;
    if (fromRemoved || fee === 0) return [principal];
    return [principal, {
      id: newFeeId(), date, createdAt, updatedAt, accountId,
      type: 'expense', amount: fee, categoryId: feeCategoryId, note: `Fee for transfer ${counterparty}`,
    }];
  });
}
