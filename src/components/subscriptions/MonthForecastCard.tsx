import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { differenceInCalendarMonths, format, parseISO } from 'date-fns';
import { enterUp } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useFx, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { currencySymbol } from '../../lib/money';
import { isForeign, monthForecast, resolveRate, subscriptionCurrency } from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { SegmentedControl } from '../ui/SegmentedControl';
import { RateSheet } from './RateSheet';

type View_ = 'month' | 'all';

/**
 * Subscriptions summary with a small "Month / All time" switch.
 * Month: confirmed payments (exact) + charges still to come (estimated for other currencies).
 * All time: every confirmed subscription payment, in what the cards were charged.
 */
export function MonthForecastCard() {
  const { colors } = useTheme();
  const money = useMoney();
  const today = useToday();
  const fx = useFx();
  const home = useSettingsStore((s) => s.currency);
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const transactions = useTransactionsStore((s) => s.transactions);
  const [editing, setEditing] = useState<string | null>(null);
  // Remembered between visits.
  const view: View_ = useSettingsStore((s) => (s.showSubscriptionTotalPaid ? 'all' : 'month'));
  const setView = (v: View_) => useSettingsStore.getState().update({ showSubscriptionTotalPaid: v === 'all' });

  const f = useMemo(() => monthForecast(subs, transactions, home, fx, today), [subs, transactions, home, fx, today]);

  /** Foreign currencies used by active subscriptions (to prompt for a missing rate; rates are edited in Settings). */
  const rates = useMemo(() => {
    const seen = new Map<string, ReturnType<typeof resolveRate>>();
    for (const s of subs) {
      if (s.status !== 'active' || !isForeign(s, home)) continue;
      const cur = subscriptionCurrency(s, home);
      if (seen.has(cur)) continue;
      seen.set(cur, resolveRate({ currency: cur, accountId: '', homeRate: s.homeRate }, home, fx));
    }
    return [...seen].map(([currency, rate]) => ({ currency, rate }));
  }, [subs, home, fx]);

  const unconverted = f.due.unconverted.map((u) => money(u.amount, { currency: u.currency })).join(' + ');
  const onlyUnconverted = f.total === 0 && unconverted !== '';
  const headline = onlyUnconverted ? unconverted : `${f.estimated ? '≈ ' : ''}${money(f.total)}`;
  const paidShare = f.total > 0 ? f.paid.total / f.total : 0;
  const missing = rates.filter((r) => r.rate === null);
  const dueValue =
    f.due.total === 0 && unconverted
      ? unconverted
      : `${f.due.estimated ? '≈ ' : ''}${money(f.due.total)}${f.due.total > 0 && unconverted ? ` + ${unconverted}` : ''}`;

  return (
    <Animated.View entering={enterUp()} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.head}>
        <AppText variant="bodyStrong" accessibilityRole="header">
          {view === 'month' ? format(today, 'MMMM') : 'Total paid'}
        </AppText>
        <SegmentedControl<View_>
          size="sm"
          accessibilityLabel="Summary period"
          value={view}
          onChange={setView}
          segments={[
            { value: 'month', label: 'Month' },
            { value: 'all', label: 'All time' },
          ]}
          style={styles.switch}
        />
      </View>

      {view === 'all' ? (
        <AllTime today={today} />
      ) : (
        <>
          <View accessible accessibilityLabel={`This month ${f.estimated ? 'about ' : ''}${headline.replace('≈ ', '')}${!onlyUnconverted && unconverted ? `, plus ${unconverted}` : ''}`}>
            <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
              {headline}
            </AppText>
            {!onlyUnconverted && unconverted ? (
              <AppText variant="caption" tone="muted" tabular>
                + {unconverted}
              </AppText>
            ) : null}
          </View>

          <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]} accessibilityElementsHidden importantForAccessibility="no">
            <View style={{ width: `${Math.round(paidShare * 100)}%`, backgroundColor: colors.income }} />
          </View>

          <View style={[styles.split, { borderTopColor: colors.separator }]}>
            <Stat label="Paid" value={money(f.paid.total)} a11y={`Paid, ${f.paid.count} ${f.paid.count === 1 ? 'charge' : 'charges'}, ${money(f.paid.total)}`} />
            <View style={[styles.divider, { backgroundColor: colors.separator }]} />
            <Stat label="Still due" value={dueValue} a11y={`Still due, ${f.due.count} ${f.due.count === 1 ? 'charge' : 'charges'}, ${dueValue}`} />
          </View>

          {missing.length > 0 ? (
            <View style={[styles.prompt, { backgroundColor: colors.surfaceAlt }]}>
              <AppText variant="caption" tone="muted" style={styles.flex}>
                Set a {missing.map((m) => m.currency).join('/')} rate to see this in {currencySymbol(home)}
              </AppText>
              <Button label="Set rate" size="sm" onPress={() => setEditing(missing[0]!.currency)} />
            </View>
          ) : null}

          {f.estimated ? (
            <AppText variant="caption" tone="subtle">
              ≈ estimated from exchange rates, plus what your card usually adds. Payments you confirm are exact.
            </AppText>
          ) : null}

        </>
      )}

      <RateSheet currency={editing} onClose={() => setEditing(null)} />
    </Animated.View>
  );
}

/** All confirmed subscription payments: total, count and monthly average since the first one. */
function AllTime({ today }: { today: Date }) {
  const { colors } = useTheme();
  const money = useMoney();
  const transactions = useTransactionsStore((s) => s.transactions);
  const paid = useMemo(() => {
    let total = 0;
    let count = 0;
    let first: string | null = null;
    for (const t of transactions) {
      if (t.type !== 'expense' || t.subscriptionId === undefined) continue;
      total += t.amount;
      count += 1;
      if (first === null || t.date < first) first = t.date;
    }
    return { total, count, first: first ? parseISO(first) : null };
  }, [transactions]);
  const months = paid.first ? Math.max(1, differenceInCalendarMonths(today, paid.first) + 1) : 0;

  return (
    <>
      <View accessible accessibilityLabel={`Total paid, all time, ${money(paid.total)}`}>
        <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
          {money(paid.total)}
        </AppText>
        <AppText variant="caption" tone="subtle">
          {paid.first ? `Since ${format(paid.first, 'MMM yyyy')}` : 'Adds up as you confirm payments'}
        </AppText>
      </View>
      <View style={[styles.split, { borderTopColor: colors.separator }]}>
        <Stat label="Payments" value={`${paid.count}`} a11y={`${paid.count} payments`} />
        <View style={[styles.divider, { backgroundColor: colors.separator }]} />
        <Stat label="Avg / month" value={months > 0 ? money(Math.round(paid.total / months)) : '—'} a11y={`Average per month, ${months > 0 ? money(Math.round(paid.total / months)) : 'none yet'}`} />
      </View>
    </>
  );
}

function Stat({ label, value, a11y }: { label: string; value: string; a11y: string }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={a11y}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="subheading" weight="800" tabular numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.md },
  switch: { width: 150 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', marginTop: spacing.xs },
  split: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, marginTop: spacing.xs },
  stat: { flex: 1, gap: 2 },
  divider: { width: StyleSheet.hairlineWidth, marginRight: spacing.lg },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, paddingLeft: spacing.md, borderRadius: radius.md },
});
