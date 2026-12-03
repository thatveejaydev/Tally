import { useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import { format } from 'date-fns';
import { SafeAreaView } from 'react-native-safe-area-context';
import { spacing } from '../constants/theme';
import { recoveryResetKind, resetFailedStores, restoreDuringHydration, retryHydration } from '../hooks/useHydration';
import { useTheme } from '../hooks/useTheme';
import { listAutoBackups, readAutoBackup } from '../lib/autoBackup';
import { restorePointOptions, useRestorePointCounts } from './settings/restorePoints';
import { pickBackup, type BackupSummary } from '../lib/export';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { OptionSheet } from './ui/OptionSheet';

export function StorageRecovery() {
  const { colors } = useTheme();
  const [snapshots, setSnapshots] = useState(() => listAutoBackups());
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<'retry' | 'file' | 'restore' | 'reset' | null>(null);
  const resetLedger = recoveryResetKind() === 'ledger';
  const countsOf = useRestorePointCounts(snapshots);

  const retry = async () => {
    setBusy('retry');
    try {
      if (!(await retryHydration())) Alert.alert('Still unable to open Tally', 'Choose a backup or reset the unreadable data.');
    } finally {
      setBusy(null);
    }
  };

  const recover = async (kind: 'restore' | 'reset', work: () => Promise<void>) => {
    setBusy(kind);
    try {
      await work();
    } catch {
      Alert.alert('Recovery failed', 'Tally could not preserve or replace the unreadable data. Check your device storage and try again.');
    } finally {
      setBusy(null);
    }
  };

  const confirmRestore = ({ backup, counts }: BackupSummary) => {
    Alert.alert('Restore this backup?', `This replaces current data with the backup from ${format(new Date(backup.exportedAt), 'MMM d, yyyy')}, which has ${counts.transactions} transactions. Tally keeps a copy of the unreadable data.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Restore backup', style: 'destructive', onPress: () => void recover('restore', () => restoreDuringHydration(backup)) },
    ]);
  };

  const read = async (source: 'file' | 'restore', load: () => Promise<BackupSummary | { error: string } | null>) => {
    setBusy(source);
    try {
      const result = await load();
      if (!result) return;
      if ('error' in result) Alert.alert('Could not read backup', result.error);
      else confirmRestore(result);
    } catch {
      Alert.alert('Could not read backup', 'Try again or choose another backup.');
    } finally {
      setBusy(null);
    }
  };

  const confirmReset = () => {
    const title = resetLedger ? 'Start over with unreadable data?' : 'Reset unreadable preferences or cache?';
    const description = resetLedger
      ? 'This replaces unreadable data and can permanently remove cards, transactions, categories or subscriptions from Tally. Readable history stays. If card details are unreadable, cards referenced by history are recreated in Archived with a zero opening balance. Restore a backup first if you have one.'
      : 'Tally keeps your cards, transactions, categories and subscriptions. Only unreadable preferences, rates or backup reminder data will be reset.';
    Alert.alert(title, description, [
      { text: 'Cancel', style: 'cancel' },
      { text: resetLedger ? 'Start over' : 'Reset and continue', style: 'destructive', onPress: () => void recover('reset', resetFailedStores) },
    ]);
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <AppText variant="heading" accessibilityRole="header">Tally couldn’t open its saved data</AppText>
        <AppText variant="body" tone="muted">Try loading again or restore a backup.</AppText>
        <Button label="Retry" onPress={() => void retry()} loading={busy === 'retry'} disabled={busy !== null} />
        {snapshots.length ? (
          <Button
            label="Choose a backup"
            variant="secondary"
            onPress={() => {
              setSnapshots(listAutoBackups());
              setPickerOpen(true);
            }}
            loading={busy === 'restore'}
            disabled={busy !== null}
          />
        ) : (
          <AppText variant="caption" tone="muted">No on-device backups are available.</AppText>
        )}
        <Button
          label="Restore from a backup file…"
          variant="secondary"
          onPress={() => void read('file', pickBackup)}
          loading={busy === 'file'}
          disabled={busy !== null}
        />
        <Button
          label={resetLedger ? 'Start over' : 'Reset unreadable preferences or cache'}
          variant="ghost"
          onPress={confirmReset}
          loading={busy === 'reset'}
          disabled={busy !== null}
        />
      </ScrollView>
      <OptionSheet<number>
        visible={pickerOpen}
        title="Restore a backup"
        options={restorePointOptions(snapshots, countsOf, colors.textMuted)}
        onClose={() => setPickerOpen(false)}
        onSelect={(index) => {
          setPickerOpen(false);
          const entry = snapshots[index];
          if (entry) void read('restore', () => readAutoBackup(entry));
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md },
});
