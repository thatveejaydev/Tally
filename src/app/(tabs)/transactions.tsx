import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, SectionList, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { GestureDetector, ScrollView as GestureScrollView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeInLeft, FadeInRight } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { router, useLocalSearchParams } from 'expo-router';
import { format } from 'date-fns';
import { SectionHeader, SectionItem } from '../../components/transactions/GroupedTransactions';
import { closeOpenSwipeRow } from '../../components/transactions/SwipeableTransactionRow';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { TextField } from '../../components/ui/TextField';
import { DURATION, EASE_OUT } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { monthDirection, monthFromPeriodParam, monthKey, monthStart, monthStripKeys, shiftMonthKey } from '../../lib/months';
import { groupByDay, inRange, monthRange, summarize, summarizeAll, txTime } from '../../lib/selectors';

/** A horizontal swipe this long (px) or this fast (px/s) changes the month. */
const SWIPE_DISTANCE = 60;
const SWIPE_VELOCITY = 500;
/** The new month slides in from the side it came from. */
const ENTER_NEXT = FadeInRight.duration(DURATION.base + 40).easing(EASE_OUT);
const ENTER_PREVIOUS = FadeInLeft.duration(DURATION.base + 40).easing(EASE_OUT);

/**
 * Transactions tab: one month at a time with that month's income, spending and net on top and
 * its transactions grouped by day. Swipe left/right (or tap the month strip) to change months.
 * Search looks across all months. Overview and Analytics open a month: /transactions?period=m:yyyy-MM
 */
