import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '../../components/transactions/TransactionForm';

export default function NewTransactionScreen() {
  const { accountId } = useLocalSearchParams<{ accountId?: string }>();
  return <TransactionForm initialAccountId={accountId} />;
}
