import { Fragment, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard } from '../../components/cards/AccountCard';
import { CardDetailsForm, draftErrors, draftInterest, type CardDraft } from '../../components/cards/CardDetailsForm';
import { StickyFooter } from '../../components/StickyFooter';
import { SubscriptionRow } from '../../components/subscriptions/SubscriptionRow';
import { GroupedTransactions } from '../../components/transactions/GroupedTransactions';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { CUSTOM_GRADIENTS, CUSTOM_PROVIDER_ID, getProvider, KIND_LABELS } from '../../constants/providers';
import { radius, shadow, spacing } from '../../constants/theme';
import { useAccount, useAccountBalance } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { haptic } from '../../lib/haptics';
import { monthProjection } from '../../lib/interest';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { ensureReminderPermission } from '../../lib/reminders';
import { inRange, monthRange } from '../../lib/selectors';
import { useAccountsStore } from '../../store/accountsStore';
import { subscriptionsUsingAccount, useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';
import { FADE_IN } from '../../constants/motion';

export default function CardDetailScreen() {
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const account = useAccount(id);
  // "Edit" on the Cards tab opens straight into the edit form.
  const [editing, setEditing] = useState(edit === '1');

  if (!account) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Card" leading="back" />
        <EmptyState icon="card-outline" title="Card not found" message="It may have been deleted." />
      </View>
    );
  }

  return editing ? (
    <EditCard account={account} onDone={() => (edit === '1' ? router.back() : setEditing(false))} />
  ) : (
    <CardOverview account={account} onEdit={() => setEditing(true)} />
  );
}