export default function TransactionsScreen() {
  const params = useLocalSearchParams<{ period?: string }>();
  const { colors } = useTheme();
  const money = useMoney();
  const today = useToday();
  // `direction` says which way the last month change went, for the slide-in.
  const [{ month, direction }, setView] = useState(() => ({ month: monthFromPeriodParam(params.period) ?? monthKey(today), direction: 0 }));
  const selectMonth = (key: string) => setView((v) => ({ month: key, direction: monthDirection(v.month, key) }));
  const [oldestFirst, setOldestFirst] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  // The tab stays mounted: apply a month passed by a link when it arrives, then clear it from
  // the route so the same link works again.
  const incoming = monthFromPeriodParam(params.period) ?? '';
  const [appliedLink, setAppliedLink] = useState(incoming);
  if (incoming !== appliedLink) {
    setAppliedLink(incoming);
    if (incoming) {
      setView({ month: incoming, direction: monthDirection(month, incoming) });
      setSearching(false);
      setQuery('');
    }
  }
  useEffect(() => {
    if (params.period !== undefined) router.setParams({ period: undefined });
  }, [params.period]);

  const all = useFilteredTransactions();
  // Typing stays responsive: the full-history search runs on the deferred query.
  const deferredQuery = useDeferredValue(query.trim());
  const matches = useFilteredTransactions({ query: searching ? deferredQuery : '' });

  // `all` is newest first.
  const newest = all.length ? txTime(all[0]!) : undefined;
  const oldest = all.length ? txTime(all[all.length - 1]!) : undefined;
  const months = useMemo(
    () =>
      monthStripKeys({
        today,
        selected: month,
        newest: newest === undefined ? undefined : new Date(newest),
        oldest: oldest === undefined ? undefined : new Date(oldest),
      }),
    [today, month, newest, oldest],
  );

  const thisMonth = monthKey(today);
  const range = useMemo(() => monthRange(monthStart(month)), [month]);
  const summary = useMemo(() => summarize(all, range), [all, range]);
  const showingSearch = searching && deferredQuery !== '';
  const visible = useMemo(() => {
    const list = showingSearch ? matches : all.filter((t) => inRange(t, range));
    return oldestFirst ? [...list].reverse() : list;
  }, [showingSearch, matches, all, range, oldestFirst]);
  const searchTotals = useMemo(() => (showingSearch ? summarizeAll(matches) : null), [showingSearch, matches]);
  const sections = useMemo(() => groupByDay(visible, (iso) => format(new Date(iso), 'EEEE, MMMM d, yyyy')), [visible]);

  const shiftMonth = (by: number) => {
    haptic.selection();
    closeOpenSwipeRow();
    setView((v) => ({ month: shiftMonthKey(v.month, by), direction: by > 0 ? 1 : -1 }));
  };
  // Swipe left for the next month, right for the previous one. Transaction rows activate their own
  // swipe (edit/delete) sooner, so they keep it; vertical drags stay with the list.
  const monthSwipe = usePanGesture({
    enabled: !searching,
    activeOffsetX: [-40, 40],
    failOffsetY: [-15, 15],
    onDeactivate: (e) => {
      'worklet';
      if (e.translationX <= -SWIPE_DISTANCE || e.velocityX <= -SWIPE_VELOCITY) scheduleOnRN(shiftMonth, 1);
      else if (e.translationX >= SWIPE_DISTANCE || e.velocityX >= SWIPE_VELOCITY) scheduleOnRN(shiftMonth, -1);
    },
  });

  const closeSearch = () => {
    setSearching(false);
    setQuery('');
  };

  return (
    <Screen>
      <ScreenTitle
        title="Transactions"
        right={
          <>
            {!searching && month !== thisMonth ? (
              <IconButton icon="today-outline" onPress={() => selectMonth(thisMonth)} accessibilityLabel="Go to this month" />
            ) : null}
            <IconButton
              icon={searching ? 'close' : 'search'}
              onPress={searching ? closeSearch : () => setSearching(true)}
              accessibilityLabel={searching ? 'Close search' : 'Search transactions'}
            />
            <IconButton
              icon="swap-vertical"
              onPress={() => setOldestFirst((v) => !v)}
              accessibilityLabel={oldestFirst ? 'Sorted oldest first. Show newest first' : 'Sorted newest first. Show oldest first'}
              color={oldestFirst ? colors.background : undefined}
              background={oldestFirst ? colors.accent : undefined}
            />
          </>
        }
      />
      {searching ? (
        <View style={styles.search}>
          <TextField
            value={query}
            onChangeText={setQuery}
            placeholder="Search all transactions"
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search transactions"
            left={<Icon name="search" size={18} color={colors.textSubtle} />}
          />
        </View>
      ) : (
        <MonthStrip months={months} selected={month} current={thisMonth} onSelect={selectMonth} />
      )}
      <GestureDetector gesture={monthSwipe}>
        <Animated.View
          // A new key per month remounts the content so it slides in (and the list starts at the top).
          key={searching ? 'search' : month}
          entering={searching || direction === 0 ? undefined : direction > 0 ? ENTER_NEXT : ENTER_PREVIOUS}
          style={styles.flex}
        >
          {searching ? null : (
            <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <SummaryCell label="Income" value={`+${money(summary.income)}`} color={colors.income} />
              <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
              <SummaryCell label="Spent" value={`−${money(summary.expenses)}`} color={colors.expense} />
              <View style={[styles.summaryDivider, { backgroundColor: colors.border }]} />
              <SummaryCell label="Net" value={money(summary.net, { signed: true })} />
            </View>
          )}
          <SectionList
            // Gesture-aware scroll view: once the list scrolls it cancels any row swipe in progress.
            renderScrollComponent={(props) => <GestureScrollView {...props} />}
            onScrollBeginDrag={closeOpenSwipeRow}
            sections={sections}
            keyExtractor={(t) => t.id}
            stickySectionHeadersEnabled={false}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            style={styles.flex}
            contentContainerStyle={[styles.listContent, { paddingBottom: TAB_BAR_CLEARANCE }]}
            renderSectionHeader={({ section }) => <SectionHeader section={section} />}
            renderSectionFooter={() => <View style={styles.dayGap} />}
            renderItem={({ item, index, section }) => <SectionItem tx={item} index={index} count={section.data.length} />}
            ListHeaderComponent={
              searchTotals && visible.length > 0 ? (
                <View style={styles.searchSummary}>
                  <AppText variant="caption" tone="muted">
                    {visible.length} result{visible.length === 1 ? '' : 's'}
                  </AppText>
                  <View style={styles.searchTotals}>
                    {searchTotals.income > 0 ? (
                      <AppText variant="caption" weight="700" color={colors.income} tabular>
                        +{money(searchTotals.income)}
                      </AppText>
                    ) : null}
                    {searchTotals.expenses > 0 ? (
                      <AppText variant="caption" weight="700" color={colors.expense} tabular>
                        −{money(searchTotals.expenses)}
                      </AppText>
                    ) : null}
                  </View>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              searching ? (
                deferredQuery ? (
                  <EmptyState icon="search" title="No matches" message="Try a different search." />
                ) : undefined
              ) : (
                <EmptyState
                  icon="receipt-outline"
                  title={`Nothing in ${format(monthStart(month), 'MMMM yyyy')}`}
                  message="Swipe to another month, or tap + to record a transaction."
                  actionLabel="Add transaction"
                  onAction={() => router.push('/transaction/new')}
                />
              )
            }
          />
        </Animated.View>
      </GestureDetector>
    </Screen>
  );
}

function SummaryCell({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.summaryCell}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="subheading" color={color} tabular numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
        {value}
      </AppText>
    </View>
  );
}

