import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { useBackupReminder } from '../../components/BackupReminder';
import { SettingsDivider, SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { AppText } from '../../components/ui/AppText';
import { Icon } from '../../components/ui/Icon';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { spacing } from '../../constants/theme';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { backupEntryLabel, listAutoBackups, readAutoBackup, type AutoBackupEntry } from '../../lib/autoBackup';
import { backUpNow } from '../../lib/backupActions';
import { applyBackup, askExportDestination, exportTransactionsCSV, pickBackup, resetAllData, type BackupSummary } from '../../lib/export';
import { haptic } from '../../lib/haptics';
import { useBackupStore } from '../../store/backupStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Restore sheet value for "Choose a backup file…"; auto-backups use their list index. */
const FROM_FILE = -1;

export default function DataSettingsScreen() {
  const { colors } = useTheme();
  const { active } = useSortedAccounts();
  const txCount = useTransactionsStore((st) => st.transactions.length);
  const lastExportAt = useBackupStore((st) => st.lastExportAt);
  const { due: backupDue } = useBackupReminder();
  const [busy, setBusy] = useState<'backup' | 'csv' | 'restore' | 'reset' | null>(null);
  const [snapshots, setSnapshots] = useState<AutoBackupEntry[]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const toast = useUIStore.getState().showToast;

  const runReplacement = async (action: 'restore' | 'reset', replace: () => Promise<void>) => {
    setBusy(action);
    try {
      await replace();
      haptic.success();
      toast({ message: action === 'restore' ? 'Backup restored' : 'All data was reset', tone: 'success' });
    } catch {
      Alert.alert('Could not save changes', 'Tally could not save the recovery copy or the replacement data. Your open data was kept. Free up some space and try again.');
    } finally {
      setBusy(null);
    }
  };

  const runBackup = async () => {
    try {
      await backUpNow(() => setBusy('backup'));
    } finally {
      setBusy(null);
    }
  };

  const runCSV = async () => {
    const destination = await askExportDestination('Export transactions');
    if (!destination) return;
    setBusy('csv');
    try {
      if ((await exportTransactionsCSV(destination)) === 'done' && destination === 'save') {
        haptic.success();
        toast({ message: 'CSV saved', tone: 'success' });
      }
    } catch (e) {
      Alert.alert('Export failed', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const confirmOverwrite = ({ backup, counts }: BackupSummary) => {
    Alert.alert(
      'Replace all data?',
      `This backup from ${new Date(backup.exportedAt).toLocaleString()} has ${counts.accounts} cards, ${counts.transactions} transactions, ${counts.subscriptions} subscriptions, ${counts.loans} loans and ${counts.categories} categories.\n\nRestoring will OVERWRITE everything currently on this device.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Restore & overwrite',
          style: 'destructive',
          onPress: () => void runReplacement('restore', () => applyBackup(backup)),
        },
      ],
    );
  };

  const openRestore = () => {
    setSnapshots(listAutoBackups());
    setRestoreOpen(true);
  };

  const restore = async (choice: number) => {
    setRestoreOpen(false);
    setBusy('restore');
    try {
      let result: BackupSummary | { error: string } | null;
      if (choice === FROM_FILE) {
        result = await pickBackup();
      } else {
        const entry = snapshots[choice];
        result = entry ? await readAutoBackup(entry) : null;
      }
      if (!result) return;
      if ('error' in result) {
        haptic.error();
        Alert.alert('Restore failed', result.error);
        return;
      }
      confirmOverwrite(result);
    } catch (e) {
      Alert.alert('Restore failed', e instanceof Error ? e.message : 'Could not read the backup.');
    } finally {
      setBusy(null);
    }
  };

  const confirmReset = () => {
    haptic.warning();
    Alert.alert('Reset all data?', 'This deletes all cards, transactions, subscriptions, loans, custom categories and settings on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        style: 'destructive',
        onPress: () =>
          Alert.alert('This cannot be undone', 'Consider tapping "Back up now" first. Erase everything now?', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Erase everything',
              style: 'destructive',
              onPress: () => void runReplacement('reset', resetAllData),
            },
          ]),
      },
    ]);
  };

  const restoreOptions = [
    ...snapshots.map((e, i) => ({
      value: i,
      label: isToday(e.date) ? 'Today' : isYesterday(e.date) ? 'Yesterday' : format(e.date, 'EEEE, MMM d'),
      description: `${backupEntryLabel(e)} · ${format(e.date, 'h:mm a')}`,
      left: <Icon name="time-outline" size={22} color={colors.textMuted} />,
    })),
    {
      value: FROM_FILE,
      label: 'Choose a backup file…',
      description: 'A file you saved with Back up now',
      left: <Icon name="folder-open-outline" size={22} color={colors.textMuted} />,
    },
  ];

  return (
    <SettingsPage
      title="Backups & data"
      overlay={
        <OptionSheet<number>
          visible={restoreOpen}
          title="Restore"
          message={
            snapshots.length > 0
              ? 'Pick an on-device backup or a backup file. Restoring replaces your current data.'
              : 'No auto-backups on this phone yet. Pick a backup file instead. Restoring replaces your current data.'
          }
          options={restoreOptions}
          onSelect={(choice) => void restore(choice)}
          onClose={() => setRestoreOpen(false)}
        />
      }
    >
      <View style={styles.summary}>
        <AppText variant="subheading">
          {plural(active.length, 'active card')} · {plural(txCount, 'transaction')}
        </AppText>
        <AppText variant="body" tone="muted">
          Stored on this phone
        </AppText>
      </View>

      <SettingsSection title="Backups" footer="Tally keeps up to 7 daily copies and 5 copies from before restores, resets or card deletions. Uninstalling Tally removes them, so tap Back up now to keep a copy off this phone.">
        <SettingsRow
          icon="shield-checkmark-outline"
          label={busy === 'backup' ? 'Preparing backup…' : 'Back up now'}
          hint={lastExportAt ? `Last backup ${formatDistanceToNow(new Date(lastExportAt), { addSuffix: true })}` : 'Never backed up off this phone'}
          hintColor={backupDue ? colors.warning : undefined}
          onPress={() => void runBackup()}
          disabled={busy !== null}
        />
        <SettingsRow
          icon="time-outline"
          label={busy === 'restore' ? 'Reading backup…' : 'Restore'}
          hint="From an auto-backup or a file"
          onPress={openRestore}
          disabled={busy !== null}
        />
      </SettingsSection>

      <SettingsSection title="Transactions">
        <SettingsRow
          icon="document-text-outline"
          label={busy === 'csv' ? 'Preparing CSV…' : 'Export transactions'}
          hint="CSV spreadsheet"
          onPress={() => void runCSV()}
          disabled={busy !== null}
        />
      </SettingsSection>

      <SettingsDivider />
      <SettingsRow icon="trash-outline" label="Reset all data" destructive onPress={confirmReset} disabled={busy !== null} />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: 2 },
});
