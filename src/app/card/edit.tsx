import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { CardDetailsForm, draftErrors, draftInterest, type CardDraft } from '../../components/cards/CardDetailsForm';
import { StickyFooter } from '../../components/StickyFooter';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { CUSTOM_GRADIENTS, CUSTOM_PROVIDER_ID, getProvider, isCardPattern } from '../../constants/providers';
import { useAccount, useAccountBalance } from '../../hooks/useBalances';
import { haptic } from '../../lib/haptics';
import { centavosToInput } from '../../lib/money';
import { ensureReminderPermission } from '../../lib/reminders';
import { useAccountsStore } from '../../store/accountsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';

/** Edit a card (modal over the card screen). Pockets have their own form at /card/pocket. */
export default function EditCardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useAccount(id);
  // Keep the first snapshot so the form doesn't reset while it's open.
  const [account] = useState(live);
  if (!account || account.parentId !== undefined) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Edit card" />
        <EmptyState icon="card-outline" title="Card not found" message="It may have been deleted." />
      </View>
    );
  }
  return <EditCardForm account={account} />;
}

function EditCardForm({ account }: { account: Account }) {
  const balance = useAccountBalance(account.id);
  const update = useAccountsStore((s) => s.updateAccount);
  const [showErrors, setShowErrors] = useState(false);
  const [draft, setDraft] = useState<CardDraft>(() => ({
    providerId: account.providerId,
    name: account.name,
    startingBalance: account.startingBalance === 0 ? '' : centavosToInput(Math.abs(account.startingBalance)),
    kind: account.kind,
    last4: account.last4 ?? '',
    customGradient: account.customGradient ?? CUSTOM_GRADIENTS[1]!,
    customPattern: isCardPattern(account.customPattern) ? account.customPattern : getProvider(CUSTOM_PROVIDER_ID).pattern,
    interestOn: account.interest !== undefined,
    interestRate: account.interest ? String(account.interest.rate) : '',
  }));

  const save = () => {
    if (Object.keys(draftErrors(draft)).length > 0) {
      setShowErrors(true);
      haptic.error();
      return;
    }
    const isCustom = account.providerId === CUSTOM_PROVIDER_ID;
    // The opening balance isn't editable here; Match bank records corrections instead.
    update(account.id, {
      name: draft.name,
      kind: draft.kind,
      last4: draft.last4,
      ...(isCustom ? { customGradient: draft.customGradient, customPattern: draft.customPattern } : null),
      interest: draftInterest(draft),
    });
    if (draftInterest(draft) && !account.interest) void ensureReminderPermission();
    haptic.success();
    useUIStore.getState().showToast({ message: 'Card updated', tone: 'success' });
    router.back();
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Edit card" />
      <CardDetailsForm draft={draft} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} showErrors={showErrors} existingBalance={balance} />
      <StickyFooter>
        <Button label="Save changes" icon="checkmark" size="lg" onPress={save} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
