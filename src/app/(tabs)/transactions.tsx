import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { ScrollView as GestureScrollView } from 'react-native-gesture-handler';
import { router, useLocalSearchParams } from 'expo-router';
import { addMonths, format, startOfMonth, startOfYear } from 'date-fns';
import { AccountCard } from '../../components/cards/AccountCard';
import { SectionHeader, SectionItem } from '../../components/transactions/GroupedTransactions';
import { closeOpenSwipeRow } from '../../components/transactions/SwipeableTransactionRow';
import { AppText } from '../../components/ui/AppText';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { OptionSheet, type SheetOption } from '../../components/ui/OptionSheet';
import { TextField } from '../../components/ui/TextField';
import { spacing } from '../../constants/theme';
import { useAccountLabeler, useSortedAccounts } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { dayLabel } from '../../lib/dates';
import { useToday } from '../../hooks/useSubscriptions';
import { CategorySheet } from '../../components/CategorySheet';
import { FEE_CATEGORY_ID, isSystemCategory } from '../../constants/categories';
import { descendantIds } from '../../lib/categoryTree';
import { categoryShare, feeOf, groupByDay, inRange, type DateRange } from '../../lib/selectors';
import { useCategoriesStore } from '../../store/categoriesStore';
import type { Transaction, TransactionType } from '../../types/models';

type TypeFilter = 'all' | TransactionType;
/** 'all', 'last3', 'year', or one month as 'm:yyyy-MM'. */
type Period = string;

const MONTHS_LISTED = 12;

const monthStart = (key: string) => new Date(`${key}-01T00:00:00`);

function periodRange(period: Period, now = new Date()): DateRange | null {
  const thisMonth = startOfMonth(now);
  if (period === 'last3') return { start: addMonths(thisMonth, -2), end: addMonths(thisMonth, 1) };
  if (period === 'year') return { start: startOfYear(now), end: addMonths(thisMonth, 1) };
  if (period.startsWith('m:')) {
    const start = monthStart(period.slice(2));
    return { start, end: addMonths(start, 1) };
  }
  return null;
}

function periodLabel(period: Period): string {
  if (period === 'last3') return 'Last 3 months';
  if (period === 'year') return 'This year';
  if (period.startsWith('m:')) {
    const d = monthStart(period.slice(2));
    return format(d, d.getFullYear() === new Date().getFullYear() ? 'MMMM' : 'MMM yyyy');
  }
  return 'All time';
}

function periodOptions(now = new Date()): SheetOption<Period>[] {
  const thisMonth = startOfMonth(now);
  const months = Array.from({ length: MONTHS_LISTED }, (_, i) => {
    const d = addMonths(thisMonth, -i);
    return {
      value: `m:${format(d, 'yyyy-MM')}`,
      label: format(d, 'MMMM yyyy'),
      description: i === 0 ? 'This month' : i === 1 ? 'Last month' : undefined,
    };
  });
  return [
    { value: 'all', label: 'All time' },
    { value: 'last3', label: 'Last 3 months' },
    { value: 'year', label: `This year (${format(now, 'yyyy')})` },
    ...months,
  ];
}

const parseType = (t?: string): TypeFilter => (t === 'income' || t === 'expense' || t === 'transfer' ? t : 'all');

/**
 * Transactions tab: full, searchable transaction list.
 * Overview and Analytics open it pre-filtered: /transactions?categoryId=…&period=m:yyyy-MM&type=…
 */
