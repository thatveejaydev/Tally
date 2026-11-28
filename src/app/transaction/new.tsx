import { useLocalSearchParams } from 'expo-router';
import { TransactionForm } from '../../components/transactions/TransactionForm';
import type { TransactionType } from '../../types/models';

const TYPES: readonly TransactionType[] = ['expense', 'income', 'transfer'];

/**
 * Also the target of the home-screen widget and app-icon shortcuts:
 * tally://transaction/new?type=expense|income|transfer
 */
export default function NewTransactionScreen() {
  const { accountId, toAccountId, type } = useLocalSearchParams<{ accountId?: string; toAccountId?: string; type?: string }>();
  const initialType = TYPES.find((t) => t === type);
  return <TransactionForm initialAccountId={accountId} initialToAccountId={toAccountId} initialType={initialType} />;
}
