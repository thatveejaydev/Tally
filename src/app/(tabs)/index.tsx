import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { CardStack } from '../../components/cards/CardStack';
import { GroupedTransactions } from '../../components/transactions/GroupedTransactions';
import { AppText } from '../../components/ui/AppText';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { radius, spacing } from '../../constants/theme';
import { useSortedAccounts, useTotalBalance } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { greeting } from '../../lib/dates';
import { monthRange, summarize } from '../../lib/selectors';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';
import { FADE_IN, enterUp } from '../../constants/motion';
import { BackupReminder } from '../../components/BackupReminder';
import { UpcomingSubscriptions } from '../../components/subscriptions/UpcomingSubscriptions';
import { InterestNudge } from '../../components/cards/InterestNudge';

const RECENT_LIMIT = 20;

export default function OverviewScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const money = useMoney();
  const { active } = useSortedAccounts();
  const total = useTotalBalance();
  const hidden = useUIStore((s) => s.balancesHidden);
  const toggleHidden = useUIStore((s) => s.toggleBalancesHidden);
  const focusedId = useUIStore((s) => s.focusedAccountId);
  const setFocused = useUIStore((s) => s.setFocusedAccountId);
  const [filter, setFilter] = useState<'all' | 'card'>('all');
  const transactions = useTransactionsStore((s) => s.transactions);

  const cardWidth = Math.min(width - spacing.xl * 2, 440);
  const focusedIndex = Math.max(0, active.findIndex((a) => a.id === focusedId));
  const focused: Account | undefined = active[focusedIndex];

  const month = useMemo(() => summarize(transactions, monthRange()), [transactions]);
  const recent = useFilteredTransactions({
    accountId: filter === 'card' ? (focused?.id ?? null) : null,
    limit: RECENT_LIMIT,
  });

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE }} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="body" tone="muted">
              {greeting()} 👋
            </AppText>
            <AppText variant="caption" tone="subtle" style={styles.totalLabel}>
              Total balance
            </AppText>
            <Animated.View key={hidden ? 'h' : 'v'} entering={FADE_IN}>
              <AppText variant="hero" tabular numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} accessibilityLabel={`Total balance ${money(total)}`}>
                {money(total)}
              </AppText>
            </Animated.View>
          </View>
          <View style={styles.headerActions}>
            <IconButton
              icon={hidden ? 'eye-off-outline' : 'eye-outline'}
              onPress={toggleHidden}
              accessibilityLabel={hidden ? 'Show balances' : 'Hide balances'}
            />
            <IconButton icon="settings-outline" onPress={() => router.push('/settings')} accessibilityLabel="Settings" />
          </View>
        </View>

        {/* Card stack */}
        <View style={styles.stack}>
          {active.length === 0 ? (
            <View style={[styles.emptyCard, { width: cardWidth, borderColor: colors.border, backgroundColor: colors.surface }]}>
              <EmptyState
                compact
                icon="card"
                title="No cards yet"
                message="Add a bank, e-wallet or cash wallet to get started."
                actionLabel="Add your first card"
                onAction={() => router.push('/card/new')}
              />
            </View>
          ) : (
            <CardStack
              accounts={active}
              width={cardWidth}
              index={focusedIndex}
              onIndexChange={(i) => setFocused(active[i]?.id ?? null)}
              onPressCard={(a) => router.push({ pathname: '/card/[id]', params: { id: a.id } })}
            />
          )}
        </View>

        {/* This month */}
        <Animated.View entering={enterUp(40)} style={styles.summaryRow}>
          <SummaryPill label="Income" icon="arrow-down" value={money(month.income)} color={colors.income} soft={colors.incomeSoft} />
          <SummaryPill label="Expenses" icon="arrow-up" value={money(month.expenses)} color={colors.expense} soft={colors.expenseSoft} />
          <SummaryPill
            label="Net"
            icon="analytics"
            value={money(month.net, { signed: true })}
            color={month.net < 0 ? colors.expense : colors.accent}
            soft={month.net < 0 ? colors.expenseSoft : colors.accentSoft}
          />
        </Animated.View>
        <AppText variant="caption" tone="subtle" style={styles.monthNote}>
          This month · transfer fees count as expenses
        </AppText>

        <InterestNudge />

        <UpcomingSubscriptions />

        <BackupReminder />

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
            <AppText variant="bodyStrong" tone="accent">
              See all
            </AppText>
            <Icon name="chevron-forward" size={16} color={colors.accent} />
          </PressableScale>
        </View>

        {active.length > 0 ? (
          <View style={styles.chips}>
            <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip
              label={focused ? `This card · ${focused.name}` : 'This card'}
              icon="card-outline"
              selected={filter === 'card'}
              onPress={() => setFilter('card')}
            />
          </View>
        ) : null}

        <View style={styles.list}>
          {recent.length === 0 ? (
            <EmptyState
              compact
              icon="receipt-outline"
              title={filter === 'card' && focused ? `No transactions for ${focused.name}` : 'No transactions yet'}
              message="Tap + to record an expense, income or transfer."
              actionLabel={active.length > 0 ? 'Add transaction' : undefined}
              onAction={() =>
                router.push(
                  filter === 'card' && focused
                    ? { pathname: '/transaction/new', params: { accountId: focused.id } }
                    : '/transaction/new',
                )
              }
            />
          ) : (
            <GroupedTransactions transactions={recent} perspectiveAccountId={filter === 'card' ? focused?.id : undefined} />
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function SummaryPill({ label, value, icon, color, soft }: { label: string; value: string; icon: IconName; color: string; soft: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: colors.surface, borderColor: colors.border }]} accessible accessibilityLabel={`${label} this month, ${value}`}>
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
    </View>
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
  totalLabel: { marginTop: spacing.md },
  stack: { alignItems: 'center', marginTop: spacing.lg },
  emptyCard: { borderRadius: radius.xl, borderWidth: 1.5, borderStyle: 'dashed' },
  summaryRow: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xl, marginTop: spacing.lg },
  pill: { flex: 1, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.xs },
  pillTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pillIcon: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  monthNote: { paddingHorizontal: spacing.xl + spacing.xs, marginTop: spacing.xs },
  recentHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xxl,
  },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, paddingLeft: spacing.md },
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.xl, marginTop: spacing.xs, flexWrap: 'wrap' },
  list: { paddingHorizontal: spacing.xl, marginTop: spacing.xs },
});