/** Horizontally scrolling month tabs; keeps the selected month centered. */
function MonthStrip({
  months,
  selected,
  current,
  onSelect,
}: {
  months: string[];
  selected: string;
  /** This month, marked with a dot. */
  current: string;
  onSelect: (key: string) => void;
}) {
  const { colors } = useTheme();
  const ref = useRef<ScrollViewInstance>(null);
  const layouts = useRef(new Map<string, { x: number; width: number }>());
  const [stripWidth, setStripWidth] = useState(0);

  const center = (key: string, animated: boolean) => {
    const l = layouts.current.get(key);
    if (l && stripWidth) ref.current?.scrollTo({ x: Math.max(0, l.x + l.width / 2 - stripWidth / 2), animated });
  };
  useEffect(() => center(selected, true), [selected, stripWidth]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <View style={[styles.stripWrap, { borderBottomColor: colors.border }]} onLayout={(e) => setStripWidth(e.nativeEvent.layout.width)}>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
        {months.map((key) => {
          const active = key === selected;
          return (
            <PressableScale
              key={key}
              onPress={() => onSelect(key)}
              hapticFeedback="selection"
              scaleTo={0.96}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${format(monthStart(key), 'MMMM yyyy')}${key === current ? ', this month' : ''}`}
              onLayout={(e) => {
                layouts.current.set(key, e.nativeEvent.layout);
                // Months added in front shift every tab, so re-center without animating.
                if (active) center(key, false);
              }}
              style={styles.tab}
            >
              <View style={styles.tabLabel}>
                <AppText variant="bodyStrong" tone={active ? 'default' : 'subtle'}>
                  {format(monthStart(key), 'MMM yyyy')}
                </AppText>
                {key === current ? <View style={[styles.currentDot, { backgroundColor: colors.income }]} /> : null}
              </View>
              <View style={[styles.indicator, { backgroundColor: active ? colors.accent : colors.transparent }]} />
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  search: { paddingHorizontal: spacing.xl, paddingTop: spacing.xs, paddingBottom: spacing.md },
  stripWrap: { borderBottomWidth: StyleSheet.hairlineWidth, marginTop: spacing.xs },
  strip: { paddingHorizontal: spacing.md },
  tab: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, alignItems: 'center', gap: spacing.md },
  tabLabel: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  currentDot: { width: 6, height: 6, borderRadius: 3 },
  indicator: { height: 3, alignSelf: 'stretch', borderRadius: 2 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.xl,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    gap: spacing.md,
  },
  summaryCell: { flex: 1, alignItems: 'center', gap: spacing.xs },
  summaryDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  dayGap: { height: spacing.lg },
  searchSummary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.xs, paddingTop: spacing.xs },
  searchTotals: { flexDirection: 'row', gap: spacing.md },
  listContent: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
});
