import { Alert } from 'react-native';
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

/**
 * Asks for confirmation, then deletes with an Undo toast.
 * `onConfirm` runs right before the delete (e.g. to close the screen showing it).
 */
export function confirmDeleteTransaction(tx: Transaction, opts: { onConfirm?: () => void; onCancel?: () => void } = {}): void {
  Alert.alert(
    'Delete transaction?',
    'Account balances will update immediately. You can undo right after.',
    [
      { text: 'Cancel', style: 'cancel', onPress: opts.onCancel },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          opts.onConfirm?.();
          deleteTransactionWithUndo(tx);
        },
      },
    ],
    { cancelable: true, onDismiss: opts.onCancel },
  );
}
