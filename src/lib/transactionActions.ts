import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Transaction } from '../types/models';
import { haptic } from './haptics';

/** Deletes immediately and offers Undo via toast. */
export function deleteTransactionWithUndo(tx: Transaction): void {
  const removed = useTransactionsStore.getState().removeTransaction(tx.id);
  if (!removed) return;
  haptic.warning();
  useUIStore.getState().showToast({
    message: 'Transaction deleted',
    tone: 'danger',
    actionLabel: 'Undo',
    onAction: () => useTransactionsStore.getState().restoreTransaction(removed),
  });
}
