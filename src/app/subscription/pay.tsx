import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AccountPicker } from '../../components/AccountPicker';
import { AmountInput } from '../../components/AmountInput';
import { DateField } from '../../components/DateField';
import { StickyFooter } from '../../components/StickyFooter';
import { SubscriptionAvatar } from '../../components/subscriptions/SubscriptionAvatar';
import { SectionLabel, ToggleRow } from '../../components/subscriptions/SubscriptionForm';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { spacing } from '../../constants/theme';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useFx, useSubscription, useSubscriptionMoney } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { centavosToInput, currencySymbol, parseToCentavos } from '../../lib/money';
import { defaultPaymentDate, payWithUndo, skipWithUndo } from '../../lib/subscriptionActions';
import {
  cycleLabel,
  estimatedHomeAmount,
  isForeign,
  nextChargeDate,
  pendingCount,
  relativeDayInline,
  subscriptionCurrency,
  subscriptionTitle,
} from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import type { Subscription } from '../../types/models';

/** Review and confirm one subscription charge (also opened from "due today" reminders). */
export default function PaySubscriptionScreen() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const live = useSubscription(id);
  // Snapshot: paying advances the subscription, which must not re-render this form mid-close.
  const [snapshot] = useState(live);
  const sub = snapshot ?? live;
  if (!sub) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Confirm payment" />
        <EmptyState icon="repeat" title="Subscription not found" message="It may have been deleted." />
      </View>
    );
  }
  if (sub.status === 'stopped') {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Confirm payment" />
        <View style={styles.stopped}>
          <EmptyState
            icon="pause-circle-outline"
            title={`${subscriptionTitle(sub)} is stopped`}
            message="This subscription is no longer active, so this charge can't be confirmed. Open the subscription to review or resume it."
          />
          <Button
            label="View subscription"
            icon="arrow-forward"
            onPress={() => router.replace({ pathname: '/subscription/[id]', params: { id: sub.id } })}
          />
        </View>
      </View>
    );
  }
  return <PayForm sub={sub} focusAmount={focus === 'amount'} />;
}

