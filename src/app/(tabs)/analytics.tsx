import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { addMonths, differenceInCalendarMonths, format, startOfMonth } from 'date-fns';
import { CategoryBreakdown, shadesOf, type BreakdownRow } from '../../components/analytics/CategoryBreakdown';
import { CategoryIcon } from '../../components/CategoryIcon';
import { PressableScale } from '../../components/ui/PressableScale';
import { LendingCard } from '../../components/loans/LendingCard';
import { useLoansStore } from '../../store/loansStore';
import { MonthlyBars, type BarDatum } from '../../components/analytics/MonthlyBars';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { rollupTotals, totalsWithin } from '../../lib/categoryTree';
import { monthRange, sumByMonth, sumInRange, summarize, totalsByCategory, totalsByMonth } from '../../lib/selectors';
import { totalMonthlyCost } from '../../lib/subscriptions';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useFx, useMonthlyTotalText, useToday } from '../../hooks/useSubscriptions';
import { useFocusedValue } from '../../hooks/useFocusedValue';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import type { Transaction } from '../../types/models';

type Kind = 'expense' | 'income';

const TREND_MONTHS = 6;

/** Amount of a subscription payment, 0 for everything else. */
const subscriptionPaid = (t: Transaction) => (t.type === 'expense' && t.subscriptionId !== undefined ? t.amount : 0);

