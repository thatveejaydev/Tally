import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { radius, spacing } from '../../constants/theme';
import { useOwedTotals } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { useLoansStore } from '../../store/loansStore';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';

/**
 * Overview: money people still owe you. Shown apart from the total balance, which only counts
 * what's in your cards. With no loans yet it's a one-line way in.
 */
export function OwedToYouCard() {
  const { colors } = useTheme();
  const money = useMoney();
  const hasLoans = useLoansStore((s) => s.loans.length > 0);
  const totals = useOwedTotals();

  const detail = !hasLoans
    ? 'Track money you lend'
    : totals.openCount === 0
      ? 'Everyone has paid you back'
      : `${totals.openCount} open${totals.overdueCount > 0 ? ` · ${totals.overdueCount} overdue` : ''} · not in your total balance`;

  return (
    <PressableScale
      onPress={() => router.push('/loans')}
      hapticFeedback="selection"
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={hasLoans ? `Owed to you, ${money(totals.outstanding, { mask: true })}, ${detail}` : 'Loans, track money you lend'}
      accessibilityHint="Opens your loans"
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={[styles.icon, { backgroundColor: colors.transferSoft }]}>
        <Icon name="people" size={18} color={colors.transfer} />
      </View>
      <View style={styles.body}>
        <AppText variant="caption" tone="muted">
          Owed to you
        </AppText>
        {hasLoans ? (
          <AppText variant="bodyStrong" tabular numberOfLines={1}>
            {money(totals.outstanding, { mask: true })}
          </AppText>
        ) : null}
        <AppText variant="caption" color={totals.overdueCount > 0 ? colors.danger : colors.textSubtle} numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 1 },
});
