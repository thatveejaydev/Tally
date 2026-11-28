import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { radius, spacing } from '../../constants/theme';
import { useSubscriptionMoney } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { quickPay, skipWithUndo } from '../../lib/subscriptionActions';
import { relativeDay, relativeDayInline, subscriptionTitle, type DueCharge } from '../../lib/subscriptions';
import { isForeign } from '../../lib/subscriptions';
import { useAccountsStore } from '../../store/accountsStore';
import { useSettingsStore } from '../../store/settingsStore';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { SubscriptionAvatar } from './SubscriptionAvatar';

/** Opens the confirm screen. `focusAmount` puts the cursor in the amount field right away. */
export function openPayment(subscriptionId: string, opts: { focusAmount?: boolean } = {}): void {
  router.push({
    pathname: '/subscription/pay',
    params: { id: subscriptionId, ...(opts.focusAmount ? { focus: 'amount' } : null) },
  });
}

/** A charge waiting for confirmation: Skip, or Mark paid (tap the card to adjust first). */
export function DueChargeCard({ due, now }: { due: DueCharge; now: Date }) {
  const { colors } = useTheme();
  const price = useSubscriptionMoney();
  const sub = due.subscription;
  // Foreign-currency charges always open the review: the card amount has to be entered.
  const foreign = useSettingsStore((s) => isForeign(sub, s.currency));
  const account = useAccountsStore((s) => s.accounts.find((a) => a.id === sub.accountId));
  const usableAccount = account !== undefined && !account.archived;
  const when = relativeDay(due.date, now);
  const more = due.pendingCount - 1;

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable
        onPress={() => openPayment(sub.id)}
        accessibilityRole="button"
        accessibilityLabel={`${subscriptionTitle(sub)}, ${price(sub)} due ${when}${more > 0 ? `, ${more} more after this` : ''}`}
        accessibilityHint="Opens the payment to review before confirming"
        style={styles.row}
      >
        <SubscriptionAvatar name={sub.name} />
        <View style={styles.middle}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {subscriptionTitle(sub)}
          </AppText>
          <AppText variant="caption" tone="warning" numberOfLines={1}>
            Due {relativeDayInline(due.date, now)}
            {more > 0 ? ` · ${more} more after this` : ''}
          </AppText>
          {!usableAccount ? (
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              Choose a card to pay from
            </AppText>
          ) : null}
        </View>
        <AppText variant="bodyStrong" tabular numberOfLines={1}>
          {price(sub)}
        </AppText>
      </Pressable>
      <View style={styles.actions}>
        <Button label="Skip" variant="secondary" size="sm" onPress={() => skipWithUndo(sub)} style={styles.skip} />
        <Button
          label="Edit amount"
          variant="secondary"
          size="sm"
          onPress={() => openPayment(sub.id, { focusAmount: true })}
          accessibilityHint="Enter what you were actually charged, then confirm"
          style={styles.flex}
        />
        <Button
          label="Mark paid"
          icon="checkmark"
          size="sm"
          onPress={() => (usableAccount && !foreign ? quickPay(sub) : openPayment(sub.id))}
          style={styles.flex}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  middle: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', gap: spacing.sm },
  skip: { paddingHorizontal: spacing.lg },
  flex: { flex: 1 },
});
