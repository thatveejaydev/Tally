import { useMemo } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { format } from 'date-fns';
import { DueChargeCard, openPayment } from '../../components/subscriptions/DueChargeCard';
import { PaymentHistoryCard } from '../../components/subscriptions/PaymentHistoryCard';
import { SubscriptionAvatar } from '../../components/subscriptions/SubscriptionAvatar';
import { StatusBadge } from '../../components/subscriptions/SubscriptionRow';
import { GroupedTransactions } from '../../components/transactions/GroupedTransactions';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useFx, useSubscription, useSubscriptionMoney, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { sortNewestFirst } from '../../lib/selectors';
import {
  cycleLabel,
  cycleSuffix,
  dueCharges,
  isInTrial,
  isForeign,
  monthlyCost,
  nextChargeDate,
  relativeDay,
  toHome,
  subscriptionTitle,
} from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import { useAccountsStore } from '../../store/accountsStore';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Subscription, SubscriptionStatus } from '../../types/models';

export default function SubscriptionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const sub = useSubscription(id);
  if (!sub) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Subscription" leading="back" />
        <EmptyState icon="repeat" title="Subscription not found" message="It may have been deleted." />
      </View>
    );
  }
  return <Detail sub={sub} />;
}

const LEAD_TEXT = { 0: 'on the billing day', 1: '1 day before and on the day', 3: '3 days before and on the day', 7: '1 week before and on the day' } as const;

