import { StyleSheet } from 'react-native';
import { SettingsPage, SettingsRow, SettingsSection } from '../../components/settings/SettingsList';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { useSettingsStore } from '../../store/settingsStore';
import type { ThemeMode, WeekStart } from '../../types/models';

export default function PreferencesScreen() {
  const s = useSettingsStore();
  return (
    <SettingsPage title="Preferences">
      <SettingsSection title="Appearance">
        <SettingsRow
          icon="contrast-outline"
          label="Theme"
          below={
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
          }
        />
      </SettingsSection>
      <SettingsSection title="General">
        <SettingsRow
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
        <SettingsRow
          icon="phone-portrait-outline"
          label="Haptic feedback"
          hint="Light vibrations on taps and actions"
          switchValue={s.hapticsEnabled}
          onSwitchChange={(v) => s.update({ hapticsEnabled: v })}
        />
      </SettingsSection>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  weekToggle: { width: 116 },
});
