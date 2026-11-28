import { useEffect, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { format, formatDistanceToNow, isToday, isYesterday } from 'date-fns';
import { authenticate, canUseDeviceAuth } from '../components/AppLockGate';
import { AccountCard } from '../components/cards/AccountCard';
import { AppText } from '../components/ui/AppText';
import { Icon } from '../components/ui/Icon';
import { ListGroup, ListRow } from '../components/ui/ListGroup';
import { OptionSheet } from '../components/ui/OptionSheet';
import { describeInterestReminder, InterestReminderSheet } from '../components/InterestReminderSheet';
import { ModalHeader } from '../components/ui/ModalHeader';
import { formatRate, RateSheet } from '../components/subscriptions/RateSheet';
import { useFxStore } from '../store/fxStore';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { spacing } from '../constants/theme';
import { getVersionInfo, useAppUpdates, type UpdateStatus } from '../hooks/useAppUpdates';
import { useAccountLabeler, useSortedAccounts } from '../hooks/useBalances';
import { useTheme } from '../hooks/useTheme';
import { listAutoBackups, readAutoBackup, type AutoBackupEntry } from '../lib/autoBackup';
import {
  applyBackup,
  askExportDestination,
  exportJSONBackup,
  exportTransactionsCSV,
  pickBackup,
  resetAllData,
  type BackupSummary,
} from '../lib/export';
import { useBackupStore } from '../store/backupStore';
import { haptic } from '../lib/haptics';
import { ensureReminderPermission, getReminderPermission, openNotificationSettings, type ReminderPermission } from '../lib/reminders';
import { CURRENCIES } from '../lib/money';
import { useSettingsStore } from '../store/settingsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { ThemeMode, WeekStart } from '../types/models';

type Sheet = 'currency' | 'defaultAccount' | 'restore' | 'rates' | 'interest' | null;

export default function SettingsScreen() {
  const { colors } = useTheme();
  const s = useSettingsStore();
  const { active } = useSortedAccounts();
  const accountLabel = useAccountLabeler();
  const txCount = useTransactionsStore((st) => st.transactions.length);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState<'json' | 'csv' | 'import' | 'restore' | null>(null);
  const [snapshots, setSnapshots] = useState<AutoBackupEntry[]>([]);
  const lastExportAt = useBackupStore((st) => st.lastExportAt);

  const defaultAccount = active.find((a) => a.id === s.defaultAccountId);
  const currency = CURRENCIES.find((c) => c.code === s.currency);
  const toast = useUIStore.getState().showToast;
  const updates = useAppUpdates();
  const versionInfo = getVersionInfo();
  const insets = useSafeAreaInsets();
  const [rateCurrency, setRateCurrency] = useState<string | null>(null);
  const fxBase = useFxStore((st) => st.base);
  const fxMarket = useFxStore((st) => st.market);
  const fxManual = useFxStore((st) => st.manual);
  const rateFor = (code: string) => fxManual[code] ?? (fxBase === s.currency ? fxMarket[code] : undefined);
  const [notifications, setNotifications] = useState<ReminderPermission | null>(null);

  // Re-check when returning from the system settings screen.
  useEffect(() => {
    const refresh = () => void getReminderPermission().then(setNotifications);
    refresh();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => sub.remove();
  }, []);

  const onNotificationsPress = async () => {
    if (notifications === 'undetermined') setNotifications(await ensureReminderPermission());
    else openNotificationSettings();
  };

  const toggleAppLock = async (next: boolean) => {
    if (next) {
      const check = await canUseDeviceAuth();
      if (!check.ok) {
        Alert.alert('App Lock unavailable', check.reason);
        return;
      }
      if (await authenticate('Confirm to turn on App Lock')) {
        s.update({ appLockEnabled: true });
        haptic.success();
      }
    } else if (await authenticate('Confirm to turn off App Lock')) {
      s.update({ appLockEnabled: false });
    }
  };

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

  const openRestore = () => {
    const list = listAutoBackups();
    if (list.length === 0) {
      Alert.alert('No auto-backups yet', 'Tally saves a snapshot of your data on this phone once a day while you use it. Check back after adding some data.');
      return;
    }
    setSnapshots(list);
    setSheet('restore');
  };

  const restoreSnapshot = async (index: number) => {
    const entry = snapshots[index];
    setSheet(null);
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
    <View style={[styles.flex, { backgroundColor: colors.background }]}>
      <ModalHeader title="Settings" leading="back" />
      <ScrollView contentContainerStyle={{ paddingTop: spacing.sm, paddingBottom: insets.bottom + spacing.xxl }}>
        <ListGroup title="Appearance">
          <View style={styles.block}>
            <AppText variant="body">Theme</AppText>
            <SegmentedControl<ThemeMode>
              accessibilityLabel="Theme"
              value={s.themeMode}
              onChange={(v) => s.update({ themeMode: v })}
              segments={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
                { value: 'system', label: 'System' },
              ]}
            />
          </View>
        </ListGroup>

        <ListGroup title="Preferences">
          <ListRow icon="cash-outline" label="Currency" value={currency ? `${currency.code} ${currency.symbol}` : s.currency} onPress={() => setSheet('currency')} />
          <ListRow
            icon="swap-horizontal-outline"
            label="Exchange rates"
            hint="For subscriptions billed in other currencies"
            value={Object.keys(fxManual).length > 0 ? `${Object.keys(fxManual).length} set by you` : 'Market'}
            onPress={() => setSheet('rates')}
          />
          <ListRow
            icon="card-outline"
            label="Default account"
            value={defaultAccount?.name ?? 'Last used'}
            onPress={() => setSheet('defaultAccount')}
          />
          <ListRow
            icon="calendar-outline"
            label="Start of week"
            right={
              <SegmentedControl<WeekStart>
                size="sm"
                style={styles.weekToggle}
                accessibilityLabel="Start of week"
                value={s.weekStartsOn}
                onChange={(v) => s.update({ weekStartsOn: v })}
                segments={[
                  { value: 0, label: 'Sun' },
                  { value: 1, label: 'Mon' },
                ]}
              />
            }
          />
          <ListRow icon="phone-portrait-outline" label="Haptic feedback" switchValue={s.hapticsEnabled} onSwitchChange={(v) => s.update({ hapticsEnabled: v })} />
          <ListRow
            icon="notifications-outline"
            label="Subscription reminders"
            hint={
              notifications === 'denied'
                ? 'Notifications are off for Tally. Tap to open system settings.'
                : 'Renewals, due charges and trials ending'
            }
            value={notifications === null ? '' : notifications === 'granted' ? 'On' : notifications === 'denied' ? 'Off' : 'Not set'}
            onPress={() => void onNotificationsPress()}
          />
          <ListRow
            icon="trending-up-outline"
            label="Interest reminders"
            hint="When to check interest-earning cards against your bank app"
            value={describeInterestReminder(s)}
            onPress={() => setSheet('interest')}
          />
        </ListGroup>

        <ListGroup title="Privacy & Security">
          <ListRow
            icon="eye-off-outline"
            label="Hide balances by default"
            hint="Shows ₱ ••••• until you tap the eye icon"
            switchValue={s.hideBalancesByDefault}
            onSwitchChange={(v) => {
              s.update({ hideBalancesByDefault: v });
              useUIStore.getState().setBalancesHidden(v);
            }}
          />
          <ListRow
            icon="lock-closed-outline"
            label="App Lock"
            hint="Face ID, fingerprint or device PIN"
            switchValue={s.appLockEnabled}
            onSwitchChange={(v) => void toggleAppLock(v)}
          />
          <ListRow
            icon="timer-outline"
            label="Lock when returning to app"
            hint="Require unlock after leaving the app"
            switchValue={s.lockOnBackground}
            disabled={!s.appLockEnabled}
            onSwitchChange={(v) => s.update({ lockOnBackground: v })}
          />
        </ListGroup>

        <ListGroup
          title="Data"
          footer={`${active.length} active cards · ${txCount} transactions, stored only on this phone. Tally also keeps a daily auto-backup here for the last 7 days, but it's deleted if you uninstall the app, so export a backup regularly.`}
        >
          <ListRow icon="pricetags-outline" label="Manage categories" onPress={() => router.push('/categories')} />
          <ListRow
            icon="download-outline"
            label={busy === 'json' ? 'Preparing backup…' : 'Export JSON backup'}
            hint={lastExportAt ? `Last exported ${formatDistanceToNow(new Date(lastExportAt), { addSuffix: true })}` : 'Never exported'}
            onPress={() => void runExport('json')}
            disabled={busy !== null}
          />
          <ListRow icon="document-text-outline" label={busy === 'csv' ? 'Preparing CSV…' : 'Export transactions (CSV)'} onPress={() => void runExport('csv')} disabled={busy !== null} />
          <ListRow icon="cloud-upload-outline" label={busy === 'import' ? 'Reading file…' : 'Import JSON backup'} onPress={() => void runImport()} disabled={busy !== null} />
          <ListRow
            icon="time-outline"
            label={busy === 'restore' ? 'Reading auto-backup…' : 'Restore from auto-backup'}
            onPress={openRestore}
            disabled={busy !== null}
          />
          <ListRow icon="trash-outline" label="Reset all data" destructive onPress={confirmReset} />
        </ListGroup>

        <ListGroup title="About">
          <ListRow icon="information-circle-outline" label="Version" value={versionInfo.version} hint={versionInfo.detail} />
          <ListRow
            icon={UPDATE_ICON[updates.status]}
            label={UPDATE_LABEL[updates.status]}
            onPress={() => void updates.check()}
            disabled={updates.status === 'checking' || updates.status === 'downloading'}
          />
        </ListGroup>

        <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
          Made with ♥ for effortless personal finance
        </AppText>
      </ScrollView>

      <InterestReminderSheet visible={sheet === 'interest'} onClose={() => setSheet(null)} />
      <OptionSheet
        visible={sheet === 'currency'}
        title="Currency"
        message="Changes formatting only. Amounts are not converted."
        selected={s.currency}
        options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.symbol}  ${c.name}`, description: c.code }))}
        onSelect={(v) => {
          s.update({ currency: v });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'rates'}
        title="Exchange rates"
        message={`Used to estimate subscription charges in ${s.currency}. Market rates update daily; a rate you set always wins.`}
        options={CURRENCIES.filter((c) => c.code !== s.currency).map((c) => {
          const rate = rateFor(c.code);
          return {
            value: c.code,
            label: `${c.symbol}  ${c.name}`,
            description: rate
              ? `1 ${c.code} = ${s.currency} ${formatRate(rate)} · ${fxManual[c.code] !== undefined ? 'your rate' : 'market'}`
              : `${c.code} · no rate yet`,
          };
        })}
        onSelect={(code) => {
          setSheet(null);
          // Let the list sheet close before the rate sheet opens.
          setTimeout(() => setRateCurrency(code), 350);
        }}
        onClose={() => setSheet(null)}
      />
      <RateSheet currency={rateCurrency} onClose={() => setRateCurrency(null)} />
      <OptionSheet<number>
        visible={sheet === 'restore'}
        title="Restore from auto-backup"
        message="Daily snapshots saved on this phone. Restoring replaces your current data."
        options={snapshots.map((e, i) => ({
          value: i,
          label: isToday(e.date) ? 'Today' : isYesterday(e.date) ? 'Yesterday' : format(e.date, 'EEEE, MMM d'),
          description: e.file.modificationTime ? `Saved at ${format(new Date(e.file.modificationTime), 'h:mm a')}` : undefined,
          left: <Icon name="time-outline" size={22} color={colors.textMuted} />,
        }))}
        onSelect={(i) => void restoreSnapshot(i)}
        onClose={() => setSheet(null)}
      />
      <OptionSheet<string | null>
        visible={sheet === 'defaultAccount'}
        title="Default account"
        message="Pre-selected when you add a new transaction."
        selected={s.defaultAccountId}
        options={[
          { value: null, label: 'Last used account', description: 'Remembers your most recent choice', left: <Icon name="time-outline" size={22} color={colors.textMuted} /> },
          ...active.map((a) => ({ value: a.id, label: accountLabel(a), left: <AccountCard account={a} size="mini" width={56} showBalance={false} /> })),
        ]}
        onSelect={(v) => {
          s.update({ defaultAccountId: v });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </View>
  );
}

const UPDATE_LABEL: Record<UpdateStatus, string> = {
  idle: 'Check for updates',
  checking: 'Checking…',
  downloading: 'Downloading update…',
  ready: 'Restart to apply update',
  upToDate: 'Up to date · Check again',
  error: 'Check for updates',
};

const UPDATE_ICON: Record<UpdateStatus, 'refresh-outline' | 'cloud-download-outline' | 'rocket-outline' | 'checkmark-circle-outline'> = {
  idle: 'refresh-outline',
  checking: 'refresh-outline',
  downloading: 'cloud-download-outline',
  ready: 'rocket-outline',
  upToDate: 'checkmark-circle-outline',
  error: 'refresh-outline',
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  weekToggle: { width: 116 },
  footer: { marginTop: spacing.sm, marginBottom: spacing.xl },
});
