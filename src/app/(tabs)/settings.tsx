import { useState } from 'react';
import { Alert, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { authenticate, canUseDeviceAuth } from '../../components/AppLockGate';
import { AccountCard } from '../../components/cards/AccountCard';
import { AppText } from '../../components/ui/AppText';
import { Icon } from '../../components/ui/Icon';
import { ListGroup, ListRow } from '../../components/ui/ListGroup';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { ACCENT_PRESETS, radius, spacing } from '../../constants/theme';
import { getVersionInfo, useAppUpdates, type UpdateStatus } from '../../hooks/useAppUpdates';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { applyBackup, pickBackup, resetAllData, shareJSONBackup, shareTransactionsCSV } from '../../lib/export';
import { haptic } from '../../lib/haptics';
import { CURRENCIES } from '../../lib/money';
import { useSettingsStore } from '../../store/settingsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { ThemeMode, WeekStart } from '../../types/models';

type Sheet = 'currency' | 'defaultAccount' | null;

export default function SettingsScreen() {
  const { colors, isDark } = useTheme();
  const s = useSettingsStore();
  const { active } = useSortedAccounts();
  const txCount = useTransactionsStore((st) => st.transactions.length);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [busy, setBusy] = useState<'json' | 'csv' | 'import' | null>(null);

  const defaultAccount = active.find((a) => a.id === s.defaultAccountId);
  const currency = CURRENCIES.find((c) => c.code === s.currency);
  const toast = useUIStore.getState().showToast;
  const updates = useAppUpdates();
  const versionInfo = getVersionInfo();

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
    setBusy(kind);
    try {
      if (kind === 'json') await shareJSONBackup();
      else await shareTransactionsCSV();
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
      const { counts, backup } = result;
      Alert.alert(
        'Replace all data?',
        `This backup from ${new Date(backup.exportedAt).toLocaleString()} has ${counts.accounts} cards, ${counts.transactions} transactions and ${counts.categories} categories.\n\nImporting will OVERWRITE everything currently on this device.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Import & overwrite',
            style: 'destructive',
            onPress: () => {
              applyBackup(backup);
              haptic.success();
              toast({ message: 'Backup imported', tone: 'success' });
            },
          },
        ],
      );
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(null);
    }
  };

  const confirmReset = () => {
    haptic.warning();
    Alert.alert('Reset all data?', 'This deletes all cards, transactions, custom categories and settings on this device.', [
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
    <Screen>
      <ScreenTitle title="Settings" />
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE }}>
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
          <View style={styles.block}>
            <AppText variant="body">Accent color</AppText>
            <View style={styles.swatches} accessibilityRole="radiogroup">
              {ACCENT_PRESETS.map((p) => {
                const selected = p.key === s.accent;
                const c = isDark ? p.dark : p.light;
                return (
                  <PressableScale
                    key={p.key}
                    onPress={() => {
                      haptic.selection();
                      s.update({ accent: p.key });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={p.label}
                    scaleTo={0.92}
                    style={[styles.swatch, { borderColor: selected ? c : colors.transparent }]}
                  >
                    <View style={[styles.swatchDot, { backgroundColor: c }]}>
                      {selected ? <Icon name="checkmark" size={16} color={colors.accentContrast} /> : null}
                    </View>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        </ListGroup>

        <ListGroup title="Preferences">
          <ListRow icon="cash-outline" label="Currency" value={currency ? `${currency.code} ${currency.symbol}` : s.currency} onPress={() => setSheet('currency')} />
          <ListRow
            icon="card-outline"
            label="Default account"
            value={defaultAccount?.name ?? 'Last used'}
            onPress={() => setSheet('defaultAccount')}
          />
          <View style={styles.block}>
            <AppText variant="body">Start of week</AppText>
            <SegmentedControl<WeekStart>
              accessibilityLabel="Start of week"
              value={s.weekStartsOn}
              onChange={(v) => s.update({ weekStartsOn: v })}
              segments={[
                { value: 0, label: 'Sunday' },
                { value: 1, label: 'Monday' },
              ]}
            />
          </View>
          <ListRow icon="phone-portrait-outline" label="Haptic feedback" switchValue={s.hapticsEnabled} onSwitchChange={(v) => s.update({ hapticsEnabled: v })} />
        </ListGroup>

        <ListGroup title="Privacy & Security" footer="Face ID doesn't work inside Expo Go on iOS. Use a development build, or unlock with your device passcode.">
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

        <ListGroup title="Data" footer={`${active.length} active cards · ${txCount} transactions. Everything is stored only on this device.`}>
          <ListRow icon="pricetags-outline" label="Manage categories" onPress={() => router.push('/categories')} />
          <ListRow icon="download-outline" label={busy === 'json' ? 'Preparing backup…' : 'Export JSON backup'} onPress={() => void runExport('json')} disabled={busy !== null} />
          <ListRow icon="document-text-outline" label={busy === 'csv' ? 'Preparing CSV…' : 'Export transactions (CSV)'} onPress={() => void runExport('csv')} disabled={busy !== null} />
          <ListRow icon="cloud-upload-outline" label={busy === 'import' ? 'Reading file…' : 'Import JSON backup'} onPress={() => void runImport()} disabled={busy !== null} />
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
          Made with ♥ in the Philippines
        </AppText>
      </ScrollView>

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
      <OptionSheet<string | null>
        visible={sheet === 'defaultAccount'}
        title="Default account"
        message="Pre-selected when you add a new transaction."
        selected={s.defaultAccountId}
        options={[
          { value: null, label: 'Last used account', description: 'Remembers your most recent choice', left: <Icon name="time-outline" size={22} color={colors.textMuted} /> },
          ...active.map((a) => ({ value: a.id, label: a.name, left: <AccountCard account={a} size="mini" width={56} showBalance={false} /> })),
        ]}
        onSelect={(v) => {
          s.update({ defaultAccountId: v });
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
    </Screen>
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
  block: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 44, height: 44, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  swatchDot: { flex: 1, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  footer: { marginTop: spacing.sm, marginBottom: spacing.xl },
});
