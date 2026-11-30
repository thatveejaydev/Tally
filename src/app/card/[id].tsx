import { useMemo, useState } from 'react';
import { Alert, SectionList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard } from '../../components/cards/AccountCard';
import { PocketsSection } from '../../components/cards/PocketsSection';
import { CardSubscriptions } from '../../components/subscriptions/CardSubscriptions';
import { SectionHeader, SectionItem } from '../../components/transactions/GroupedTransactions';
import { closeOpenSwipeRow } from '../../components/transactions/SwipeableTransactionRow';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { radius, shadow, spacing } from '../../constants/theme';
import { useAccount, useAccountBalance, useAccountLabeler } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { deleteAccountWithHistory, toggleAccountArchived } from '../../lib/accountActions';
import { haptic } from '../../lib/haptics';
import { isAdjustmentCategory, monthProjection } from '../../lib/interest';
import { canHavePockets, pocketsEnabled } from '../../lib/pockets';
import { useTransactionsStore } from '../../store/transactionsStore';
import { dayLabel } from '../../lib/dates';
import { groupByDay, inRange, monthRange } from '../../lib/selectors';
import { useAccountsStore } from '../../store/accountsStore';
import { subscriptionsUsingAccount, useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';
import { FADE_IN } from '../../constants/motion';

export default function CardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const account = useAccount(id);

  if (!account) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Card" leading="back" />
        <EmptyState icon="card-outline" title="Card not found" message="It may have been deleted." />
      </View>
    );
  }

  return <CardOverview account={account} />;
}

function CardOverview({ account }: { account: Account }) {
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
  const today = useToday();
  const balance = useAccountBalance(account.id);
  const transactions = useFilteredTransactions({ accountId: account.id });
  const sections = useMemo(() => groupByDay(transactions, (iso) => dayLabel(iso, today)), [transactions, today]);
  const [deleting, setDeleting] = useState(false);
  const cardWidth = Math.min(width - spacing.xl * 2, 440);
  const allSubs = useSubscriptionsStore((s) => s.subscriptions);
  const subscriptions = useMemo(
    () => subscriptionsUsingAccount(allSubs, account.id).sort((a, b) => a.name.localeCompare(b.name)),
    [allSubs, account.id],
  );

  const month = useMemo(() => {
    const range = monthRange(today);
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
  }, [transactions, account.id, today]);

  const toggleArchive = () => toggleAccountArchived(account.id, title);

  const doDelete = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteAccountWithHistory(account.id);
    } catch {
      setDeleting(false);
      Alert.alert('Could not delete', 'Tally could not save the recovery copy or the changes. Your open data was kept.');
      return;
    }
    haptic.warning();
    useUIStore.getState().showToast({ message: `${title} deleted`, tone: 'danger' });
    router.back();
  };

  const confirmDelete = () => {
    if (deleting) return;
    haptic.warning();
    const ids = new Set([account.id, ...pocketIds]);
    const n = allTransactions.filter((t) => ids.has(t.accountId) || (t.toAccountId !== undefined && ids.has(t.toAccountId))).length;
    const activeSubs = allSubs.filter((sub) => sub.status === 'active' && ids.has(sub.accountId)).length;
    const subsNote = activeSubs > 0
      ? `\n\n${activeSubs} subscription${activeSubs === 1 ? '' : 's'} will stop being tracked until you pick another card.`
      : '';
    const pocketsNote = pocketIds.length ? ' Its pockets will be deleted too.' : '';
    const confirmPermanent = () => Alert.alert(
      `Delete ${noun} permanently?`,
      `This removes “${title}” and its history.${pocketsNote}${n ? ' Transfers to or from other cards are converted to balance adjustments on those cards. Their balances and any fees they paid are kept.' : ''}${subsNote}`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete permanently', style: 'destructive', onPress: doDelete },
      ],
    );
    if (account.archived) {
      confirmPermanent();
      return;
    }
    Alert.alert(
      `Archive or delete this ${noun}?`,
      'Archive to hide it and keep its history.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Continue to delete', style: 'destructive', onPress: confirmPermanent },
        { text: 'Archive instead', onPress: toggleArchive, isPreferred: true },
      ],
    );
  };

  const [menuOpen, setMenuOpen] = useState(false);

  const openMatch = () => router.push({ pathname: '/card/balance', params: { id: account.id } });

  const detach = () => {
    useAccountsStore.getState().detachPocket(account.id);
    haptic.success();
    useUIStore.getState().showToast({ message: `${title} is now its own card`, tone: 'success' });
  };

  const onMenu = (v: 'edit' | 'pocket' | 'detach' | 'archive' | 'delete') => {
    setMenuOpen(false);
    if (v === 'pocket') router.push({ pathname: '/card/pocket', params: { parentId: account.id } });
    // Cards and pockets both edit in a modal over this screen.
    else if (v === 'edit') router.push({ pathname: isPocket ? '/card/pocket' : '/card/edit', params: { id: account.id } });
    else if (v === 'detach') detach();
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
          { value: 'edit' as const, label: `Edit ${noun}`, left: <Icon name="create-outline" size={22} color={colors.text} /> },
          // Pockets aren't switched on anywhere: every eligible card offers them here.
          ...(canHavePockets(account) && !account.archived
            ? [
                {
                  value: 'pocket' as const,
                  label: 'Add pocket',
                  description: 'A separate balance inside this card, like savings',
                  left: <Icon name="add-circle-outline" size={22} color={colors.text} />,
                },
              ]
            : []),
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
        // Gesture-aware scroll view: once the list scrolls it cancels any row swipe in progress.
        renderScrollComponent={(props) => <GestureScrollView {...props} />}
        onScrollBeginDrag={closeOpenSwipeRow}
        sections={sections}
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


            <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.statRow}>
                <Stat label="In this month" value={money(month.inflow, { mask: true })} tone="income" />
                <View style={[styles.statDivider, { backgroundColor: colors.separator }]} />
                <Stat label="Out this month" value={money(month.outflow, { mask: true })} tone="expense" />
              </View>
              {account.interest ? (
                <View style={[styles.interest, { borderTopColor: colors.separator }]}>
                  <AppText variant="caption" tone="muted" style={styles.flex}>
                    Interest {account.interest.rate}%/yr
                  </AppText>
                  <AppText variant="caption" tone="income" weight="600">
                    {`≈ +${money(monthProjection(balance, account.interest), { mask: true })} this month`}
                  </AppText>
                </View>
              ) : null}
            </View>
            {!isPocket && pocketsEnabled(account, allAccounts) ? <PocketsSection account={account} /> : null}

            <CardSubscriptions subscriptions={subscriptions} cardName={title} />

            <AppText variant="heading" accessibilityRole="header" style={styles.historyTitle}>
              History
            </AppText>
          </View>
        }
        ListEmptyComponent={
          <EmptyState
            compact
            icon="receipt-outline"
            title="No transactions yet"
            message="Expenses, income and transfers for this card will show up here."
            actionLabel={account.archived ? undefined : 'Add transaction'}
            onAction={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
          />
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
  // Footer line inside the In/Out tile.
  interest: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  historyTitle: { marginTop: spacing.xl, marginBottom: spacing.sm, marginLeft: spacing.xs },
});
