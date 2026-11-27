import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { FADE_IN } from '../constants/motion';
import { spacing } from '../constants/theme';
import { useDueCharges, useUpcomingCharges } from '../hooks/useSubscriptions';
import { useTheme } from '../hooks/useTheme';
import { BackupReminder, useBackupReminder } from './BackupReminder';
import { InterestNudge, useInterestNudgeItems } from './cards/InterestNudge';
import { UpcomingSubscriptions, UPCOMING_WINDOW_DAYS } from './subscriptions/UpcomingSubscriptions';
import { AppText } from './ui/AppText';
import { Icon } from './ui/Icon';
import { PressableScale } from './ui/PressableScale';

type Key = 'confirm' | 'interest' | 'backup' | 'renewals';

/**
 * Overview reminders, one at a time. Most urgent first: subscription charges to confirm,
 * interest to update, backup, then renewals coming up this week. "1 of 3 · Next" cycles through them.
 */
export function HomeReminders() {
  const { colors } = useTheme();
  const due = useDueCharges();
  const upcoming = useUpcomingCharges(UPCOMING_WINDOW_DAYS);
  const interest = useInterestNudgeItems();
  const backup = useBackupReminder();
  const [current, setCurrent] = useState<Key | null>(null);

  const keys: Key[] = [];
  if (due.length > 0) keys.push('confirm');
  if (interest.length > 0) keys.push('interest');
  if (backup.due) keys.push('backup');
  if (due.length === 0 && upcoming.length > 0) keys.push('renewals');
  if (keys.length === 0) return null;

  // Stay on the same reminder while others come and go; fall back to the most urgent.
  const index = Math.max(0, current ? keys.indexOf(current) : 0);
  const shown = keys[index]!;
  const next = () => setCurrent(keys[(index + 1) % keys.length]!);

  const card: Record<Key, ReactNode> = {
    confirm: <UpcomingSubscriptions />,
    renewals: <UpcomingSubscriptions />,
    interest: <InterestNudge />,
    backup: <BackupReminder />,
  };

  return (
    <View style={styles.wrap}>
      <Animated.View key={shown} entering={FADE_IN}>
        {card[shown]}
      </Animated.View>
      {keys.length > 1 ? (
        <View style={styles.pager}>
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no">
            {keys.map((k) => (
              <View key={k} style={[styles.dot, { backgroundColor: k === shown ? colors.text : colors.border }]} />
            ))}
          </View>
          <AppText variant="caption" tone="subtle" style={styles.flex}>
            {index + 1} of {keys.length}
          </AppText>
          <PressableScale
            onPress={next}
            hapticFeedback="selection"
            accessibilityRole="button"
            accessibilityLabel={`Next reminder, ${index + 1} of ${keys.length}`}
            style={styles.next}
          >
            <AppText variant="caption" weight="700" tone="accent">
              Next
            </AppText>
            <Icon name="chevron-forward" size={14} color={colors.accent} />
          </PressableScale>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { marginHorizontal: spacing.xl, marginTop: spacing.lg },
  pager: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, minHeight: 36 },
  dots: { flexDirection: 'row', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  next: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingLeft: spacing.md },
});
