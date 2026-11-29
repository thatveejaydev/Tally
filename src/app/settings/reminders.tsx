import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { describeInterestReminder, InterestReminderSheet } from '../../components/InterestReminderSheet';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { ensureReminderPermission, getReminderPermission, openNotificationSettings, type ReminderPermission } from '../../lib/reminders';
import { useSettingsStore } from '../../store/settingsStore';

export default function RemindersSettingsScreen() {
  const s = useSettingsStore();
  const [interestOpen, setInterestOpen] = useState(false);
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
    <SettingsPage title="Reminders" overlay={<InterestReminderSheet visible={interestOpen} onClose={() => setInterestOpen(false)} />}>
      <SettingsSection footer="Reminders are local notifications on this phone. Nothing is sent anywhere.">
        <SettingsRow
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
        <SettingsRow icon="trending-up-outline" label="Interest reminders" hint={describeInterestReminder(s)} onPress={() => setInterestOpen(true)} />
      </SettingsSection>
    </SettingsPage>
  );
}
