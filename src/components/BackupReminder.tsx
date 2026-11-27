import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { differenceInCalendarDays } from 'date-fns';
import Animated from 'react-native-reanimated';
import { FADE_IN, FADE_OUT } from '../constants/motion';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { askExportDestination, exportJSONBackup } from '../lib/export';
import { haptic } from '../lib/haptics';
import { useBackupStore } from '../store/backupStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';

/** Remind once there is data worth protecting and no recent off-device backup. */
const MIN_TRANSACTIONS = 5;
const STALE_DAYS = 14;
const SNOOZE_DAYS = 7;

/** Whether the backup reminder should show, and how many days since the last export (null = never). */
export function useBackupReminder(): { due: boolean; daysSince: number | null } {
  const txCount = useTransactionsStore((s) => s.transactions.length);
  const lastExportAt = useBackupStore((s) => s.lastExportAt);
  const snoozedUntil = useBackupStore((s) => s.reminderSnoozedUntil);
  // Captured once per mount; the banner doesn't need to react to the clock ticking.
  const [now] = useState(() => new Date());

  const daysSince = lastExportAt ? differenceInCalendarDays(now, new Date(lastExportAt)) : null;
  const snoozed = snoozedUntil !== null && new Date(snoozedUntil) > now;
  const due = txCount >= MIN_TRANSACTIONS && (daysSince === null || daysSince >= STALE_DAYS) && !snoozed;
  return { due, daysSince };
}

/** Overview banner nudging the user to export a backup off the device. */
export function BackupReminder() {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const { due, daysSince } = useBackupReminder();
  if (!due) return null;

  const backUp = async () => {
    const destination = await askExportDestination('Back up your data');
    if (!destination) return;
    setBusy(true);
    try {
      if ((await exportJSONBackup(destination)) === 'cancelled') return;
      haptic.success();
      useUIStore.getState().showToast({ message: destination === 'save' ? 'Backup saved' : 'Backup exported', tone: 'success' });
    } catch (e) {
      Alert.alert('Backup failed', e instanceof Error ? e.message : 'Something went wrong.');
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
        <Button label="Later" variant="ghost" size="sm" onPress={() => useBackupStore.getState().snoozeReminder(SNOOZE_DAYS)} />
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
