import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { LoanForm } from '../../components/loans/LoanForm';
import { EmptyState } from '../../components/ui/EmptyState';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { useLoansStore } from '../../store/loansStore';

export default function EditLoanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Snapshot once: saving changes the loan, which must not reset the form mid-close.
  const [loan] = useState(() => useLoansStore.getState().loans.find((l) => l.id === id));
  if (!loan) {
    return (
      <View style={{ flex: 1 }}>
        <ModalHeader title="Edit loan" />
        <EmptyState icon="people-outline" title="Loan not found" message="It may have been deleted." />
      </View>
    );
  }
  return <LoanForm existing={loan} />;
}
