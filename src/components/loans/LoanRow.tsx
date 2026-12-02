import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { loanStatusText, type LoanSummary } from '../../lib/loans';
import { SubscriptionAvatar } from '../subscriptions/SubscriptionAvatar';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';

export function openLoan(id: string): void {
  router.push({ pathname: '/loan/[id]', params: { id } });
}

/** One loan: who, when it's due, and what's still owed (or what was lent, once closed). */
export const LoanRow = memo(function LoanRow({ summary }: { summary: LoanSummary }) {
  const { colors } = useTheme();
  const money = useMoney();
  const { loan, status } = summary;
  const closed = status === 'paid' || status === 'writtenOff';
  const statusText = loanStatusText(summary);
  const statusColor = status === 'overdue' ? colors.danger : status === 'dueSoon' ? colors.warning : colors.textSubtle;
  const amount = closed ? summary.lent : summary.remaining;
  const partly = !closed && summary.repaid > 0;
  return (
    <PressableScale
      onPress={() => openLoan(loan.id)}
      hapticFeedback="selection"
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${loan.person}, ${closed ? `${money(amount)} lent` : `${money(amount)} owed`}, ${statusText}`}
      style={styles.row}
    >
      <SubscriptionAvatar name={loan.person} size={40} muted={closed} />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {loan.person}
        </AppText>
        <AppText variant="caption" color={statusColor} numberOfLines={1}>
          {statusText}
          {partly ? ` · ${money(summary.repaid)} repaid` : ''}
          {!closed && !partly && loan.note ? ` · ${loan.note}` : ''}
        </AppText>
      </View>
      <AppText variant="bodyStrong" tabular tone={closed ? 'subtle' : 'default'} numberOfLines={1}>
        {money(amount)}
      </AppText>
      <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
    </PressableScale>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
  body: { flex: 1, gap: 2 },
});
