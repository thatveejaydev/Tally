import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { ensureReminderPermission, getReminderPermission, openNotificationSettings, type ReminderPermission } from '../../lib/reminders';
import { useSettingsStore } from '../../store/settingsStore';
import type { InterestReminderMonthDay } from '../../types/models';

export default function RemindersSettingsScreen() {
  const s = useSettingsStore();
  const interestOn = s.interestReminder !== 'off';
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

  return (
    <SettingsPage title="Reminders">
      <SettingsSection footer="Reminders are local notifications on this phone. Nothing is sent anywhere.">
        <SettingsRow
          icon="notifications-outline"
          // Only the system permission; each subscription sets its own reminders.
          label="Notifications"
          hint={
            notifications === 'denied'
              ? 'Notifications are off for Tally. Tap to open system settings.'
              : 'Allow Tally to send reminders'
          }
          value={notifications === null ? '' : notifications === 'granted' ? 'On' : notifications === 'denied' ? 'Off' : 'Not set'}
          onPress={() => void onNotificationsPress()}
        />
        <SettingsRow
          icon="trending-up-outline"
          label="Interest reminders"
          hint={interestOn ? 'Match your interest-earning cards with your bank app, at 9:00 AM' : 'Off'}
          switchValue={interestOn}
          onSwitchChange={(v) => s.update({ interestReminder: v ? 'monthly' : 'off' })}
          below={
            interestOn ? (
              <SegmentedControl<InterestReminderMonthDay>
                accessibilityLabel="Day of the month"
                value={s.interestReminderMonthDay}
                onChange={(v) => s.update({ interestReminderMonthDay: v })}
                segments={[
                  { value: 'last', label: 'Last day of month' },
                  { value: 'first', label: '1st of month' },
                ]}
              />
            ) : undefined
          }
        />
      </SettingsSection>
    </SettingsPage>
  );
}
