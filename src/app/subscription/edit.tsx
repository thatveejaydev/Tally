import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SubscriptionForm } from '../../components/subscriptions/SubscriptionForm';
import { EmptyState } from '../../components/ui/EmptyState';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { useSubscription } from '../../hooks/useSubscriptions';

export default function EditSubscriptionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useSubscription(id);
  // Keep the first snapshot so the form doesn't reset while it's open.
  const [snapshot] = useState(live);
  const sub = snapshot ?? live;
  if (!sub) {
    return (
      <View style={{ flex: 1 }}>
        <ModalHeader title="Edit subscription" />
        <EmptyState icon="repeat" title="Subscription not found" message="It may have been deleted." />
      </View>
    );
  }
  return <SubscriptionForm key={sub.id} existing={sub} />;
}
