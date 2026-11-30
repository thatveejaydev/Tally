import { useRef } from 'react';
import { Alert } from 'react-native';
import { authenticate, canUseDeviceAuth } from '../../components/AppLockGate';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { haptic } from '../../lib/haptics';
import { withLockSuppressed } from '../../lib/lockSuppression';
import { useSettingsStore } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';

export default function PrivacySettingsScreen() {
  const s = useSettingsStore();
  const toggling = useRef(false);

  const toggleAppLock = async (next: boolean) => {
    if (toggling.current) return;
    toggling.current = true;
    try {
      if (next) {
        const check = await canUseDeviceAuth();
        if (check.status !== 'ready') {
          Alert.alert('App Lock unavailable', check.reason);
          return;
        }
        if (await withLockSuppressed(() => authenticate('Confirm to turn on App Lock'))) {
          s.update({ appLockEnabled: true });
          haptic.success();
        }
      } else {
        const check = await canUseDeviceAuth();
        if (check.status === 'error') {
          Alert.alert('Could not verify device lock', check.reason);
          return;
        }
        // Removing the OS screen lock already requires the current device credential, so a
        // definite 'not-enrolled' result implies the holder knew it and nothing remains to prompt.
        if (
          check.status === 'not-enrolled' ||
          (await withLockSuppressed(() => authenticate('Confirm to turn off App Lock')))
        ) {
          s.update({ appLockEnabled: false });
        }
      }
    } finally {
      toggling.current = false;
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
