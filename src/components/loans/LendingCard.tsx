import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { format } from 'date-fns';
import { radius, spacing, withAlpha } from '../../constants/theme';
import { useLoanSummaries } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { lentBy, owedTotals, repaidBy, topBorrowers } from '../../lib/loans';
import { sumByMonth } from '../../lib/selectors';
import type { Transaction } from '../../types/models';
import { SubscriptionAvatar } from '../subscriptions/SubscriptionAvatar';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { openLoan } from './LoanRow';

interface Props {
  transactions: readonly Transaction[];
  /** Months shown (oldest first), as "yyyy-MM". */
  months: string[];
  windowEnd: Date;
  selectedIndex: number;
  onSelect: (index: number) => void;
}

const PLOT = 110;
const MIN_BAR = 3;

/**
 * Analytics: money lent out. Lending isn't spending, so it gets its own card: what's owed now,
 * lent vs. repaid per month, and who owes the most.
 */
export function LendingCard({ transactions, months, windowEnd, selectedIndex, onSelect }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const summaries = useLoanSummaries();
  const totals = useMemo(() => owedTotals(summaries), [summaries]);
  const top = useMemo(() => topBorrowers(summaries, 5), [summaries]);
  const lent = useMemo(() => sumByMonth(transactions, months.length, windowEnd, lentBy), [transactions, months.length, windowEnd]);
  const repaid = useMemo(() => sumByMonth(transactions, months.length, windowEnd, repaidBy), [transactions, months.length, windowEnd]);
  const max = Math.max(1, ...lent, ...repaid);
  const sel = selectedIndex >= 0 ? selectedIndex : months.length - 1;
  const selMonth = months[sel] ? format(new Date(`${months[sel]}-01T00:00:00`), 'MMMM') : '';
  const bar = (v: number) => (v > 0 ? Math.max(MIN_BAR, (v / max) * PLOT) : 0);
  const topOwed = Math.max(1, top[0]?.owed ?? 1);

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AppText variant="bodyStrong">Lending</AppText>
      <AppText variant="caption" tone="subtle" style={styles.sub}>
        Not counted as spending or income
      </AppText>

      <View style={styles.kpis}>
        <Kpi label="Owed to you" value={money(totals.outstanding)} />
        <Kpi label="Overdue" value={money(totals.overdue)} color={totals.overdue > 0 ? colors.danger : undefined} />
      </View>
      {totals.writtenOff > 0 ? (
        <AppText variant="caption" tone="subtle">
          {money(totals.writtenOff)} written off in total
        </AppText>
      ) : null}

      <View style={styles.legend}>
        <Legend color={colors.transfer} label={`Lent ${money(lent[sel] ?? 0)}`} />
        <Legend color={colors.income} label={`Repaid ${money(repaid[sel] ?? 0)}`} />
        <AppText variant="caption" tone="subtle">
          in {selMonth}
        </AppText>
      </View>
      <View style={styles.bars}>
        {months.map((m, i) => {
          const selected = i === sel;
          const label = format(new Date(`${m}-01T00:00:00`), 'MMM');
          return (
            <Pressable
              key={m}
              style={styles.col}
              onPress={() => {
                if (!selected) haptic.selection();
                onSelect(i);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${format(new Date(`${m}-01T00:00:00`), 'MMMM yyyy')}, lent ${money(lent[i] ?? 0)}, repaid ${money(repaid[i] ?? 0)}`}
            >
              <View style={[styles.plot, { height: PLOT }]}>
                <View style={[styles.bar, { height: bar(lent[i] ?? 0), backgroundColor: selected ? colors.transfer : withAlpha(colors.transfer, 0.32) }]} />
                <View style={[styles.bar, { height: bar(repaid[i] ?? 0), backgroundColor: selected ? colors.income : withAlpha(colors.income, 0.32) }]} />
              </View>
              <View style={[styles.baseline, { backgroundColor: colors.border }]} />
              <AppText variant="micro" tone={selected ? 'default' : 'subtle'} style={styles.label}>
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      {top.length > 0 ? (
        <View style={styles.top}>
          <AppText variant="caption" tone="muted" weight="600">
            Who owes the most
          </AppText>
          {top.map((t) => (
            <PressableScale
              key={t.person.toLowerCase()}
              // Their largest open loan.
              onPress={() => openLoan(t.loans.reduce((a, b) => (b.remaining > a.remaining ? b : a)).loan.id)}
              hapticFeedback="selection"
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${t.person}, owes ${money(t.owed)}, ${t.loans.length} ${t.loans.length === 1 ? 'loan' : 'loans'}`}
              style={styles.row}
            >
              <SubscriptionAvatar name={t.person} size={34} />
              <View style={styles.rowBody}>
                <View style={styles.line}>
                  <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                    {t.person}
                  </AppText>
                  <AppText variant="bodyStrong" tabular>
                    {money(t.owed)}
                  </AppText>
                </View>
                <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                  <View style={[styles.fill, { width: `${(t.owed / topOwed) * 100}%`, backgroundColor: colors.transfer }]} />
                </View>
              </View>
              <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
            </PressableScale>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Kpi({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.flex}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="subheading" tabular color={color} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText variant="caption" tabular>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.xs },
  sub: { marginBottom: spacing.sm },
  kpis: { flexDirection: 'row', gap: spacing.lg },
  legend: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', marginTop: spacing.sm },
  col: { flex: 1, alignItems: 'center', paddingHorizontal: 1 },
  plot: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2 },
  bar: { width: '28%', maxWidth: 14, borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  baseline: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth },
  label: { marginTop: spacing.xs },
  top: { marginTop: spacing.lg, gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowBody: { flex: 1, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
