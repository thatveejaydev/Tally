import { useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { differenceInCalendarDays } from 'date-fns';
import Animated from 'react-native-reanimated';
import { FADE_IN, FADE_OUT } from '../constants/motion';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { backUpNow } from '../lib/backupActions';
import { BACKUP_SNOOZE_DAYS, backupDueFrom } from '../lib/backupReminder';
import { useBackupStore } from '../store/backupStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';

/** Whether the backup reminder should show, and how many days since the last export (null = never). */
export function useBackupReminder(): { due: boolean; daysSince: number | null } {
  const transactions = useTransactionsStore((s) => s.transactions);
  const lastExportAt = useBackupStore((s) => s.lastExportAt);
  const snoozedUntil = useBackupStore((s) => s.reminderSnoozedUntil);
  // Subscribe to route params so tapping the backup notification (/?reminders=1) re-evaluates `now`.
  useLocalSearchParams<{ reminders?: string }>();
  const [, bump] = useState(0);

  // Refresh when returning to the foreground so multi-day background sessions pick up overdue backups.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') bump((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  const dueFrom = useMemo(
    () => backupDueFrom(lastExportAt, snoozedUntil, transactions.map((t) => t.createdAt)),
    [lastExportAt, snoozedUntil, transactions],
  );
  // Evaluated live on each render (foregrounding, tx count changes, bell tap, or ?reminders=1).
  const now = new Date();
  const daysSince = lastExportAt ? differenceInCalendarDays(now, new Date(lastExportAt)) : null;
  const due = dueFrom !== null && now >= dueFrom;
  return { due, daysSince };
}

/** Overview banner nudging the user to export a backup off the device. */
export function BackupReminder() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const { due, daysSince } = useBackupReminder();
  if (!due) return null;

  const backUp = async () => {
    try {
      await backUpNow(() => setBusy(true));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Animated.View entering={FADE_IN} exiting={FADE_OUT} style={[styles.box, { backgroundColor: colors.warningSoft }]}>
      <View style={styles.row}>
        <Icon name="shield-checkmark-outline" size={20} color={colors.warning} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">Back up your data</AppText>
          <AppText variant="caption" tone="muted">
            {daysSince === null
              ? 'Your data lives only on this phone. Save a backup to Drive or email so you never lose it.'
              : `Your last backup was ${daysSince} days ago. Save a fresh copy off this phone.`}
          </AppText>
        </View>
      </View>
      <View style={styles.actions}>
        <Button label="Later" variant="ghost" size="sm" onPress={() => useBackupStore.getState().snoozeReminder(BACKUP_SNOOZE_DAYS)} />
        <Button label="Back up now" icon="download-outline" size="sm" loading={busy} onPress={() => void backUp()} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { padding: spacing.lg, borderRadius: radius.lg, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  flex: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm },
});
