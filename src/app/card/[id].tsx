import { Fragment, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard } from '../../components/cards/AccountCard';
import { PocketsSection } from '../../components/cards/PocketsSection';
import { CardDetailsForm, draftErrors, draftInterest, type CardDraft } from '../../components/cards/CardDetailsForm';
import { StickyFooter } from '../../components/StickyFooter';
import { SubscriptionRow } from '../../components/subscriptions/SubscriptionRow';
import { SectionHeader, SectionItem } from '../../components/transactions/GroupedTransactions';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { PressableScale } from '../../components/ui/PressableScale';
import { CUSTOM_GRADIENTS, CUSTOM_PROVIDER_ID, getProvider, isCardPattern } from '../../constants/providers';
import { radius, shadow, spacing } from '../../constants/theme';
import { useAccount, useAccountBalance, useAccountLabeler } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { haptic } from '../../lib/haptics';
import { isAdjustmentCategory, monthProjection } from '../../lib/interest';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { pocketsEnabled, pocketsOf } from '../../lib/pockets';
import { useTransactionsStore } from '../../store/transactionsStore';
import { ensureReminderPermission } from '../../lib/reminders';
import { dayLabel } from '../../lib/dates';
import { groupByDay, inRange, monthRange } from '../../lib/selectors';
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
  const label = useAccountLabeler();
  const isPocket = account.parentId !== undefined;
  const allAccounts = useAccountsStore((s) => s.accounts);
  const allTransactions = useTransactionsStore((s) => s.transactions);
  const pocketIds = useMemo(
    () => (isPocket ? [] : allAccounts.filter((a) => a.parentId === account.id).map((a) => a.id)),
    [allAccounts, account.id, isPocket],
  );
  const title = isPocket ? label(account) : account.name;
  const noun = isPocket ? 'pocket' : 'card';
  const { width } = useWindowDimensions();
  const money = useMoney();
  const balance = useAccountBalance(account.id);
  const transactions = useFilteredTransactions({ accountId: account.id });
  const sections = useMemo(() => groupByDay(transactions, dayLabel), [transactions]);
  const setArchived = useAccountsStore((s) => s.setArchived);
  const deleteAccount = useAccountsStore((s) => s.deleteAccount);
  const cardWidth = Math.min(width - spacing.xl * 2, 440);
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
      // Match bank corrections aren't real money in or out.
      if (!inRange(tx, range) || isAdjustmentCategory(tx.categoryId)) continue;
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
      message: next
        ? `${title} archived${pocketIds.length > 0 ? ' with its pockets' : ''}`
        : `${title} restored`,
      actionLabel: 'Undo',
      onAction: () => useAccountsStore.getState().setArchived(account.id, !next),
    });
  };

  const doDelete = () => {
    deleteAccount(account.id);
    haptic.warning();
    useUIStore.getState().showToast({ message: `${title} deleted`, tone: 'danger' });
    router.back();
  };

  const confirmDelete = () => {
    haptic.warning();
    const ids = new Set([account.id, ...pocketIds]);
    const n = allTransactions.filter((t) => ids.has(t.accountId) || (t.toAccountId !== undefined && ids.has(t.toAccountId))).length;
    const pocketsNote =
      pocketIds.length > 0 ? ` Its ${pocketIds.length} pocket${pocketIds.length === 1 ? '' : 's'} will be deleted too.` : '';
    if (n === 0) {
      Alert.alert(`Delete ${noun}?`, `"${title}" will be removed.${pocketsNote} This can't be undone.${subsNote}`, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]);
      return;
    }
    Alert.alert(
      `Delete ${noun} and its transactions?`,
      `"${title}"${pocketIds.length > 0 ? ' and its pockets have' : ' has'} ${n} transaction${n === 1 ? '' : 's'}.${pocketsNote} Deleting it will permanently delete ${
        n === 1 ? 'it' : 'all of them'
      } too, including transfers to or from other cards, which changes those cards' balances.${subsNote}\n\nTip: Archive instead to hide the ${noun} but keep its history.`,
      [
        { text: 'Cancel', style: 'cancel' },
        ...(account.archived ? [] : [{ text: 'Archive instead', onPress: toggleArchive }]),
        {
          text: 'Delete everything',
          style: 'destructive' as const,
          onPress: () =>
            Alert.alert('Are you absolutely sure?', `This permanently deletes "${title}" and ${n} transaction${n === 1 ? '' : 's'}.`, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete permanently', style: 'destructive', onPress: doDelete },
            ]),
        },
      ],
    );
  };

  const [menuOpen, setMenuOpen] = useState(false);
  const [tab, setTab] = useState<'history' | 'subscriptions'>('history');

  const openMatch = () => router.push({ pathname: '/card/balance', params: { id: account.id } });

  const detach = () => {
    useAccountsStore.getState().detachPocket(account.id);
    haptic.success();
    useUIStore.getState().showToast({ message: `${title} is now its own card`, tone: 'success' });
  };

  const onMenu = (v: 'match' | 'edit' | 'detach' | 'archive' | 'delete') => {
    setMenuOpen(false);
    if (v === 'match') openMatch();
    else if (v === 'edit') {
      if (isPocket) router.push({ pathname: '/card/pocket', params: { id: account.id } });
      else onEdit();
    } else if (v === 'detach') detach();
    else if (v === 'archive') toggleArchive();
    else confirmDelete();
  };

  return (
    <View style={styles.flex}>
      <ModalHeader
        title={title}
        leading="back"
        right={
          <IconButton icon="ellipsis-horizontal" onPress={() => setMenuOpen(true)} accessibilityLabel="More actions" />
        }
      />
      <OptionSheet
        visible={menuOpen}
        title={title}
        options={[
          ...(account.archived
            ? []
            : [{ value: 'match' as const, label: 'Match bank balance', left: <Icon name="refresh" size={22} color={colors.text} /> }]),
          { value: 'edit' as const, label: `Edit ${noun}`, left: <Icon name="create-outline" size={22} color={colors.text} /> },
          ...(isPocket
            ? [
                {
                  value: 'detach' as const,
                  label: 'Move out to its own card',
                  description: 'Keeps its balance and history',
                  left: <Icon name="exit-outline" size={22} color={colors.text} />,
                },
              ]
            : []),
          {
            value: 'archive' as const,
            label: account.archived ? 'Unarchive' : 'Archive',
            description: account.archived ? undefined : pocketIds.length > 0 ? 'Hide it and its pockets, keep history' : 'Hide it but keep its history',
            left: <Icon name={account.archived ? 'arrow-undo-outline' : 'archive-outline'} size={22} color={colors.text} />,
          },
          {
            value: 'delete' as const,
            label: `Delete ${noun} and history…`,
            description: 'Permanently removes its transactions too',
            left: <Icon name="trash-outline" size={22} color={colors.danger} />,
          },
        ]}
        onSelect={onMenu}
        onClose={() => setMenuOpen(false)}
      />
      {/* SectionList so long histories only render the rows near the screen. */}
      <SectionList
        sections={tab === 'history' ? sections : []}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        renderSectionHeader={({ section }) => <SectionHeader section={section} perspectiveAccountId={account.id} />}
        renderItem={({ item, index, section }) => (
          <SectionItem tx={item} index={index} count={section.data.length} perspectiveAccountId={account.id} />
        )}
        ListHeaderComponent={
          <View>
            <Animated.View entering={FADE_IN} style={[styles.cardWrap, shadow(colors, 3), { borderRadius: 20 }]}>
              {/* Pockets are listed below, so the card just labels its total. */}
              <AccountCard account={account} width={cardWidth} pocketSummary="label" />
            </Animated.View>

            {account.archived ? null : (
              <View style={styles.actions}>
                <Button
                  label="Add transaction"
                  icon="add"
                  size="sm"
                  smallLabel
                  style={styles.flex}
                  onPress={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
                />
                <Button
                  label="Match bank"
                  icon="refresh"
                  variant="secondary"
                  size="sm"
                  smallLabel
                  accessibilityHint="Match this balance to your bank app"
                  style={[styles.flex, styles.outline, { borderColor: colors.border }]}
                  onPress={openMatch}
                />
              </View>
            )}

            {account.archived ? (
              <View style={[styles.banner, { backgroundColor: colors.warningSoft }]}>
                <Icon name="archive" size={18} color={colors.warning} />
                <AppText variant="caption" tone="warning" style={styles.flex}>
                  Archived — hidden from the card stack and total balance. History is kept.
                </AppText>
              </View>
            ) : null}


            <View style={[styles.statRow, styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Stat label="In this month" value={money(month.inflow)} tone="income" />
              <View style={[styles.statDivider, { backgroundColor: colors.separator }]} />
              <Stat label="Out this month" value={money(month.outflow)} tone="expense" />
            </View>
            {!isPocket && pocketsEnabled(account, allAccounts) ? <PocketsSection account={account} /> : null}
            {account.interest ? (
              <View style={[styles.interest, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  Interest {account.interest.rate}%/yr
                </AppText>
                <AppText variant="caption" tone="income" weight="600">
                  {`≈ +${money(monthProjection(balance, account.interest))} this month`}
                </AppText>
              </View>
            ) : null}

            <View style={[styles.tabs, { borderBottomColor: colors.separator }]}>
              {(['history', 'subscriptions'] as const).map((t) => {
                const on = tab === t;
                return (
                  <PressableScale
                    key={t}
                    onPress={() => setTab(t)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={[styles.tab, on && { borderBottomColor: colors.accent }]}
                  >
                    <AppText variant="bodyStrong" color={on ? colors.text : colors.textMuted}>
                      {t === 'history' ? 'History' : `Subscriptions${subscriptions.length ? ` ${subscriptions.length}` : ''}`}
                    </AppText>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        }
        // History tab: shown only when there are no transactions. Subscriptions tab: sections
        // are empty, so this is where its list goes.
        ListEmptyComponent={
          tab === 'subscriptions' ? (
            subscriptions.length > 0 ? (
              <View style={[styles.subGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {subscriptions.map((s, i) => (
                  <Fragment key={s.id}>
                    {i > 0 ? <View style={[styles.subSep, { backgroundColor: colors.separator }]} /> : null}
                    <SubscriptionRow hideAccount sub={s} onPress={(x) => router.push({ pathname: '/subscription/[id]', params: { id: x.id } })} />
                  </Fragment>
                ))}
              </View>
            ) : (
              <EmptyState compact icon="repeat" title="No subscriptions" message="Subscriptions charged to this card will show up here." />
            )
          ) : (
            <EmptyState
              compact
              icon="receipt-outline"
              title="No transactions yet"
              message="Expenses, income and transfers for this card will show up here."
              actionLabel={account.archived ? undefined : 'Add transaction'}
              onAction={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
            />
          )
        }
      />
    </View>
  );
}

function Stat({ label, value, strong, tone, tile }: { label: string; value: string; strong?: boolean; tone?: 'income' | 'expense'; tile?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, tile && [styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]]}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant={strong ? 'title' : 'bodyStrong'} tone={tone ?? 'default'} tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

function EditCard({ account, onDone }: { account: Account; onDone: () => void }) {
  const update = useAccountsStore((s) => s.updateAccount);
  const accounts = useAccountsStore((s) => s.accounts);
  const pocketCount = useMemo(() => pocketsOf(accounts, account.id).length, [accounts, account.id]);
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
    pocketsOn: pocketsEnabled(account, useAccountsStore.getState().accounts),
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
      ...(isCustom ? { customGradient: draft.customGradient, customPattern: draft.customPattern } : null),
      interest: draftInterest(draft),
      pocketsEnabled: draft.pocketsOn || pocketCount > 0,
    });
    if (draftInterest(draft) && !account.interest) void ensureReminderPermission();
    haptic.success();
    useUIStore.getState().showToast({ message: 'Card updated', tone: 'success' });
    onDone();
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Edit card" leading="close" onClose={onDone} />
      <CardDetailsForm
        draft={draft}
        onChange={(p) => setDraft((d) => ({ ...d, ...p }))}
        showErrors={showErrors}
        pocketCount={account.parentId ? 0 : pocketCount}
      />
      <StickyFooter>
        <Button label="Save changes" icon="checkmark" size="lg" onPress={save} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  outline: { backgroundColor: 'transparent', borderWidth: 1 },
  statDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginHorizontal: spacing.md },
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  cardWrap: { alignSelf: 'center', marginTop: spacing.sm, marginBottom: spacing.lg },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, marginBottom: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.sm },
  stat: { flex: 1, gap: 2 },
  tile: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  interest: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xl, marginBottom: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -StyleSheet.hairlineWidth },
  subGroup: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden', marginTop: spacing.sm },
  subSep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
