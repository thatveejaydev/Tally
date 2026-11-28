import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '../../components/transactions/TransactionForm';
import { EmptyState } from '../../components/ui/EmptyState';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { useTransactionsStore } from '../../store/transactionsStore';

export default function EditTransactionScreen() {
  const { id, action } = useLocalSearchParams<{ id: string; action?: string }>();
  const live = useTransactionsStore((s) => s.transactions.find((t) => t.id === id));
  // Keep the first snapshot so the form doesn't reset (or vanish mid-animation after a delete).
  const [snapshot] = useState(live);
  const tx = snapshot ?? live;
  if (!tx) {
    return (
      <View style={{ flex: 1 }}>
        <ModalHeader title="Edit Transaction" />
        <EmptyState icon="receipt-outline" title="Transaction not found" message="It may have been deleted." />
      </View>
    );
  }
  return <TransactionForm key={tx.id} existing={tx} reopenOnMount={action === 'reopen'} />;
}
