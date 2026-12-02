import { useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
// Gesture-aware: scrolling inside a sheet doesn't drag the sheet closed.
import { ScrollView } from 'react-native-gesture-handler';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { spacing } from '../constants/theme';
import { useDueCount, useRemindedCharges } from '../hooks/useSubscriptions';
import { useTheme } from '../hooks/useTheme';
import { BackupReminder, useBackupReminder } from './BackupReminder';
import { InterestNudge, useInterestNudgeItems } from './cards/InterestNudge';
import { LoanReminders } from './loans/LoanReminders';
import { useLoansNeedingAttention } from '../hooks/useLoans';
import { UpcomingSubscriptions } from './subscriptions/UpcomingSubscriptions';
import { AppText } from './ui/AppText';
import { BottomSheet } from './ui/BottomSheet';
import { EmptyState } from './ui/EmptyState';
import { IconButton } from './ui/IconButton';

/**
 * Overview header bell. Lists the same things the phone notifications are about (see
 * reminders.ts): charges to confirm, renewals and trials whose reminder has gone off, interest
 * to update, loans due today or overdue, and a backup. The badge counts what needs action;
 * renewals and trials don't.
 */
export function RemindersButton() {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const dueCount = useDueCount();
  const upcoming = useRemindedCharges();
  const interest = useInterestNudgeItems();
  const backup = useBackupReminder();
  const loans = useLoansNeedingAttention();

  const count = dueCount + interest.length + loans.length + (backup.due ? 1 : 0);
  const anything = count > 0 || upcoming.length > 0;

  // Tapping the backup notification lands here with ?reminders=1, which opens the sheet.
  const { reminders } = useLocalSearchParams<{ reminders?: string }>();
  const visible = open || reminders === '1';
  const close = useCallback(() => {
    setOpen(false);
    router.setParams({ reminders: undefined });
  }, []);

  // Close the sheet when a reminder navigates away (or the user switches tabs).
  useFocusEffect(useCallback(() => close, [close]));

  return (
    <View>
      <IconButton
        icon={count > 0 ? 'notifications' : 'notifications-outline'}
        onPress={() => setOpen(true)}
        accessibilityLabel={count > 0 ? `Reminders, ${count} need attention` : 'Reminders'}
      />
      {count > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.badge, { backgroundColor: colors.danger, borderColor: colors.background }]}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <AppText variant="micro" color={colors.white} weight="700">
            {count > 9 ? '9+' : count}
          </AppText>
        </View>
      ) : null}

      <BottomSheet visible={visible} title="Reminders" onClose={close}>
        {anything ? (
          <ScrollView style={{ maxHeight: height * 0.65 }} contentContainerStyle={styles.list}>
            <LoanReminders />
            <UpcomingSubscriptions />
            <InterestNudge />
            <BackupReminder />
          </ScrollView>
        ) : (
          <EmptyState compact icon="checkmark-circle-outline" title="You're all caught up" message="Charges to confirm, loans that are due, interest updates and backup reminders will show up here." />
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { gap: spacing.md, paddingBottom: spacing.xs },
});
