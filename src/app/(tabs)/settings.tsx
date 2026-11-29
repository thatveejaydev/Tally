import { ScrollView } from 'react-native';
import { router } from 'expo-router';
import { formatDistanceToNow } from 'date-fns';
import { SettingsDivider, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { getVersionInfo } from '../../hooks/useAppUpdates';
import { useBackupStore } from '../../store/backupStore';

export default function SettingsScreen() {
  const lastExportAt = useBackupStore((st) => st.lastExportAt);
  const { version } = getVersionInfo();

  return (
    <Screen>
      <ScreenTitle title="Settings" />
      <ScrollView contentContainerStyle={{ paddingBottom: TAB_BAR_CLEARANCE }} showsVerticalScrollIndicator={false}>
        <SettingsSection>
          <SettingsRow icon="options-outline" label="Preferences" hint="Theme, week start and haptics" onPress={() => router.push('/settings/preferences')} />
          <SettingsRow
            icon="card-outline"
            label="Money & categories"
            hint="Currency, exchange rates and default account"
            onPress={() => router.push('/settings/money')}
          />
        </SettingsSection>
        <SettingsDivider />
        <SettingsRow icon="notifications-outline" label="Reminders" hint="Subscriptions and interest" onPress={() => router.push('/settings/reminders')} />
        <SettingsRow icon="lock-closed-outline" label="Privacy & security" hint="Balance visibility and app lock" onPress={() => router.push('/settings/privacy')} />
        <SettingsDivider />
        <SettingsRow
          icon="cloud-upload-outline"
          label="Backups & data"
          hint={lastExportAt ? `Last backup exported ${formatDistanceToNow(new Date(lastExportAt), { addSuffix: true })}` : 'No backup exported yet'}
          onPress={() => router.push('/settings/data')}
        />
        <SettingsRow icon="information-circle-outline" label="About Tally" hint={`Version ${version} and updates`} onPress={() => router.push('/settings/about')} />
      </ScrollView>
    </Screen>
  );
}
