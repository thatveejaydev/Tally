import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { format, formatDistanceToNow, isToday } from 'date-fns';
import { enterUp } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useFx, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { currencySymbol } from '../../lib/money';
import { isForeign, monthForecast, resolveRate, subscriptionCurrency } from '../../lib/subscriptions';
import { useFxStore } from '../../store/fxStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { formatRate, RateSheet } from './RateSheet';

/** "This month": confirmed payments (exact) + charges still to come (estimated for other currencies). */
export function MonthForecastCard() {
  const { colors } = useTheme();
  const money = useMoney();
  const today = useToday();
  const fx = useFx();
  const fetchedAt = useFxStore((s) => s.fetchedAt);
  const home = useSettingsStore((s) => s.currency);
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const transactions = useTransactionsStore((s) => s.transactions);
  const [editing, setEditing] = useState<string | null>(null);

  const f = useMemo(() => monthForecast(subs, transactions, home, fx, today), [subs, transactions, home, fx, today]);

  /** Foreign currencies used by active subscriptions, with the rate shown in the footer. */
  const rates = useMemo(() => {
    const seen = new Map<string, ReturnType<typeof resolveRate>>();
    for (const s of subs) {
      if (s.status !== 'active' || !isForeign(s, home)) continue;
      const cur = subscriptionCurrency(s, home);
      if (seen.has(cur)) continue;
      // Card markup differs per card, so the footer shows the plain rate for the currency
      // (falling back to the rate implied by this subscription's last payment).
      seen.set(cur, resolveRate({ currency: cur, accountId: '', homeRate: s.homeRate }, home, fx));
    }
    return [...seen].map(([currency, rate]) => ({ currency, rate }));
  }, [subs, home, fx]);

  const unconverted = f.due.unconverted.map((u) => money(u.amount, { currency: u.currency })).join(' + ');
  const onlyUnconverted = f.total === 0 && unconverted !== '';
  const headline = onlyUnconverted ? unconverted : `${f.estimated ? '≈ ' : ''}${money(f.total)}`;
  const paidShare = f.total > 0 ? f.paid.total / f.total : 0;
  const missing = rates.filter((r) => r.rate === null);
  const updated = fetchedAt ? new Date(fetchedAt) : null;

  return (
    <Animated.View entering={enterUp()} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.head}>
        <AppText variant="bodyStrong" accessibilityRole="header">
          This month
        </AppText>
        <AppText variant="caption" tone="subtle">
          {format(today, 'MMMM')}
        </AppText>
      </View>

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

      <View style={styles.legend}>
        <LegendRow color={colors.income} label={`Paid · ${f.paid.count}`} value={money(f.paid.total)} />
        <LegendRow
          color={colors.border}
          label={`Still due · ${f.due.count}`}
          value={
            f.due.total === 0 && unconverted
              ? unconverted
              : `${f.due.estimated ? '≈ ' : ''}${money(f.due.total)}${f.due.total > 0 && unconverted ? ` + ${unconverted}` : ''}`
          }
        />
      </View>

      {missing.length > 0 ? (
        <View style={[styles.prompt, { backgroundColor: colors.surfaceAlt }]}>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Set a {missing.map((m) => m.currency).join('/')} rate to see this in {currencySymbol(home)}
          </AppText>
          <Button label="Set rate" size="sm" onPress={() => setEditing(missing[0]!.currency)} />
        </View>
      ) : null}

      {rates.some((r) => r.rate !== null) ? (
        <View style={[styles.foot, { borderTopColor: colors.separator }]}>
          <View style={styles.flex}>
            {rates
              .filter((r) => r.rate !== null)
              .map(({ currency, rate }) => (
                <Pressable key={currency} onPress={() => setEditing(currency)} accessibilityRole="button" accessibilityLabel={`Edit ${currency} rate`} hitSlop={4}>
                  <AppText variant="caption" tone="subtle" numberOfLines={1}>
                    {currencySymbol(currency)}1 = {currencySymbol(home)}
                    {formatRate(rate!.rate)} ·{' '}
                    {rate!.source === 'manual'
                      ? 'your rate'
                      : rate!.source === 'market'
                        ? `market, ${updated ? (isToday(updated) ? 'updated today' : `updated ${formatDistanceToNow(updated, { addSuffix: true })}`) : 'saved'}`
                        : 'from your last payment'}
                    {'  '}
                    <AppText variant="caption" weight="700">
                      Edit
                    </AppText>
                  </AppText>
                </Pressable>
              ))}
          </View>
        </View>
      ) : null}

      {f.estimated ? (
        <AppText variant="caption" tone="subtle">
          ≈ estimated from exchange rates, plus what your card usually adds. Payments you confirm are exact.
        </AppText>
      ) : null}

      <RateSheet currency={editing} onClose={() => setEditing(null)} />
    </Animated.View>
  );
}

function LegendRow({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="caption" tone="muted" style={styles.flex}>
        {label}
      </AppText>
      <AppText variant="caption" weight="700" tabular numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', flexDirection: 'row', marginTop: spacing.xs },
  legend: { gap: spacing.xs },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, paddingLeft: spacing.md, borderRadius: radius.md },
  foot: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, flexDirection: 'row' },
});
