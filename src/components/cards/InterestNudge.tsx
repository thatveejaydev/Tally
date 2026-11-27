import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { FADE_IN } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { pendingEstimates } from '../../lib/interest';
import { accountsNeedingInterestUpdate } from '../../lib/interestActions';
import { sortAccounts, useAccountsStore } from '../../store/accountsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { AccountCard } from './AccountCard';

/** Accounts whose month-end interest is still an estimate, with the estimated amount. */
export function useInterestNudgeItems() {
  const accounts = useAccountsStore((s) => s.accounts);
  const transactions = useTransactionsStore((s) => s.transactions);
  return useMemo(
    () =>
      accountsNeedingInterestUpdate(sortAccounts(accounts), transactions).map((a) => ({
        account: a,
        estimate: pendingEstimates(transactions, a.id).reduce((s, t) => s + t.amount, 0),
      })),
    [accounts, transactions],
  );
}

/** Overview card: accounts whose month-end interest is still an estimate. */
export function InterestNudge() {
  const { colors } = useTheme();
  const money = useMoney();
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
        Check the balance in your bank app so the estimate becomes the real amount.
      </AppText>
      {items.map(({ account, estimate }) => (
        <Pressable
          key={account.id}
          onPress={() => router.push({ pathname: '/card/balance', params: { id: account.id } })}
          accessibilityRole="button"
          accessibilityLabel={`${account.name}, estimated interest ${money(estimate, { reveal: true })}, update balance`}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
        >
          <AccountCard account={account} size="mini" width={44} showBalance={false} />
          <AppText variant="body" numberOfLines={1} style={styles.flex}>
            {account.name}
          </AppText>
          <AppText variant="bodyStrong" tone="income" tabular>
            ≈ +{money(estimate)}
          </AppText>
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
