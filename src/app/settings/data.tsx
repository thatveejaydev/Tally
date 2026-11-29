import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { SettingsDivider, SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { AppText } from '../../components/ui/AppText';
import { Icon } from '../../components/ui/Icon';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { spacing } from '../../constants/theme';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { listAutoBackups, readAutoBackup, type AutoBackupEntry } from '../../lib/autoBackup';
import {
  applyBackup,
  askExportDestination,
  exportJSONBackup,
  exportTransactionsCSV,
  pickBackup,
  resetAllData,
  type BackupSummary,
} from '../../lib/export';
import { haptic } from '../../lib/haptics';
import { useBackupStore } from '../../store/backupStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function DataSettingsScreen() {
  const { colors } = useTheme();
  const { active } = useSortedAccounts();
  const txCount = useTransactionsStore((st) => st.transactions.length);
  const lastExportAt = useBackupStore((st) => st.lastExportAt);
  const [busy, setBusy] = useState<'json' | 'csv' | 'import' | 'restore' | null>(null);
  const [snapshots, setSnapshots] = useState<AutoBackupEntry[]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const toast = useUIStore.getState().showToast;

  const runExport = async (kind: 'json' | 'csv') => {
    const destination = await askExportDestination(kind === 'json' ? 'Export backup' : 'Export transactions');
    if (!destination) return;
    setBusy(kind);
    try {
      const result = kind === 'json' ? await exportJSONBackup(destination) : await exportTransactionsCSV(destination);
      if (result === 'done' && destination === 'save') {
        haptic.success();
        toast({ message: kind === 'json' ? 'Backup saved' : 'CSV saved', tone: 'success' });
      }
    } catch (e) {
      Alert.alert('Export failed', e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(null);
    }
  };

  const confirmOverwrite = ({ backup, counts }: BackupSummary, actionLabel: string, doneMessage: string) => {
    Alert.alert(
      'Replace all data?',
      `This backup from ${new Date(backup.exportedAt).toLocaleString()} has ${counts.accounts} cards, ${counts.transactions} transactions, ${counts.subscriptions} subscriptions and ${counts.categories} categories.\n\nRestoring will OVERWRITE everything currently on this device.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionLabel,
          style: 'destructive',
          onPress: () => {
            applyBackup(backup);
            haptic.success();
            toast({ message: doneMessage, tone: 'success' });
          },
        },
      ],
    );
  };

  const runImport = async () => {
    setBusy('import');
    try {
      const result = await pickBackup();
      if (!result) return;
      if ('error' in result) {
        haptic.error();
        Alert.alert('Import failed', result.error);
        return;
      }
      confirmOverwrite(result, 'Import & overwrite', 'Backup imported');
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(null);
    }
  };

  const openRestore = () => {
    const list = listAutoBackups();
    if (list.length === 0) {
      Alert.alert('No auto-backups yet', 'Tally saves a snapshot of your data on this phone once a day while you use it. Check back after adding some data.');
      return;
    }
    setSnapshots(list);
    setRestoreOpen(true);
  };

  const restoreSnapshot = async (index: number) => {
    const entry = snapshots[index];
    setRestoreOpen(false);
    if (!entry) return;
    setBusy('restore');
    try {
      const result = await readAutoBackup(entry);
      if ('error' in result) {
        haptic.error();
        Alert.alert('Restore failed', result.error);
        return;
      }
      confirmOverwrite(result, 'Restore & overwrite', 'Auto-backup restored');
    } finally {
      setBusy(null);
    }
  };

  const confirmReset = () => {
    haptic.warning();
    Alert.alert('Reset all data?', 'This deletes all cards, transactions, subscriptions, custom categories and settings on this device.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Continue',
        style: 'destructive',
        onPress: () =>
          Alert.alert('This cannot be undone', 'Consider exporting a JSON backup first. Erase everything now?', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Erase everything',
              style: 'destructive',
              onPress: () => {
                resetAllData();
                haptic.success();
                toast({ message: 'All data was reset' });
              },
            },
          ]),
      },
    ]);
  };

  return (
    <SettingsPage
      title="Backups & data"
      overlay={
        <OptionSheet<number>
          visible={restoreOpen}
          title="Restore from auto-backup"
          message="Daily snapshots saved on this phone. Restoring replaces your current data."
          options={snapshots.map((e, i) => ({
            value: i,
            label: isToday(e.date) ? 'Today' : isYesterday(e.date) ? 'Yesterday' : format(e.date, 'EEEE, MMM d'),
            description: e.file.modificationTime ? `Saved at ${format(new Date(e.file.modificationTime), 'h:mm a')}` : undefined,
            left: <Icon name="time-outline" size={22} color={colors.textMuted} />,
          }))}
          onSelect={(i) => void restoreSnapshot(i)}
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

      <SettingsSection title="Backups" footer="Daily auto-backups stay on this phone for up to 7 days. Uninstalling Tally removes them.">
        <SettingsRow
          icon="download-outline"
          label={busy === 'json' ? 'Preparing backup…' : 'Export backup'}
          hint={`JSON · ${lastExportAt ? `Last exported ${formatDistanceToNow(new Date(lastExportAt), { addSuffix: true })}` : 'Never exported'}`}
          onPress={() => void runExport('json')}
          disabled={busy !== null}
        />
        <SettingsRow
          icon="cloud-upload-outline"
          label={busy === 'import' ? 'Reading file…' : 'Import backup'}
          hint="Choose a JSON file"
          onPress={() => void runImport()}
          disabled={busy !== null}
        />
        <SettingsRow
          icon="time-outline"
          label={busy === 'restore' ? 'Reading auto-backup…' : 'Restore from auto-backup'}
          onPress={openRestore}
          disabled={busy !== null}
        />
      </SettingsSection>

      <SettingsSection title="Transactions">
        <SettingsRow
          icon="document-text-outline"
          label={busy === 'csv' ? 'Preparing CSV…' : 'Export transactions'}
          hint="CSV spreadsheet"
          onPress={() => void runExport('csv')}
          disabled={busy !== null}
        />
      </SettingsSection>

      <SettingsDivider />
      <SettingsRow icon="trash-outline" label="Reset all data" destructive onPress={confirmReset} />
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  summary: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: 2 },
});