export default function AnalyticsScreen() {
  const { colors, isDark } = useTheme();
  const money = useMoney();
  // Held while the tab is hidden, so data changes don't recompute charts off-screen.
  const transactions = useFocusedValue(useTransactionsStore((s) => s.transactions));
  const categories = useCategoriesStore((s) => s.categories);
  const subscriptions = useFocusedValue(useSubscriptionsStore((s) => s.subscriptions));
  const [kind, setKind] = useState<Kind>('expense');
  /** Parent category whose sub-categories are shown in the breakdown, if any. */
  const [drillId, setDrillId] = useState<string | null>(null);
  const [month, setMonth] = useState(() => startOfMonth(new Date()));

  // Rolls over at midnight, so "next month" unlocks when a new month starts while open.
  const thisMonth = startOfMonth(useToday());
  const isCurrentMonth = month.getTime() === thisMonth.getTime();
  const seriesColor = kind === 'expense' ? colors.expense : colors.income;
  const pick = (s: { income: number; expenses: number }) => (kind === 'expense' ? s.expenses : s.income);

  // Trend window: the last 6 months, sliding back if the selected month is older than that.
  const windowEndMs = (differenceInCalendarMonths(thisMonth, month) >= TREND_MONTHS ? month : thisMonth).getTime();
  const trend = useMemo(() => totalsByMonth(transactions, TREND_MONTHS, new Date(windowEndMs)), [transactions, windowEndMs]);
  const bars: BarDatum[] = trend.map((m) => ({
    key: m.month,
    label: m.label,
    a11yLabel: format(new Date(`${m.month}-01T00:00:00`), 'MMMM yyyy'),
    value: pick(m),
  }));
  const selectedIndex = trend.findIndex((m) => m.month === format(month, 'yyyy-MM'));

  const summary = useMemo(() => summarize(transactions, monthRange(month)), [transactions, month]);
  const previous = useMemo(() => summarize(transactions, monthRange(addMonths(month, -1))), [transactions, month]);
  const total = pick(summary);
  const prevTotal = pick(previous);

  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const leafTotals = useMemo(() => totalsByCategory(transactions, kind, monthRange(month)), [transactions, kind, month]);
  // Sub-categories roll up into their parent; tapping a parent with sub-categories drills in.
  const rows: BreakdownRow[] = useMemo(() => {
    const subCount = new Map<string, number>();
    for (const c of categories) if (c.parentId) subCount.set(c.parentId, (subCount.get(c.parentId) ?? 0) + 1);
    return rollupTotals(leafTotals, categories).map((t) => ({ ...t, category: byId.get(t.categoryId), subCount: subCount.get(t.categoryId) }));
  }, [leafTotals, categories, byId]);
  const drillParent = drillId ? byId.get(drillId) : undefined;
  const drillTotal = rows.find((r) => r.categoryId === drillId);
  const drillRows: BreakdownRow[] = useMemo(() => {
    if (!drillParent) return [];
    const within = totalsWithin(leafTotals, categories, drillParent.id);
    const shades = shadesOf(drillParent.color, within.length, isDark);
    return within.map((t, i) => ({
      ...t,
      category: byId.get(t.categoryId),
      label: t.categoryId === drillParent.id ? `${drillParent.name} (general)` : undefined,
      shade: shades[i],
    }));
  }, [drillParent, leafTotals, categories, byId, isDark]);
  const openTransactions = (categoryId: string) =>
    router.push({ pathname: '/transactions', params: { categoryId, period: `m:${format(month, 'yyyy-MM')}` } });
  // Subscription payments per trend month, and the selected month's share of spending.
  const subBars: BarDatum[] = useMemo(() => {
    const values = sumByMonth(transactions, TREND_MONTHS, new Date(windowEndMs), subscriptionPaid);
    return trend.map((m, i) => ({
      key: m.month,
      label: m.label,
      a11yLabel: format(new Date(`${m.month}-01T00:00:00`), 'MMMM yyyy'),
      value: values[i] ?? 0,
    }));
  }, [transactions, trend, windowEndMs]);
  const subSpent = useMemo(() => sumInRange(transactions, monthRange(month), subscriptionPaid), [transactions, month]);
  const home = useSettingsStore((s) => s.currency);
  const fx = useFx();
  const totalText = useMonthlyTotalText();
  // Plans not converted yet (no exchange rate) stay visible instead of counting as ₱0.
  const runRate = totalText(totalMonthlyCost(subscriptions, home, fx));
  const hasLoans = useLoansStore((s) => s.loans.length > 0);
  const trendMonths = useMemo(() => trend.map((m) => m.month), [trend]);
  const windowEnd = useMemo(() => new Date(windowEndMs), [windowEndMs]);
  const showSubs = kind === 'expense' && (subscriptions.length > 0 || subBars.some((b) => b.value > 0));

  // Fees count under the Fees category; percentages still use the categorized sum in case
  // something has no category.
  const categorizedTotal = rows.reduce((sum, r) => sum + r.total, 0);

  if (transactions.length === 0) {
    return (
      <Screen>
        <ScreenTitle title="Analytics" />
        <View style={styles.center}>
          <EmptyState icon="pie-chart" title="Nothing to analyze yet" message="Add a few transactions and your spending by category and monthly trends will show up here." />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenTitle title="Analytics" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]} showsVerticalScrollIndicator={false}>
        {/* Month switcher */}
        <View style={styles.monthRow}>
          <IconButton icon="chevron-back" onPress={() => setMonth((m) => addMonths(m, -1))} accessibilityLabel="Previous month" />
          <AppText variant="subheading" align="center" style={styles.flex} accessibilityRole="header">
            {format(month, 'MMMM yyyy')}
          </AppText>
          <IconButton
            icon="chevron-forward"
            onPress={() => setMonth((m) => addMonths(m, 1))}
            disabled={isCurrentMonth}
            accessibilityLabel="Next month"
          />
        </View>

        <SegmentedControl<Kind>
          accessibilityLabel="Show expenses or income"
          appearance="solid"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setDrillId(null);
          }}
          segments={[
            { value: 'expense', label: 'Expenses', color: colors.expense },
            { value: 'income', label: 'Income', color: colors.income },
          ]}
        />

        {/* Headline */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText variant="caption" tone="muted">
            {kind === 'expense' ? 'Spent' : 'Earned'} in {format(month, 'MMMM')}
          </AppText>
          <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
            {money(total)}
          </AppText>
          <Comparison current={total} previous={prevTotal} previousLabel={format(addMonths(month, -1), 'MMM')} />
        </View>

        {/* Trend */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <AppText variant="bodyStrong">{kind === 'expense' ? 'Spending' : 'Income'} by month</AppText>
          <AppText variant="caption" tone="subtle" style={styles.cardSub}>
            Tap a month to see its breakdown
          </AppText>
          <MonthlyBars
            data={bars}
            selectedIndex={selectedIndex}
            color={seriesColor}
            formatValue={(v) => money(v, { compact: true })}
            onSelect={(i) => {
              const m = trend[i];
              if (m) setMonth(new Date(`${m.month}-01T00:00:00`));
            }}
          />
        </View>

        {/* Subscriptions */}
        {showSubs ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppText variant="bodyStrong">Subscriptions</AppText>
            <AppText variant="caption" tone="subtle" style={styles.cardSub}>
              {subSpent > 0
                ? `${money(subSpent)} paid in ${format(month, 'MMMM')}${
                    summary.expenses > 0 ? `, ${Math.round((subSpent / summary.expenses) * 100)}% of spending` : ''
                  } · ${runRate}/mo active now`
                : `No subscription payments in ${format(month, 'MMMM')} · ${runRate}/mo active now`}
            </AppText>
            <MonthlyBars
              data={subBars}
              selectedIndex={selectedIndex}
              color={colors.transfer}
              formatValue={(v) => money(v, { compact: true })}
              onSelect={(i) => {
                const m = trend[i];
                if (m) setMonth(new Date(`${m.month}-01T00:00:00`));
              }}
            />
          </View>
        ) : null}

        {/* Lending: kept out of spending and income above */}
        {hasLoans ? (
          <LendingCard
            transactions={transactions}
            months={trendMonths}
            windowEnd={windowEnd}
            selectedIndex={selectedIndex}
            onSelect={(i) => {
              const m = trend[i];
              if (m) setMonth(new Date(`${m.month}-01T00:00:00`));
            }}
          />
        ) : null}

        {/* Categories */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {drillParent ? (
            <>
              <View style={[styles.drillHeader, { borderBottomColor: colors.separator }]}>
                <IconButton icon="chevron-back" size={18} onPress={() => setDrillId(null)} accessibilityLabel="Back to all categories" background={colors.surfaceAlt} />
                <CategoryIcon icon={drillParent.icon} color={drillParent.color} size={34} solid />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {drillParent.name}
                  </AppText>
                  <AppText variant="micro" tone="subtle">
                    {categorizedTotal > 0 && drillTotal ? `${Math.round((drillTotal.total / categorizedTotal) * 100)}% of ${format(month, 'MMM')} · ` : ''}
                    {drillTotal?.count ?? 0} {drillTotal?.count === 1 ? 'transaction' : 'transactions'}
                  </AppText>
                </View>
                <AppText variant="bodyStrong" tabular>
                  {money(drillTotal?.total ?? 0)}
                </AppText>
              </View>
              {drillRows.length === 0 ? (
                <AppText variant="body" tone="muted">
                  Nothing in {drillParent.name} in {format(month, 'MMMM')}.
                </AppText>
              ) : (
                <CategoryBreakdown
                  rows={drillRows}
                  total={drillTotal?.total ?? 0}
                  color={seriesColor}
                  formatValue={(v) => money(v)}
                  onPressRow={(r) => openTransactions(r.categoryId)}
                />
              )}
              <PressableScale
                onPress={() => openTransactions(drillParent.id)}
                hapticFeedback="selection"
                scaleTo={0.98}
                accessibilityRole="button"
                style={[styles.drillFooter, { borderTopColor: colors.separator }]}
              >
                <AppText variant="caption" tone="muted" weight="600">
                  View all {drillParent.name} transactions
                </AppText>
                <Icon name="chevron-forward" size={15} color={colors.textMuted} />
              </PressableScale>
            </>
          ) : (
            <>
              <AppText variant="bodyStrong">{kind === 'expense' ? 'Spending' : 'Income'} by category</AppText>
              {rows.length > 0 ? (
                <AppText variant="caption" tone="subtle" style={styles.cardSub}>
                  {rows.some((r) => (r.subCount ?? 0) > 0)
                    ? 'Tap a category to see its sub-categories or transactions'
                    : 'Tap a category to see its transactions'}
                </AppText>
              ) : null}
              {rows.length === 0 ? (
                <AppText variant="body" tone="muted">
                  No {kind === 'expense' ? 'expenses' : 'income'} in {format(month, 'MMMM')}.
                </AppText>
              ) : (
                <CategoryBreakdown
                  rows={rows}
                  total={categorizedTotal}
                  color={seriesColor}
                  formatValue={(v) => money(v)}
                  onPressRow={(r) => ((r.subCount ?? 0) > 0 ? setDrillId(r.categoryId) : openTransactions(r.categoryId))}
                />
              )}
            </>
          )}
          {kind === 'expense' && summary.expenses > categorizedTotal ? (
            <AppText variant="caption" tone="subtle" style={styles.note}>
              Plus {money(summary.expenses - categorizedTotal)} without a category.
            </AppText>
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

/** "▲ 12% vs Oct": the arrow and words carry the meaning, not color. */
function Comparison({ current, previous, previousLabel }: { current: number; previous: number; previousLabel: string }) {
  const { colors } = useTheme();
  if (previous === 0) {
    return (
      <AppText variant="caption" tone="muted">
        No data for {previousLabel} to compare
      </AppText>
    );
  }
  const change = Math.round(((current - previous) / previous) * 100);
  const icon = change > 0 ? 'arrow-up' : change < 0 ? 'arrow-down' : 'remove';
  return (
    <View style={styles.compare}>
      <Icon name={icon} size={14} color={colors.textMuted} />
      <AppText variant="caption" tone="muted" tabular>
        {change === 0 ? 'Same as' : `${Math.abs(change)}% ${change > 0 ? 'more than' : 'less than'}`} {previousLabel}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  center: { flex: 1, justifyContent: 'center', paddingBottom: 80 },
  flex: { flex: 1 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  cardSub: { marginBottom: spacing.md },
  compare: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  note: { marginTop: spacing.md },
  drillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm + 2,
    paddingBottom: spacing.md,
    marginBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  drillFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.lg,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
