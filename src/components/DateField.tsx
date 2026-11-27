import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { useSettingsStore } from '../store/settingsStore';
import { addDays } from 'date-fns';
import { format, isFutureDay, isSameDay, withTimeOf, yesterdayAtNow } from '../lib/dates';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Chip } from './ui/Chip';
import { Icon } from './ui/Icon';

interface Props {
  value: Date;
  onChange: (d: Date) => void;
  /**
   * 'past' (default): Today / Yesterday chips, warns about future dates.
   * 'upcoming': Today / Tomorrow chips, for scheduling (future dates are expected).
   */
  mode?: 'past' | 'upcoming';
}

/** Today / Yesterday quick chips + a calendar picker. Future dates allowed with a subtle warning. */
export function DateField({ value, onChange, mode = 'past' }: Props) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [iosOpen, setIosOpen] = useState(false);
  const [iosDraft, setIosDraft] = useState(value);
  const weekStartsOn = useSettingsStore((s) => s.weekStartsOn);

  const now = new Date();
  const isToday = isSameDay(value, now);
  const upcoming = mode === 'upcoming';
  const second = upcoming ? addDays(now, 1) : yesterdayAtNow();
  const isSecond = isSameDay(value, second);
  const isOther = !isToday && !isSecond;

  const pick = (d: Date) => onChange(withTimeOf(d, value));

  const openPicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode: 'date',
        firstDayOfWeek: weekStartsOn,
        onValueChange: (_e, d) => pick(d),
      });
    } else {
      setIosDraft(value);
      setIosOpen(true);
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.chips}>
        <Chip label="Today" icon="today-outline" selected={isToday} onPress={() => pick(new Date())} />
        <Chip label={upcoming ? 'Tomorrow' : 'Yesterday'} selected={isSecond} onPress={() => pick(second)} />
        <Chip
          label={isOther ? format(value, 'MMM d, yyyy') : 'Pick date'}
          icon="calendar-outline"
          selected={isOther}
          onPress={openPicker}
        />
      </View>
      {!upcoming && isFutureDay(value) ? (
        <View style={styles.warn}>
          <Icon name="time-outline" size={14} color={colors.warning} />
          <AppText variant="caption" tone="warning">
            This date is in the future.
          </AppText>
        </View>
      ) : null}

      {Platform.OS === 'ios' ? (
        <Modal visible={iosOpen} transparent animationType="fade" onRequestClose={() => setIosOpen(false)}>
          <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={() => setIosOpen(false)} accessibilityLabel="Dismiss" />
          <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
            <DateTimePicker
              value={iosDraft}
              mode="date"
              display="inline"
              themeVariant={isDark ? 'dark' : 'light'}
              accentColor={colors.accent}
              onValueChange={(_e, d) => setIosDraft(d)}
            />
            <Button
              label="Done"
              onPress={() => {
                pick(iosDraft);
                setIosOpen(false);
              }}
            />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  warn: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: spacing.xs },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