export default function TransactionsScreen() {
  const params = useLocalSearchParams<{ categoryId?: string; period?: string; type?: string }>();
  const { colors } = useTheme();
  const money = useMoney();
  const { all } = useSortedAccounts();
  const accountLabel = useAccountLabeler();
  const [query, setQuery] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [type, setType] = useState<TypeFilter>(parseType(params.type));
  const [period, setPeriod] = useState<Period>(params.period?.startsWith('m:') ? params.period : 'all');
  const [categoryId, setCategoryId] = useState<string | null>(params.categoryId ?? null);
  const categories = useCategoriesStore((s) => s.categories);
  const category = categoryId ? categories.find((c) => c.id === categoryId) : undefined;
  const categoryParent = category?.parentId ? categories.find((c) => c.id === category.parentId) : undefined;
  // A parent also matches its sub-categories.
  const categoryIds = useMemo(() => (categoryId ? descendantIds(categories, categoryId) : null), [categories, categoryId]);
  const subCount = categoryIds ? categoryIds.size - 1 : 0;
  const [sheet, setSheet] = useState<'card' | 'period' | 'category' | null>(null);

  // The tab stays mounted, so filters passed by Overview/Analytics are applied when they arrive
  // (state adjusted during render), then cleared from the route so the same link works again
  // and a plain tab tap keeps the user's own filters.
  const incoming = params.categoryId || params.period || params.type ? `${params.categoryId}|${params.period}|${params.type}` : '';
  const [appliedLink, setAppliedLink] = useState(incoming);
  if (incoming !== appliedLink) {
    setAppliedLink(incoming);
    if (incoming) {
      setQuery('');
      setAccountId(null);
      setType(parseType(params.type));
      setPeriod(params.period?.startsWith('m:') ? params.period : 'all');
      setCategoryId(params.categoryId ?? null);
    }
  }
  useEffect(() => {
    if (incoming) router.setParams({ categoryId: undefined, period: undefined, type: undefined });
  }, [incoming]);
  // Typing stays responsive: the full-history filter runs on the deferred query.
  const deferredQuery = useDeferredValue(query);
  const list = useFilteredTransactions({ accountId, query: deferredQuery });
  // Period filters ("This month", "Last 3 months"…) and day headers move on at midnight.
  const today = useToday();
  const filtered = useMemo(() => {
    const range = periodRange(period, today);
    // Fees also lists expenses and transfers that carry a fee.
    const inCategory = (t: Transaction) =>
      !categoryIds || (t.categoryId !== undefined && categoryIds.has(t.categoryId)) || (categoryId === FEE_CATEGORY_ID && feeOf(t) > 0);
    return list.filter((t) => (type === 'all' || t.type === type) && (!range || inRange(t, range)) && inCategory(t));
  }, [list, type, period, categoryId, categoryIds, today]);
  // Only the part that counts toward the category (an expense's fee goes to Fees), matching Analytics.
  const categoryTotal =
    categoryId && categoryIds
      ? filtered.reduce(
          (sum, t) => sum + (categoryId === FEE_CATEGORY_ID || !t.categoryId || !categoryIds.has(t.categoryId) ? categoryShare(t, categoryId) : categoryShare(t, t.categoryId)),
          0,
        )
      : null;
  // Offered in the category filter: the chosen type's categories (expense first when showing all types).
  const filterCategories = useMemo(() => {
    const visible = categories.filter((c) => !isSystemCategory(c.id) && (type === 'all' || type === 'transfer' || c.type === type));
    return [...visible.filter((c) => c.type === 'expense'), ...visible.filter((c) => c.type === 'income')];
  }, [categories, type]);
  const sections = useMemo(() => groupByDay(filtered, (iso) => dayLabel(iso, today)), [filtered, today]);

  const card = accountId ? all.find((a) => a.id === accountId) : undefined;
  const cardOptions: SheetOption<string | null>[] = [
    { value: null, label: 'All cards', left: <Icon name="albums-outline" size={22} color={colors.text} /> },
    ...all.map((a) => ({
      value: a.id,
      label: accountLabel(a),
      description: a.archived ? 'Archived' : undefined,
      left: <AccountCard account={a} size="mini" width={56} showBalance={false} />,
    })),
  ];
  const filtersOn = query !== '' || type !== 'all' || accountId !== null || period !== 'all' || categoryId !== null;
  const clearFilters = () => {
    setQuery('');
    setType('all');
    setAccountId(null);
    setPeriod('all');
    setCategoryId(null);
  };

  return (
    <Screen>
      <ScreenTitle title="Transactions" />
      <View style={styles.filters}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes, categories, amounts"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search transactions"
          left={<Icon name="search" size={18} color={colors.textSubtle} />}
          right={query ? <IconButton icon="close-circle" size={18} onPress={() => setQuery('')} accessibilityLabel="Clear search" background={colors.transparent} color={colors.textSubtle} /> : undefined}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
          <Chip
            label={
              !categoryId
                ? 'All categories'
                : !category
                  ? 'Deleted category'
                  : categoryParent
                    ? `${categoryParent.name} › ${category.name}`
                    : subCount > 0
                      ? `${category.name} (+${subCount})`
                      : category.name
            }
            icon="pricetag-outline"
            trailingIcon="chevron-down"
            selected={!!categoryId}
            onPress={() => setSheet('category')}
          />
          <Chip label={card ? accountLabel(card) : 'All cards'} icon="card-outline" trailingIcon="chevron-down" selected={!!card} onPress={() => setSheet('card')} />
          <Chip label={periodLabel(period)} icon="calendar-outline" trailingIcon="chevron-down" selected={period !== 'all'} onPress={() => setSheet('period')} />
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
            <Chip key={t} label={t === 'all' ? 'All types' : t[0]!.toUpperCase() + t.slice(1)} selected={type === t} onPress={() => setType(t)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        // Gesture-aware scroll view: once the list scrolls it cancels any row swipe in progress.
        renderScrollComponent={(props) => <GestureScrollView {...props} />}
        onScrollBeginDrag={closeOpenSwipeRow}
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled={false}
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.listContent, { paddingBottom: TAB_BAR_CLEARANCE }]}
        renderSectionHeader={({ section }) => <SectionHeader section={section} perspectiveAccountId={accountId ?? undefined} />}
        renderItem={({ item, index, section }) => (
          <SectionItem tx={item} index={index} count={section.data.length} perspectiveAccountId={accountId ?? undefined} />
        )}
        ListHeaderComponent={
          filtered.length > 0 ? (
            <AppText variant="caption" tone="subtle" style={styles.count}>
              {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
              {categoryTotal !== null ? ` · ${money(categoryTotal)}` : ''}
              {subCount > 0 ? ' · incl. sub-categories' : ''}
            </AppText>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon={filtersOn ? 'search' : 'receipt-outline'}
            title={filtersOn ? 'No matches' : 'No transactions'}
            message={filtersOn ? 'Try a different search or filter.' : 'Tap + to record your first transaction.'}
            actionLabel={filtersOn ? 'Clear filters' : 'Add transaction'}
            onAction={filtersOn ? clearFilters : () => router.push('/transaction/new')}
          />
        }
      />
      <OptionSheet
        visible={sheet === 'card'}
        title="Card"
        options={cardOptions}
        selected={accountId}
        onSelect={(v) => {
          setAccountId(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <CategorySheet
        visible={sheet === 'category'}
        title="Filter by category"
        categories={filterCategories}
        selected={categoryId}
        onSelect={(id) => {
          setCategoryId(id);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
        filter
      />
      <OptionSheet
        visible={sheet === 'period'}
        title="Date"
        options={periodOptions(today)}
        selected={period}
        onSelect={(v) => {
          setPeriod(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  filters: { paddingHorizontal: spacing.xl, gap: spacing.xs },
  chipRow: { gap: spacing.sm, paddingVertical: spacing.xs, alignItems: 'center' },
  divider: { width: StyleSheet.hairlineWidth, height: 24, marginHorizontal: spacing.xs },
  listContent: { paddingHorizontal: spacing.xl },
  count: { marginTop: spacing.sm, marginLeft: spacing.xs },
});
