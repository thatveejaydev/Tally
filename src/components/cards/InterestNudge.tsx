import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { FADE_IN } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { accruedInterest, interestReminderDue, interestScheduleOf, lastInterestDate } from '../../lib/interest';
import { sortAccounts, useAccountsStore } from '../../store/accountsStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useToday } from '../../hooks/useSubscriptions';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { AccountCard } from './AccountCard';

/**
 * Accounts due for an interest check: the reminder (Settings → Interest reminders) has gone off
 * since the balance was last matched. Same schedule as the phone notification.
 */
export function useInterestNudgeItems() {
  const accounts = useAccountsStore((s) => s.accounts);
  const transactions = useTransactionsStore((s) => s.transactions);
  const balances = useBalances();
  const freq = useSettingsStore((s) => s.interestReminder);
  const monthDay = useSettingsStore((s) => s.interestReminderMonthDay);
  const reminderHour = useSettingsStore((s) => s.reminderHour);
  // Re-evaluated when the day changes; a reminder passing later today shows on the next open.
  const today = useToday();
  return useMemo(() => {
    const now = new Date();
    const sch = interestScheduleOf({ interestReminder: freq, interestReminderMonthDay: monthDay, reminderHour });
    return sortAccounts(accounts)
      .filter((a) => !a.archived && a.interest && interestReminderDue(a.interest, sch, now))
      .map((a) => ({
        account: a,
        // Interest expected since the last match (shown only; recorded by Match bank).
        estimate: accruedInterest(a.interest!, balances[a.id] ?? 0, lastInterestDate(transactions, a.id), now),
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts, transactions, balances, freq, monthDay, reminderHour, today]);
}

/** Reminders sheet: accounts to match against the bank app so their interest gets recorded. */
export function InterestNudge() {
  const { colors } = useTheme();
  const money = useMoney();
  const label = useAccountLabeler();
  const items = useInterestNudgeItems();
  if (items.length === 0) return null;

  return (
    <Animated.View entering={FADE_IN} style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Icon name="trending-up" size={16} color={colors.income} />
        <AppText variant="bodyStrong" style={styles.flex} accessibilityRole="header">
          Update your interest
        </AppText>
      </View>
      <AppText variant="caption" tone="muted" style={styles.sub}>
        Match the balance from your bank app to record the interest you earned.
      </AppText>
      {items.map(({ account, estimate }) => (
        <Pressable
          key={account.id}
          onPress={() => router.push({ pathname: '/card/balance', params: { id: account.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${label(account)}${estimate > 0 ? `, about ${money(estimate)} interest expected` : ''}, match balance`}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
        >
          <AccountCard account={account} size="mini" width={44} showBalance={false} />
          <AppText variant="body" numberOfLines={1} style={styles.flex}>
            {label(account)}
          </AppText>
          {estimate > 0 ? (
            <AppText variant="bodyStrong" tone="income" tabular>
              ≈ +{money(estimate)}
            </AppText>
          ) : null}
          <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
        </Pressable>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  sub: { paddingHorizontal: spacing.lg, marginTop: 2, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 52 },
});
