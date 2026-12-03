import { useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { router } from 'expo-router';
import { format } from 'date-fns';
import Animated from 'react-native-reanimated';
import { CardStack } from '../../components/cards/CardStack';
import { GroupedTransactions } from '../../components/transactions/GroupedTransactions';
import { closeOpenSwipeRow } from '../../components/transactions/SwipeableTransactionRow';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { radius, spacing } from '../../constants/theme';
import { useSortedAccounts, useTotalBalance } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useFocusedValue } from '../../hooks/useFocusedValue';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { greeting } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { monthRange, summarize } from '../../lib/selectors';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import { FADE_IN, enterUp } from '../../constants/motion';
import { RemindersButton } from '../../components/RemindersButton';
import { IconButton } from '../../components/ui/IconButton';
import { BalanceBreakdownSheet } from '../../components/BalanceBreakdownSheet';
import { OwedToYouCard } from '../../components/loans/OwedToYouCard';
import { useToday } from '../../hooks/useSubscriptions';
import { useOwedTotals } from '../../hooks/useLoans';

const RECENT_LIMIT = 20;

export default function OverviewScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const money = useMoney();
  const { cards: active } = useSortedAccounts();
  const total = useTotalBalance();
  const owesYou = useOwedTotals().openCount > 0;
  const [breakdown, setBreakdown] = useState(false);
  const hidden = useUIStore((s) => s.balancesHidden);
  const toggleHidden = useUIStore((s) => s.toggleBalancesHidden);
  const focusedId = useUIStore((s) => s.focusedAccountId);
  const setFocused = useUIStore((s) => s.setFocusedAccountId);
  // Held while Overview is hidden (another tab, or a form on top), so it re-renders once on return.
  const transactions = useFocusedValue(useTransactionsStore((s) => s.transactions));

  const cardWidth = Math.min(width - spacing.xl * 2, 440);
  const focusedIndex = Math.max(0, active.findIndex((a) => a.id === focusedId));

  // Rolls over to the new month at midnight even when no transaction changes.
  const today = useToday();
  const month = useMemo(() => summarize(transactions, monthRange(today)), [transactions, today]);
  const recent = useFocusedValue(useFilteredTransactions({ accountId: null, limit: RECENT_LIMIT }));
  const openMonth = (type: 'income' | 'expense') =>
    router.push({ pathname: '/transactions', params: { type, period: `m:${format(new Date(), 'yyyy-MM')}` } });

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE }}
        showsVerticalScrollIndicator={false}
        onScrollBeginDrag={closeOpenSwipeRow}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="body" tone="muted">
              {greeting()} 👋
            </AppText>
            <View style={styles.totalLabelRow}>
              <AppText variant="caption" tone="subtle">
                Total balance
              </AppText>
              <PressableScale
                onPress={toggleHidden}
                hapticFeedback="selection"
                scaleTo={0.9}
                hitSlop={14}
                accessibilityRole="button"
                accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
                style={styles.eye}
              >
                <Icon name={hidden ? 'eye-off-outline' : 'eye-outline'} size={16} color={colors.textSubtle} />
              </PressableScale>
            </View>
            <Animated.View key={hidden ? 'h' : 'v'} entering={FADE_IN}>
              <PressableScale
                onPress={() => setBreakdown(true)}
                hapticFeedback="selection"
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={`Total balance ${money(total, { mask: true })}`}
                accessibilityHint="Shows spendable and set-aside money"
                style={styles.totalRow}
              >
                <AppText variant="hero" tabular numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={styles.shrink}>
                  {money(total, { mask: true })}
                </AppText>
                <View style={[styles.totalChevron, { backgroundColor: colors.surface }]}>
                  <Icon name="chevron-forward" size={16} color={colors.textMuted} />
                </View>
              </PressableScale>
            </Animated.View>
          </View>
          <View style={styles.headerActions}>
            <RemindersButton />
            <IconButton icon="settings-outline" onPress={() => router.push('/settings')} accessibilityLabel="Settings" />
          </View>
        </View>

        <BalanceBreakdownSheet visible={breakdown} total={total} onClose={() => setBreakdown(false)} />

        {/* This month */}
        <Animated.View entering={enterUp(40)} style={styles.summaryRow}>
          <SummaryPill label="Income" icon="arrow-down" value={money(month.income, { mask: true })} color={colors.income} soft={colors.incomeSoft} onPress={() => openMonth('income')} />
          <SummaryPill label="Expenses" icon="arrow-up" value={money(month.expenses, { mask: true })} color={colors.expense} soft={colors.expenseSoft} onPress={() => openMonth('expense')} />
          <SummaryPill
            onPress={() => router.navigate('/analytics')}
            label="Net"
            icon="analytics"
            value={money(month.net, { signed: true, mask: true })}
            color={month.net < 0 ? colors.expense : colors.accent}
            soft={month.net < 0 ? colors.expenseSoft : colors.accentSoft}
          />
        </Animated.View>

        {/* Money lent out: kept apart from the total balance, only while someone owes you */}
        {owesYou ? (
          <Animated.View entering={enterUp(60)} style={styles.owed}>
            <OwedToYouCard />
          </Animated.View>
        ) : null}

        {/* Cards */}
        <View style={styles.sectionHeader}>
          <AppText variant="heading" accessibilityRole="header">
            Cards
          </AppText>
          <PressableScale
            onPress={() => router.push('/cards')}
            hapticFeedback="selection"
            accessibilityRole="link"
            accessibilityLabel="Manage cards"
            accessibilityHint="Reorder, archived cards and adding cards"
            style={styles.seeAll}
          >
            <AppText variant="caption" tone="muted">
              Manage
            </AppText>
            <Icon name="chevron-forward" size={13} color={colors.textMuted} />
          </PressableScale>
        </View>
        <View style={styles.stack}>
          <CardStack
            accounts={active}
            width={cardWidth}
            index={focusedIndex}
            onIndexChange={(i) => {
              const a = active[i];
              if (a) setFocused(a.id);
            }}
            onPressCard={(a) => router.push({ pathname: '/card/[id]', params: { id: a.id } })}
            onLongPressCard={(a) => {
              haptic.medium();
              router.push({ pathname: '/transaction/new', params: { accountId: a.id } });
            }}
            // Only as the empty state: with cards, the stack stops at the last one.
            onAdd={active.length === 0 ? () => router.push('/card/new') : undefined}
          />
        </View>

        {/* Recent transactions */}
        <View style={styles.recentHeader}>
          <AppText variant="heading" accessibilityRole="header">
            Recent
          </AppText>
          <PressableScale
            onPress={() => router.push('/transactions')}
            hapticFeedback="selection"
            accessibilityRole="link"
            accessibilityLabel="See all transactions"
            style={styles.seeAll}
          >
            <AppText variant="caption" tone="muted">
              See all
            </AppText>
            <Icon name="chevron-forward" size={13} color={colors.textMuted} />
          </PressableScale>
        </View>

        <View style={styles.list}>
          {recent.length === 0 ? (
            <EmptyState
              compact
              icon="receipt-outline"
              title="No transactions yet"
              message="Tap + to record an expense, income or transfer."
              actionLabel={active.length > 0 ? 'Add transaction' : undefined}
              onAction={() => router.push('/transaction/new')}
            />
          ) : (
            <GroupedTransactions transactions={recent} />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function SummaryPill({ label, value, icon, color, soft, onPress }: { label: string; value: string; icon: IconName; color: string; soft: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="selection"
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${label} this month, ${value}`}
      accessibilityHint={label === 'Net' ? 'Opens analytics' : `Shows this month's ${label.toLowerCase()} transactions`}
      style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.pillTop}>
        <View style={[styles.pillIcon, { backgroundColor: soft }]}>
          <Icon name={icon} size={12} color={color} />
        </View>
        <AppText variant="micro" tone="muted">
          {label}
        </AppText>
      </View>
      <AppText variant="bodyStrong" color={color} tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    gap: spacing.md,
  },
  headerActions: { flexDirection: 'row', gap: spacing.sm },
  totalLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md },
  eye: { padding: 2 },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start', maxWidth: '100%' },
  shrink: { flexShrink: 1 },
  totalChevron: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  stack: { alignItems: 'center', marginTop: spacing.xs },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    marginTop: spacing.lg,
  },
  summaryRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  owed: { paddingHorizontal: spacing.xl, marginTop: spacing.sm },
  pill: { flex: 1, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.xs },
  pillTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pillIcon: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xxl,
  },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingLeft: spacing.md },
  list: { paddingHorizontal: spacing.xl, marginTop: spacing.xs },
});
