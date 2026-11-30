import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '../../components/transactions/TransactionForm';
import { useTransactionsStore } from '../../store/transactionsStore';
import type { TransactionType } from '../../types/models';

const TYPES: readonly TransactionType[] = ['expense', 'income', 'transfer'];

/**
 * Also the target of the home-screen widget and app-icon shortcuts:
 * tally://transaction/new?type=expense|income|transfer
 * `duplicateOf=<id>` prefills the form from an existing transaction (Duplicate).
 */
export default function NewTransactionScreen() {
  const { accountId, toAccountId, type, duplicateOf } = useLocalSearchParams<{
    accountId?: string;
    toAccountId?: string;
    type?: string;
    duplicateOf?: string;
  }>();
  const initialType = TYPES.find((t) => t === type);
  // Snapshot once: later edits to the original shouldn't reset the form.
  const [template] = useState(() =>
    duplicateOf ? useTransactionsStore.getState().transactions.find((t) => t.id === duplicateOf) : undefined,
  );
  return (
    <TransactionForm
      template={template}
      initialAccountId={accountId}
      initialToAccountId={toAccountId}
      initialType={initialType}
    />
  );
}
