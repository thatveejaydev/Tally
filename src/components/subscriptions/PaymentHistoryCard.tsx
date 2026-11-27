import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { format } from 'date-fns';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useSubscriptionMoney } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { paymentHistory, subscriptionCurrency } from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import type { Subscription } from '../../types/models';
import { MonthlyBars, type BarDatum } from '../analytics/MonthlyBars';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';

/** Changes smaller than this read as "the same" (rounding, tiny rate moves). */
const NOISE = 0.005;

function pctText(pct: number): string {
  return `${Math.round(Math.abs(pct) * 100)}%`;
}

/** "What you paid": the last 6 payments, how they moved, and why (price vs. exchange rate). */
export function PaymentHistoryCard({ sub }: { sub: Subscription }) {
  const { colors } = useTheme();
  const money = useMoney();
  const price = useSubscriptionMoney();
  const home = useSettingsStore((s) => s.currency);
  const transactions = useTransactionsStore((s) => s.transactions);
  const h = useMemo(() => paymentHistory(sub, transactions, home), [sub, transactions, home]);
  const [selected, setSelected] = useState<number | null>(null);

  // Needs at least two payments to show a trend.
  if (h.points.length < 2) return null;

  // Month names, or exact days when two payments share a month (weekly plans).
  const months = h.points.map((p) => format(p.date, 'MMM'));
  const dupes = new Set(months).size !== months.length;
  const bars: BarDatum[] = h.points.map((p) => ({
    key: p.id,
    label: dupes ? format(p.date, 'MMM d') : format(p.date, 'MMM'),
    a11yLabel: format(p.date, 'MMMM d, yyyy'),
    value: p.amount,
  }));
  const selectedIndex = selected ?? bars.length - 1;

  const since = h.sinceFirst && Math.abs(h.sinceFirst.pct) >= NOISE ? h.sinceFirst : null;
  const last = h.lastChange;
  const lastFlat = !last || Math.abs(last.pct) < NOISE;
  const cur = subscriptionCurrency(sub, home);

  let causeText: string | null = null;
  if (h.cause?.kind === 'rate') {
    causeText = `${cur} price unchanged at ${price(sub, h.cause.price)} since ${format(h.cause.since, 'MMM')}. The change is the exchange rate.`;
  } else if (h.cause?.kind === 'price') {
    causeText = `Price changed from ${price(sub, h.cause.from)} to ${price(sub, h.cause.to)}.`;
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.head}>
        <AppText variant="bodyStrong" accessibilityRole="header">
          What you paid
        </AppText>
        {since ? (
          <View style={styles.trend} accessible accessibilityLabel={`${since.pct > 0 ? 'Up' : 'Down'} ${pctText(since.pct)} since ${format(since.from, 'MMMM')}`}>
            <Icon name={since.pct > 0 ? 'caret-up' : 'caret-down'} size={12} color={since.pct > 0 ? colors.warning : colors.income} />
            <AppText variant="caption" weight="700" color={since.pct > 0 ? colors.warning : colors.income}>
              {pctText(since.pct)} since {format(since.from, 'MMM')}
            </AppText>
          </View>
        ) : null}
      </View>

      <MonthlyBars
        data={bars}
        selectedIndex={selectedIndex}
        color={colors.expense}
        formatValue={(v) => money(v, { compact: true })}
        onSelect={setSelected}
        height={110}
      />

      <View style={[styles.stats, { borderTopColor: colors.separator }]}>
        <View style={styles.stat}>
          <AppText variant="caption" tone="muted">
            Average
          </AppText>
          <AppText variant="bodyStrong" tabular>
            {money(h.average)}
          </AppText>
        </View>
        <View style={styles.stat}>
          <AppText variant="caption" tone="muted">
            Last vs. before
          </AppText>
          <AppText
            variant="bodyStrong"
            tabular
            color={lastFlat ? colors.text : last!.amount > 0 ? colors.warning : colors.income}
          >
            {lastFlat ? 'Same' : `${last!.amount > 0 ? '+' : '−'}${money(Math.abs(last!.amount))} (${pctText(last!.pct)})`}
          </AppText>
        </View>
      </View>

      {causeText ? (
        <View style={styles.cause}>
          <View style={[styles.dot, { backgroundColor: colors.textSubtle }]} />
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {causeText}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.sm, marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  trend: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  stats: { flexDirection: 'row', gap: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  stat: { flex: 1, gap: 2 },
  cause: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 6 },
});
