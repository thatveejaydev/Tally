import { StyleSheet } from 'react-native';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { AppText } from '../../components/ui/AppText';
import { spacing } from '../../constants/theme';
import { getVersionInfo, useAppUpdates, type UpdateStatus } from '../../hooks/useAppUpdates';

export default function AboutScreen() {
  const updates = useAppUpdates();
  const versionInfo = getVersionInfo();

  return (
    <SettingsPage title="About Tally">
      <SettingsSection>
        <SettingsRow icon="information-circle-outline" label={`Version ${versionInfo.version}`} hint={versionInfo.detail} />
        <SettingsRow
          icon={UPDATE_ICON[updates.status]}
          label={UPDATE_LABEL[updates.status]}
          hint="Updates download over the air"
          onPress={() => void updates.check()}
          disabled={updates.status === 'checking' || updates.status === 'downloading'}
        />
      </SettingsSection>
      <AppText variant="caption" tone="subtle" align="center" style={styles.footer}>
        Made with ♥ for effortless personal finance
      </AppText>
    </SettingsPage>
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
  footer: { marginTop: spacing.xxl },
});
