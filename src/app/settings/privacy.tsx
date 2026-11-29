import { Alert } from 'react-native';
import { authenticate, canUseDeviceAuth } from '../../components/AppLockGate';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { haptic } from '../../lib/haptics';
import { useSettingsStore } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';

export default function PrivacySettingsScreen() {
  const s = useSettingsStore();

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

  return (
    <SettingsPage title="Privacy & security">
      <SettingsSection title="Balances">
        <SettingsRow
          icon="eye-off-outline"
          label="Hide balances by default"
          hint="Masks your total, monthly summary and card balances until you tap the eye icon"
          switchValue={s.hideBalancesByDefault}
          onSwitchChange={(v) => {
            s.update({ hideBalancesByDefault: v });
            useUIStore.getState().setBalancesHidden(v);
          }}
        />
      </SettingsSection>
      <SettingsSection title="App Lock">
        <SettingsRow
          icon="lock-closed-outline"
          label="App Lock"
          hint="Face ID, fingerprint or device PIN"
          switchValue={s.appLockEnabled}
          onSwitchChange={(v) => void toggleAppLock(v)}
        />
        <SettingsRow
          icon="timer-outline"
          label="Lock when returning"
          hint="Require unlock after leaving the app"
          switchValue={s.lockOnBackground}
          disabled={!s.appLockEnabled}
          onSwitchChange={(v) => s.update({ lockOnBackground: v })}
        />
      </SettingsSection>
    </SettingsPage>
  );
}
