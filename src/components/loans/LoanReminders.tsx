import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { FADE_IN } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useLoansNeedingAttention } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { loanStatusText } from '../../lib/loans';
import { SubscriptionAvatar } from '../subscriptions/SubscriptionAvatar';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { openLoan } from './LoanRow';

const MAX_ROWS = 3;

/** Reminders sheet: loans due today or overdue. */
export function LoanReminders() {
  const { colors } = useTheme();
  const money = useMoney();
  const items = useLoansNeedingAttention();
  if (items.length === 0) return null;
  const hidden = items.length - MAX_ROWS;

  return (
    <Animated.View entering={FADE_IN} style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Icon name="people" size={16} color={colors.textMuted} />
        <AppText variant="bodyStrong" style={styles.flex} accessibilityRole="header">
          Loans to follow up
        </AppText>
        <PressableScale
          onPress={() => router.push('/loans')}
          hapticFeedback="selection"
          accessibilityRole="link"
          accessibilityLabel="See all loans"
          style={styles.seeAll}
        >
          <AppText variant="caption" weight="700" tone="accent">
            See all
          </AppText>
          <Icon name="chevron-forward" size={14} color={colors.accent} />
        </PressableScale>
      </View>
      {items.slice(0, MAX_ROWS).map((s) => {
        const overdue = s.status === 'overdue';
        const status = loanStatusText(s);
        return (
          <Pressable
            key={s.loan.id}
            onPress={() => openLoan(s.loan.id)}
            accessibilityRole="button"
            accessibilityLabel={`${s.loan.person}, ${money(s.remaining)} owed, ${status}`}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <SubscriptionAvatar name={s.loan.person} size={32} />
            <AppText variant="body" numberOfLines={1} style={styles.flex}>
              {s.loan.person}
            </AppText>
            <View style={[styles.tag, { backgroundColor: overdue ? colors.dangerSoft : colors.warningSoft }]}>
              <AppText variant="micro" color={overdue ? colors.danger : colors.warning}>
                {overdue ? 'OVERDUE' : 'DUE TODAY'}
              </AppText>
            </View>
            <AppText variant="bodyStrong" tabular numberOfLines={1}>
              {money(s.remaining)}
            </AppText>
          </Pressable>
        );
      })}
      {hidden > 0 ? (
        <AppText variant="caption" tone="subtle" style={styles.more}>
          +{hidden} more
        </AppText>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: spacing.sm, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 36 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingLeft: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 48 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm },
  more: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  flex: { flex: 1 },
});