function PayForm({ sub, focusAmount }: { sub: Subscription; focusAmount?: boolean }) {
  const { colors } = useTheme();
  const money = useMoney();
  const price = useSubscriptionMoney();
  const { all } = useSortedAccounts();
  // Snapshot the app currency too, so the form can't change under the user.
  const [home] = useState(() => useSettingsStore.getState().currency);
  const foreign = isForeign(sub, home);
  const currency = subscriptionCurrency(sub, home);
  /** Expected card charge in the app currency (null = foreign and never paid before). */
  const fx = useFx();
  // Snapshot so the prefill doesn't change while the form is open.
  const [estimate] = useState(() => estimatedHomeAmount(sub, home, fx));
  const now = useMemo(() => new Date(), []);
  const chargeDate = nextChargeDate(sub);
  const pending = pendingCount(sub, now);
  const early = pending === 0;

  const selectable = useMemo(() => all.filter((a) => !a.archived || a.id === sub.accountId), [all, sub.accountId]);
  /** What the card was charged, in the app currency. */
  const [amount, setAmount] = useState(estimate !== null ? centavosToInput(estimate) : '');
  /** Foreign only: this charge's price in the subscription's currency. */
  const [priceInput, setPriceInput] = useState(centavosToInput(sub.amount));
  const [accountId, setAccountId] = useState<string | undefined>(() =>
    selectable.some((a) => a.id === sub.accountId && !a.archived) ? sub.accountId : selectable.find((a) => !a.archived)?.id,
  );
  const [date, setDate] = useState(() => defaultPaymentDate(sub, now));
  const [updatePrice, setUpdatePrice] = useState(true);
  const [submitted, setSubmitted] = useState(false);

  const amountCentavos = parseToCentavos(amount);
  const priceCentavos = foreign ? parseToCentavos(priceInput) : amountCentavos;
  const amountError =
    amountCentavos === null || amountCentavos <= 0
      ? foreign
        ? `Enter the amount charged in ${home}`
        : 'Enter an amount greater than 0'
      : null;
  const priceError = foreign && (priceCentavos === null || priceCentavos <= 0) ? `Enter the price in ${currency}` : null;
  const accountError = !accountId || !selectable.some((a) => a.id === accountId) ? 'Choose the card it was paid from' : null;
  const priceChanged = priceCentavos !== null && priceCentavos > 0 && priceCentavos !== sub.amount;
  const error = amountError ?? priceError ?? accountError;

  const pay = () => {
    setSubmitted(true);
    if (error || !accountId || amountCentavos === null || priceCentavos === null) {
      haptic.error();
      return;
    }
    payWithUndo(sub, {
      amount: amountCentavos,
      ...(foreign ? { price: priceCentavos } : null),
      accountId,
      date: date.toISOString(),
      updatePrice: priceChanged && updatePrice,
    });
    router.back();
  };

  const skip = () => {
    skipWithUndo(sub);
    router.back();
  };

  const status = early
    ? `Next charge ${relativeDayInline(chargeDate, now)} · paying ahead`
    : `Due ${relativeDayInline(chargeDate, now)}${pending > 1 ? ` · ${pending - 1} more after this` : ''}`;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Confirm payment" />
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.padded, styles.hero]}>
          <SubscriptionAvatar name={sub.name} size={56} />
          <AppText variant="heading" align="center" numberOfLines={2}>
            {subscriptionTitle(sub)}
          </AppText>
          <AppText variant="caption" color={early ? colors.textMuted : colors.warning} align="center">
            {status}
          </AppText>
          <AppText variant="caption" tone="subtle" align="center">
            Usually {price(sub, sub.amount)}
            {foreign && estimate !== null ? ` (about ${money(estimate)})` : ''} · {cycleLabel(sub.cycle, sub.interval)}
          </AppText>
        </View>

        <View style={styles.padded}>
          <AmountInput
            variant="hero"
            value={amount}
            onChangeText={setAmount}
            color={colors.expense}
            autoFocus={focusAmount || (foreign && estimate === null)}
            error={submitted || amount !== '' ? amountError : null}
            helper={
              foreign
                ? estimate === null
                  ? `What your card was charged in ${home}, including any fees`
                  : `Estimated from the exchange rate. Change it to what your card was actually charged.`
                : undefined
            }
            accessibilityLabel={foreign ? `Amount charged in ${home}` : 'Amount paid'}
          />
        </View>

        {foreign ? (
          <View style={styles.padded}>
            <AmountInput
              label={`Price in ${currency}`}
              value={priceInput}
              onChangeText={setPriceInput}
              currency={currency}
              error={submitted || priceInput !== '' ? priceError : null}
              helper={`Billed by the provider. Tally uses it with the ${currencySymbol(home)} amount to estimate future charges.`}
              accessibilityLabel={`Price in ${currency}`}
            />
          </View>
        ) : null}

        {priceChanged ? (
          <View style={styles.padded}>
            <ToggleRow
              label="Use as the new price"
              hint={`Future charges will be ${price(sub, priceCentavos ?? 0)} instead of ${price(sub, sub.amount)}`}
              value={updatePrice}
              onChange={setUpdatePrice}
            />
          </View>
        ) : null}

        <View style={styles.section}>
          <SectionLabel text="Paid from" inset />
          <AccountPicker label="Paid from" accounts={selectable} selectedId={accountId} onSelect={setAccountId} color={colors.expense} />
          {submitted && accountError ? (
            <AppText variant="caption" tone="danger" style={styles.padded}>
              {accountError}
            </AppText>
          ) : null}
        </View>

        <View style={[styles.padded, styles.section]}>
          <SectionLabel text="Date" />
          <DateField value={date} onChange={setDate} />
        </View>
      </ScrollView>

      <StickyFooter>
        {submitted && error ? (
          <AppText variant="caption" tone="danger" align="center">
            {error}
          </AppText>
        ) : null}
        <View style={styles.actions}>
          <Button label="Skip" variant="secondary" size="lg" onPress={skip} style={styles.skip} accessibilityHint="Moves to the next charge without recording a payment" />
          <Button label="Mark paid" icon="checkmark" size="lg" color={colors.expense} onPress={pay} style={styles.flex} />
        </View>
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stopped: { alignItems: 'center', paddingHorizontal: spacing.xl },
  content: { paddingBottom: spacing.xxxl, gap: spacing.lg },
  padded: { paddingHorizontal: spacing.xl },
  hero: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.sm },
  section: { gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
  skip: { minWidth: 110 },
});
