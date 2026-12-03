import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '../../components/transactions/TransactionForm';
import { EmptyState } from '../../components/ui/EmptyState';
import { RouteSheet } from '../../components/ui/RouteSheet';
import { useTransactionsStore } from '../../store/transactionsStore';

export default function EditTransactionScreen() {
  const { id, action } = useLocalSearchParams<{ id: string; action?: string }>();
  const live = useTransactionsStore((s) => s.transactions.find((t) => t.id === id));
  // Keep the first snapshot so the form doesn't reset (or vanish mid-animation after a delete).
  const [snapshot] = useState(live);
  const tx = snapshot ?? live;
  if (!tx) {
    return (
      <RouteSheet>
        <View style={{ paddingVertical: 24 }}>
          <EmptyState icon="receipt-outline" title="Transaction not found" message="It may have been deleted." actionLabel="Close" onAction={() => router.back()} />
        </View>
      </RouteSheet>
    );
  }
  return <TransactionForm key={tx.id} existing={tx} reopenOnMount={action === 'reopen'} />;
}
