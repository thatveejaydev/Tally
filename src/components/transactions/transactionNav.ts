import { router } from 'expo-router';
import { deleteTransactionWithUndo } from '../../lib/transactionActions';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Transaction } from '../../types/models';

/** Row tap: show the details sheet (mounted once in the root layout). */
export function openTransaction(tx: Transaction, perspectiveAccountId?: string): void {
  useUIStore.getState().showTransactionDetails({ id: tx.id, perspectiveAccountId });
}

export function editTransaction(tx: Transaction): void {
  router.push({ pathname: '/transaction/[id]', params: { id: tx.id } });
}

/** New transaction prefilled from this one, dated now. */
export function duplicateTransaction(tx: Transaction): void {
  router.push({ pathname: '/transaction/new', params: { duplicateOf: tx.id } });
}

/** Deletes with Undo; a payment of an existing subscription opens the reopen-or-delete choice instead. */
export function requestDeleteTransaction(tx: Transaction): void {
  // Read at action time, so rows don't subscribe to the subscriptions store just for this.
  const canReopen =
    tx.type === 'expense' &&
    tx.subscriptionId !== undefined &&
    useSubscriptionsStore.getState().subscriptions.some((sub) => sub.id === tx.subscriptionId);
  if (canReopen) {
    router.push({ pathname: '/transaction/[id]', params: { id: tx.id, action: 'reopen' } });
  } else deleteTransactionWithUndo(tx);
}
