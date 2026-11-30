import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { format } from 'date-fns';
import { enterUp } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useFx, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { currencySymbol } from '../../lib/money';
import { isForeign, monthForecast, monthShortfalls, resolveRate, subscriptionCurrency, totalMonthlyCost } from '../../lib/subscriptions';
import { useAccountsStore } from '../../store/accountsStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { RateSheet } from './RateSheet';

/**
 * Subscriptions summary: what's still due this month (estimated for other currencies), the
 * yearly cost, and a warning only when a card's balance won't cover its charges.
 */
export function MonthForecastCard() {
  const { colors } = useTheme();
  const money = useMoney();
  const today = useToday();
  const fx = useFx();
  const home = useSettingsStore((s) => s.currency);
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const transactions = useTransactionsStore((s) => s.transactions);
  const accounts = useAccountsStore((s) => s.accounts);
  const balances = useBalances();
  const label = useAccountLabeler();
  const [editing, setEditing] = useState<string | null>(null);

  const f = useMemo(() => monthForecast(subs, transactions, home, fx, today), [subs, transactions, home, fx, today]);
  const yearly = useMemo(() => totalMonthlyCost(subs, home, fx), [subs, home, fx]);
  // Only cards you can still top up are checked: credit cards are skipped (a charge adds to what's
  // owed), and so are deleted or archived cards (there's nothing to open or fund).
  const shortfalls = useMemo(() => {
    const usable = new Set(accounts.filter((a) => !a.archived && a.kind !== 'credit').map((a) => a.id));
    const onUsable = subs.filter((s) => usable.has(s.accountId));
    return monthShortfalls(onUsable, balances, home, fx, today);
  }, [subs, balances, home, fx, today, accounts]);

  /** Foreign currencies used by active subscriptions with no rate (rates are edited in Settings). */
  const missing = useMemo(() => {
    const seen = new Set<string>();
    for (const s of subs) {
      if (s.status !== 'active' || !isForeign(s, home)) continue;
      const cur = subscriptionCurrency(s, home);
      if (resolveRate({ currency: cur, accountId: '', homeRate: s.homeRate, homeRateCurrency: s.homeRateCurrency }, home, fx) === null) seen.add(cur);
    }
    return [...seen];
  }, [subs, home, fx]);

  const unconverted = f.due.unconverted.map((u) => money(u.amount, { currency: u.currency })).join(' + ');
  const dueValue =
    f.due.total === 0 && unconverted
      ? unconverted
      : `${f.due.estimated ? '≈ ' : ''}${money(f.due.total)}${f.due.total > 0 && unconverted ? ` + ${unconverted}` : ''}`;
  const detail = [
    f.due.count > 0 ? `${f.due.count} charge${f.due.count === 1 ? '' : 's'}` : 'Nothing left to pay',
    f.paid.total > 0 ? `${money(f.paid.total)} already paid` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Yearly plans are spread over 12 months and foreign prices are converted, so it's always "≈".
  const yearlyUnconverted = yearly.unconverted.map((u) => money(u.amount * 12, { currency: u.currency })).join(' + ');
  const yearlyParts = [yearly.total > 0 ? money(yearly.total * 12) : null, yearlyUnconverted || null].filter(Boolean);
  const yearlyValue = `≈ ${yearlyParts.join(' + ')}`;
  const month = format(today, 'MMMM');

  return (
    <Animated.View entering={enterUp()} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View accessible accessibilityLabel={`Still due in ${month}, ${dueValue.replace('≈ ', 'about ')}. ${detail}`}>
        <AppText variant="caption" tone="muted">
          Still due in {month}
        </AppText>
        <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
          {dueValue}
        </AppText>
        <AppText variant="caption" tone="muted" tabular>
          {detail}
        </AppText>
      </View>

      {shortfalls.map((s) => {
        const account = accounts.find((a) => a.id === s.accountId);
        const what = s.names.length === 1 ? s.names[0] : `${s.names.length} charges`;
        return (
          <PressableScale
            key={s.accountId}
            onPress={() => router.push({ pathname: '/card/[id]', params: { id: s.accountId } })}
            scaleTo={0.98}
            hapticFeedback="selection"
            accessibilityRole="button"
            accessibilityHint="Opens the card"
            style={[styles.warn, { backgroundColor: colors.warningSoft }]}
          >
            <Icon name="warning" size={16} color={colors.warning} />
            <AppText variant="caption" tone="warning" weight="600" style={styles.flex}>
              {`${label(account, 'A card')} is ${money(s.short)} short for ${what}`}
            </AppText>
            <Icon name="chevron-forward" size={14} color={colors.warning} />
          </PressableScale>
        );
      })}

      {missing.length > 0 ? (
        <View style={[styles.prompt, { backgroundColor: colors.surfaceAlt }]}>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Set a {missing.join('/')} rate to see this in {currencySymbol(home)}
          </AppText>
          <Button label="Set rate" size="sm" onPress={() => setEditing(missing[0]!)} />
        </View>
      ) : null}

      {yearlyParts.length > 0 ? (
        <View style={[styles.year, { borderTopColor: colors.separator }]} accessible accessibilityLabel={`Per year, about ${yearlyParts.join(' plus ')}`}>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            Per year
          </AppText>
          <AppText variant="bodyStrong" tabular numberOfLines={1}>
            {yearlyValue}
          </AppText>
        </View>
      ) : null}

      <RateSheet currency={editing} onClose={() => setEditing(null)} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, gap: spacing.md },
  warn: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md },
  prompt: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, paddingLeft: spacing.md, borderRadius: radius.md },
  year: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md },
});