function CardOverview({ account, onEdit }: { account: Account; onEdit: () => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const money = useMoney();
  const balance = useAccountBalance(account.id);
  const transactions = useFilteredTransactions({ accountId: account.id });
  const setArchived = useAccountsStore((s) => s.setArchived);
  const deleteAccount = useAccountsStore((s) => s.deleteAccount);
  const cardWidth = Math.min(width - spacing.xl * 2, 440);
  const provider = getProvider(account.providerId);
  const allSubs = useSubscriptionsStore((s) => s.subscriptions);
  const subscriptions = useMemo(
    () => subscriptionsUsingAccount(allSubs, account.id).sort((a, b) => a.name.localeCompare(b.name)),
    [allSubs, account.id],
  );
  const activeSubs = subscriptions.filter((s) => s.status === 'active').length;
  const subsNote =
    activeSubs > 0
      ? `\n\n${activeSubs} subscription${activeSubs === 1 ? '' : 's'} charged to this card will be paused until you pick another card.`
      : '';

  const month = useMemo(() => {
    const range = monthRange();
    let inflow = 0;
    let outflow = 0;
    for (const tx of transactions) {
      if (!inRange(tx, range)) continue;
      const e = transactionEffectOnAccount(tx, account.id);
      if (e > 0) inflow += e;
      else outflow -= e;
    }
    return { inflow, outflow };
  }, [transactions, account.id]);

  const toggleArchive = () => {
    const next = !account.archived;
    setArchived(account.id, next);
    haptic.success();
    useUIStore.getState().showToast({
      message: next ? `${account.name} archived` : `${account.name} restored`,
      actionLabel: 'Undo',
      onAction: () => useAccountsStore.getState().setArchived(account.id, !next),
    });
  };

  const doDelete = () => {
    deleteAccount(account.id);
    haptic.warning();
    useUIStore.getState().showToast({ message: `${account.name} deleted`, tone: 'danger' });
    router.back();
  };

  const confirmDelete = () => {
    haptic.warning();
    const n = transactions.length;
    if (n === 0) {
      Alert.alert('Delete card?', `"${account.name}" will be removed. This can't be undone.${subsNote}`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]);
      return;
    }
    Alert.alert(
      'Delete card and its transactions?',
      `"${account.name}" has ${n} transaction${n === 1 ? '' : 's'}. Deleting it will permanently delete ${
        n === 1 ? 'it' : 'all of them'
      } too, including transfers to or from other cards, which changes those cards' balances.${subsNote}\n\nTip: Archive instead to hide the card but keep its history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(account.archived ? [] : [{ text: 'Archive instead', onPress: toggleArchive }]),
        {
          text: 'Delete everything',
          style: 'destructive' as const,
          onPress: () =>
            Alert.alert('Are you absolutely sure?', `This permanently deletes "${account.name}" and ${n} transaction${n === 1 ? '' : 's'}.`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete permanently', style: 'destructive', onPress: doDelete },
            ]),
        },
      ],
    );
  };

  return (
    <View style={styles.flex}>
      <ModalHeader
        title={account.name}
        leading="back"
        right={<IconButton icon="create-outline" onPress={onEdit} accessibilityLabel="Edit card" />}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <Animated.View entering={FADE_IN} style={[styles.cardWrap, shadow(colors, 3), { borderRadius: 20 }]}>
          <AccountCard account={account} width={cardWidth} />
        </Animated.View>

        {account.archived ? (
          <View style={[styles.banner, { backgroundColor: colors.warningSoft }]}>
            <Icon name="archive" size={18} color={colors.warning} />
            <AppText variant="caption" tone="warning" style={styles.flex}>
              Archived — hidden from the card stack and total balance. History is kept.
            </AppText>
          </View>
        ) : null}

        <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Stat label="Current balance" value={money(balance)} strong />
          <View style={[styles.statDivider, { backgroundColor: colors.separator }]} />
          <View style={styles.statRow}>
            <Stat label="In this month" value={money(month.inflow)} tone="income" />
            <Stat label="Out this month" value={money(month.outflow)} tone="expense" />
          </View>
          <View style={[styles.statDivider, { backgroundColor: colors.separator }]} />
          <View style={styles.statRow}>
            <Stat label="Starting balance" value={money(account.startingBalance)} />
            <Stat label="Type" value={`${provider.group === 'custom' ? account.customProviderName ?? 'Custom' : provider.displayName} · ${KIND_LABELS[account.kind]}`} />
          </View>
          {account.interest ? (
            <>
              <View style={[styles.statDivider, { backgroundColor: colors.separator }]} />
              <View style={styles.statRow}>
                <Stat label="Interest rate" value={`${account.interest.rate}% a year${account.interest.taxWithheld ? ', taxed' : ''}`} />
                <Stat label="Interest this month" value={`≈ +${money(monthProjection(balance, account.interest))}`} tone="income" />
              </View>
            </>
          ) : null}
        </View>

        {!account.archived ? (
          <Button
            label="Update balance"
            icon="refresh"
            variant="secondary"
            onPress={() => router.push({ pathname: '/card/balance', params: { id: account.id } })}
            style={styles.updateBtn}
          />
        ) : null}

        <View style={styles.actions}>
          <Action
            icon="add-circle"
            label="Add"
            onPress={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
            disabled={account.archived}
          />
          <Action icon="create" label="Edit" onPress={onEdit} />
          <Action icon={account.archived ? 'arrow-undo' : 'archive'} label={account.archived ? 'Unarchive' : 'Archive'} onPress={toggleArchive} />
          <Action icon="trash" label="Delete" onPress={confirmDelete} destructive />
        </View>

        {subscriptions.length > 0 ? (
          <>
            <AppText variant="heading" style={styles.sectionTitle}>
              Subscriptions
            </AppText>
            <View style={[styles.subGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {subscriptions.map((s, i) => (
                <Fragment key={s.id}>
                  {i > 0 ? <View style={[styles.subSep, { backgroundColor: colors.separator }]} /> : null}
                  <SubscriptionRow sub={s} onPress={(x) => router.push({ pathname: '/subscription/[id]', params: { id: x.id } })} />
                </Fragment>
              ))}
            </View>
          </>
        ) : null}

        <AppText variant="heading" style={styles.sectionTitle}>
          History
        </AppText>
        {transactions.length === 0 ? (
          <EmptyState
            compact
            icon="receipt-outline"
            title="No transactions yet"
            message="Expenses, income and transfers for this card will show up here."
            actionLabel={account.archived ? undefined : 'Add transaction'}
            onAction={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
          />
        ) : (
          <GroupedTransactions transactions={transactions} perspectiveAccountId={account.id} />
        )}
      </ScrollView>
    </View>
  );
}

function Stat({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'income' | 'expense' }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant={strong ? 'title' : 'bodyStrong'} tone={tone ?? 'default'} tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

function Action({ icon, label, onPress, destructive, disabled }: { icon: IconName; label: string; onPress: () => void; destructive?: boolean; disabled?: boolean }) {
  const { colors } = useTheme();
  const fg = destructive ? colors.danger : colors.accent;
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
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

function EditCard({ account, onDone }: { account: Account; onDone: () => void }) {
  const update = useAccountsStore((s) => s.updateAccount);
  const [showErrors, setShowErrors] = useState(false);
  const [draft, setDraft] = useState<CardDraft>(() => ({
    providerId: account.providerId,
    name: account.name,
    startingBalance: account.startingBalance === 0 ? '' : centavosToInput(Math.abs(account.startingBalance)),
    kind: account.kind,
    last4: account.last4 ?? '',
    customProviderName: account.customProviderName ?? '',
    customGradient: account.customGradient ?? CUSTOM_GRADIENTS[1]!,
    interestOn: account.interest !== undefined,
    interestRate: account.interest ? String(account.interest.rate) : '',
    interestTaxed: account.interest?.taxWithheld ?? true,
  }));

  const save = () => {
    if (Object.keys(draftErrors(draft)).length > 0) {
      setShowErrors(true);
      haptic.error();
      return;
    }
    const isCustom = account.providerId === CUSTOM_PROVIDER_ID;
    const sign = account.startingBalance < 0 ? -1 : 1;
    update(account.id, {
      name: draft.name,
      startingBalance: sign * (parseToCentavos(draft.startingBalance) ?? 0),
      kind: draft.kind,
      last4: draft.last4,
      ...(isCustom ? { customProviderName: draft.customProviderName, customGradient: draft.customGradient } : null),
      interest: draftInterest(draft),
    });
    if (draftInterest(draft) && !account.interest) void ensureReminderPermission();
    haptic.success();
    useUIStore.getState().showToast({ message: 'Card updated', tone: 'success' });
    onDone();
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Edit card" leading="close" onClose={onDone} />
      <CardDetailsForm draft={draft} onChange={(p) => setDraft((d) => ({ ...d, ...p }))} showErrors={showErrors} />
      <StickyFooter>
        <Button label="Save changes" icon="checkmark" size="lg" onPress={save} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  cardWrap: { alignSelf: 'center', marginTop: spacing.sm, marginBottom: spacing.lg },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  stats: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.lg },
  stat: { flex: 1, gap: 2 },
  statDivider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  updateBtn: { marginTop: spacing.md },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 68, borderRadius: radius.lg },
  sectionTitle: { marginTop: spacing.xxl, marginBottom: spacing.xs },
  subGroup: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', marginTop: spacing.sm },
  subSep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