function Detail({ sub }: { sub: Subscription }) {
  const { colors } = useTheme();
  const money = useMoney();
  const price = useSubscriptionMoney();
  const home = useSettingsStore((s) => s.currency);
  const foreign = isForeign(sub, home);
  const fx = useFx();
  const homePerMonth = foreign ? toHome(sub, monthlyCost(sub), home, fx) : null;
  const today = useToday();
  const account = useAccountsStore((s) => s.accounts.find((a) => a.id === sub.accountId));
  const accountLabel = useAccountLabeler();
  const category = useCategoriesStore((s) => s.categories.find((c) => c.id === sub.categoryId));
  const transactions = useTransactionsStore((s) => s.transactions);
  const payments = useMemo(() => sortNewestFirst(transactions.filter((t) => t.subscriptionId === sub.id)), [transactions, sub.id]);
  const totalPaid = payments.reduce((sum, t) => sum + t.amount, 0);
  const due = useMemo(() => dueCharges([sub], today)[0], [sub, today]);
  const trial = sub.status === 'active' && isInTrial(sub, today);
  const next = nextChargeDate(sub);

  const setStatus = (status: SubscriptionStatus, message: string) => {
    const prev = sub;
    useSubscriptionsStore.getState().setStatus(sub.id, status);
    haptic.success();
    useUIStore.getState().showToast({
      message,
      actionLabel: 'Undo',
      // Restore the exact previous state (re-activating would otherwise skip charges that were due).
      onAction: () =>
        useSubscriptionsStore.setState((s) => ({ subscriptions: s.subscriptions.map((x) => (x.id === prev.id ? prev : x)) })),
    });
  };

  const confirmCancel = () =>
    Alert.alert(
      `Cancel ${sub.name}?`,
      "Tally stops tracking its charges and reminders. Payments already recorded stay in your history. Remember to also cancel it with the provider.",
      [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Mark as cancelled', style: 'destructive', onPress: () => setStatus('cancelled', `${sub.name} cancelled`) },
      ],
    );

  const confirmDelete = () => {
    haptic.warning();
    Alert.alert(
      `Delete ${sub.name}?`,
      payments.length > 0
        ? `The subscription is removed. Its ${payments.length} recorded payment${payments.length === 1 ? '' : 's'} stay in your transactions.`
        : 'The subscription is removed.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            router.back();
            useSubscriptionsStore.getState().deleteSubscription(sub.id);
            useUIStore.getState().showToast({ message: `${sub.name} deleted`, tone: 'danger' });
          },
        },
      ],
    );
  };

  // relativeDay() falls back to a plain date ("Dec 17") past a week; don't repeat the date then.
  const relative = relativeDay(next, today);
  const relativeIsDate = relative === format(next, 'MMM d') || relative === format(next, 'MMM d, yyyy');
  const statusLine =
    sub.status === 'active'
      ? `${format(next, 'EEE, MMM d, yyyy')}${relativeIsDate ? '' : ` · ${relative}`}`
      : sub.status === 'paused'
        ? 'Paused, no charges or reminders'
        : 'Cancelled';

  return (
    <View style={styles.flex}>
      <ModalHeader
        title={subscriptionTitle(sub)}
        leading="back"
        right={
          <IconButton
            icon="create-outline"
            onPress={() => router.push({ pathname: '/subscription/edit', params: { id: sub.id } })}
            accessibilityLabel="Edit subscription"
          />
        }
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <SubscriptionAvatar name={sub.name} size={64} muted={sub.status !== 'active'} />
          <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
            {price(sub)}
            <AppText variant="subheading" tone="subtle">
              {cycleSuffix(sub.cycle, sub.interval)}
            </AppText>
          </AppText>
          <View style={styles.badges}>
            {trial ? <StatusBadge label="Free trial" tone="transfer" /> : null}
            {sub.status === 'paused' ? <StatusBadge label="Paused" tone="muted" /> : null}
            {sub.status === 'cancelled' ? <StatusBadge label="Cancelled" tone="muted" /> : null}
          </View>
        </View>

        {due ? (
          <View style={styles.block}>
            <DueChargeCard due={due} now={today} />
          </View>
        ) : null}

        {sub.status === 'active' && !account ? (
          <View style={[styles.banner, { backgroundColor: colors.warningSoft }]}>
            <Icon name="warning" size={18} color={colors.warning} />
            <AppText variant="caption" tone="warning" style={styles.flex}>
              The card this was charged to was deleted. Edit the subscription to choose another card.
            </AppText>
          </View>
        ) : null}

        <PaymentHistoryCard sub={sub} />

        {foreign && sub.status === 'active' ? (
          <View style={[styles.banner, { backgroundColor: colors.surfaceAlt }]}>
            <Icon name="swap-horizontal" size={18} color={colors.textMuted} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {homePerMonth === null
                ? `Billed in ${sub.currency}. Set a ${sub.currency} rate on the Subscriptions tab, or confirm a payment, to see ${home} estimates.`
                : `Billed in ${sub.currency}. ${home} amounts are estimates from the exchange rate plus what this card usually adds.`}
            </AppText>
          </View>
        ) : null}

        <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Stat label={sub.status === 'active' ? (trial ? 'Trial ends · first charge' : 'Next charge') : 'Status'} value={statusLine} />
          <Divider />
          <View style={styles.statRow}>
            <Stat label="Billing" value={cycleLabel(sub.cycle, sub.interval)} />
            <Stat
              label="Per month"
              value={`${price(sub, monthlyCost(sub))}${homePerMonth !== null ? ` · ≈ ${money(homePerMonth)}` : ''}`}
            />
          </View>
          <Divider />
          <View style={styles.statRow}>
            <Stat label="Charged to" value={account ? `${accountLabel(account)}${account.archived ? ' (archived)' : ''}` : 'No card'} />
            <Stat label="Category" value={category?.name ?? 'Uncategorized'} />
          </View>
          <Divider />
          <View style={styles.statRow}>
            <Stat label="Total paid" value={money(totalPaid)} />
            <Stat label="Payments" value={`${payments.length}`} />
          </View>
          <Divider />
          {sub.email ? (
            <>
              <Stat label="Account email" value={sub.email} selectable />
              <Divider />
            </>
          ) : null}
          <Stat label="Reminders" value={sub.remindersEnabled ? `On · ${LEAD_TEXT[sub.remindDaysBefore]}` : 'Off'} />
          {sub.note ? (
            <>
              <Divider />
              <Stat label="Note" value={sub.note} multiline />
            </>
          ) : null}
        </View>

        <View style={styles.actions}>
          {sub.status === 'active' ? (
            <Action icon="checkmark-circle" label={due ? 'Review' : 'Pay now'} onPress={() => openPayment(sub.id)} />
          ) : null}
          {sub.status === 'active' ? (
            <Action icon="pause" label="Pause" onPress={() => setStatus('paused', `${sub.name} paused`)} />
          ) : (
            <Action
              icon="play"
              label={sub.status === 'paused' ? 'Resume' : 'Reactivate'}
              onPress={() => setStatus('active', `${sub.name} is active again`)}
            />
          )}
          {sub.status !== 'cancelled' ? <Action icon="close-circle" label="Cancel" onPress={confirmCancel} /> : null}
          <Action icon="trash" label="Delete" onPress={confirmDelete} destructive />
        </View>

        <AppText variant="heading" style={styles.sectionTitle}>
          Payments
        </AppText>
        {payments.length === 0 ? (
          <EmptyState compact icon="receipt-outline" title="No payments yet" message="Charges you confirm show up here, so you can see price changes over time." />
        ) : (
          <GroupedTransactions transactions={payments} />
        )}
      </ScrollView>
    </View>
  );
}

function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.separator }]} />;
}

function Stat({ label, value, multiline, selectable }: { label: string; value: string; multiline?: boolean; selectable?: boolean }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      {/* selectable: long-press to copy (e.g. the account email). */}
      <AppText variant="bodyStrong" tabular numberOfLines={multiline ? undefined : 1} selectable={selectable}>
        {value}
      </AppText>
    </View>
  );
}

function Action({ icon, label, onPress, destructive }: { icon: IconName; label: string; onPress: () => void; destructive?: boolean }) {
  const { colors } = useTheme();
  const fg = destructive ? colors.danger : colors.accent;
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="light"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.action, { backgroundColor: destructive ? colors.dangerSoft : colors.accentSoft }]}
    >
      <Icon name={icon} size={22} color={fg} />
      <AppText variant="caption" weight="600" color={fg}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  hero: { alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm, marginBottom: spacing.lg },
  badges: { flexDirection: 'row', gap: spacing.xs },
  block: { marginBottom: spacing.md },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  stats: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.lg },
  stat: { flex: 1, gap: 2 },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 68, borderRadius: radius.lg },
  sectionTitle: { marginTop: spacing.xxl, marginBottom: spacing.xs },
});
