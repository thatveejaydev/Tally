import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { format, setHours, setMinutes, startOfDay } from 'date-fns';
import { spacing, radius } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { interestScheduleOf } from '../lib/interest';
import { useSettingsStore } from '../store/settingsStore';
import type { InterestReminder, InterestReminderMonthDay, Settings } from '../types/models';
import { AppText } from './ui/AppText';
import { BottomSheet } from './ui/BottomSheet';
import { Button } from './ui/Button';
import { Chip } from './ui/Chip';
import { Icon } from './ui/Icon';
import { SegmentedControl } from './ui/SegmentedControl';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

function timeOf(minutes: number): Date {
  return setMinutes(setHours(startOfDay(new Date()), Math.floor(minutes / 60)), minutes % 60);
}

/** "9:00 AM" */
export function formatReminderTime(minutes: number): string {
  return format(timeOf(minutes), 'h:mm a');
}

/** Short summary for the Settings row, e.g. "Sat, 9:00 AM" or "1st, 8:30 PM". */
export function describeInterestReminder(s: Settings): string {
  const sch = interestScheduleOf(s);
  if (sch.freq === 'off') return 'Off';
  const time = formatReminderTime(sch.minutes);
  if (sch.freq === 'weekly') return `${WEEKDAYS[sch.weekday]}, ${time}`;
  return `${sch.monthDay === 'first' ? '1st' : 'Last day'}, ${time}`;
}

/** Settings sheet: how often, which day and what time to get the "Update your interest" reminder. */
export function InterestReminderSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const s = useSettingsStore();
  const sch = interestScheduleOf(s);
  const [iosTime, setIosTime] = useState(false);

  // Days in the user's week order.
  const days = Array.from({ length: 7 }, (_, i) => (s.weekStartsOn + i) % 7);

  const pickTime = () => {
    const apply = (d: Date) => s.update({ interestReminderMinutes: d.getHours() * 60 + d.getMinutes() });
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({ value: timeOf(sch.minutes), mode: 'time', onValueChange: (_e, d) => apply(d) });
    } else {
      setIosTime((v) => !v);
    }
  };

  const summary =
    sch.freq === 'off'
      ? 'No interest reminders. Month-end estimates are still added.'
      : sch.freq === 'weekly'
        ? `Every ${WEEKDAYS_LONG[sch.weekday]} at ${formatReminderTime(sch.minutes)}.`
        : `${sch.monthDay === 'first' ? 'On the 1st of every month' : 'On the last day of every month'} at ${formatReminderTime(sch.minutes)}.`;

  return (
    <BottomSheet visible={visible} title="Interest reminders" message="When to check interest-earning cards against your bank app." onClose={onClose}>
      <SegmentedControl<InterestReminder>
        accessibilityLabel="How often"
        value={sch.freq}
        onChange={(v) => s.update({ interestReminder: v })}
        segments={[
          { value: 'weekly', label: 'Weekly' },
          { value: 'monthly', label: 'Monthly' },
          { value: 'off', label: 'Off' },
        ]}
      />

      {sch.freq === 'weekly' ? (
        <View style={styles.section}>
          <AppText variant="caption" tone="muted">
            Day
          </AppText>
          <View style={styles.chips}>
            {days.map((d) => (
              <Chip key={d} label={WEEKDAYS[d]!}selected={sch.weekday === d} onPress={() => s.update({ interestReminderWeekday: d })} />
            ))}
          </View>
        </View>
      ) : null}

      {sch.freq === 'monthly' ? (
        <View style={styles.section}>
          <AppText variant="caption" tone="muted">
            Day
          </AppText>
          <SegmentedControl<InterestReminderMonthDay>
            accessibilityLabel="Day of the month"
            value={sch.monthDay}
            onChange={(v) => s.update({ interestReminderMonthDay: v })}
            segments={[
              { value: 'last', label: 'Last day of month' },
              { value: 'first', label: '1st of next month' },
            ]}
          />
        </View>
      ) : null}

      {sch.freq !== 'off' ? (
        <View style={styles.section}>
          <AppText variant="caption" tone="muted">
            Time
          </AppText>
          <Pressable
            onPress={pickTime}
            accessibilityRole="button"
            accessibilityLabel={`Reminder time, ${formatReminderTime(sch.minutes)}. Change`}
            style={({ pressed }) => [styles.timeRow, { backgroundColor: pressed ? colors.surfacePressed : colors.surfaceAlt }]}
          >
            <Icon name="time-outline" size={18} color={colors.textMuted} />
            <AppText variant="bodyStrong" style={styles.flex}>
              {formatReminderTime(sch.minutes)}
            </AppText>
            <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
          </Pressable>
          {Platform.OS === 'ios' && iosTime ? (
            <DateTimePicker
              value={timeOf(sch.minutes)}
              mode="time"
              display="spinner"
              onChange={(_e, d) => d && s.update({ interestReminderMinutes: d.getHours() * 60 + d.getMinutes() })}
            />
          ) : null}
        </View>
      ) : null}

      <AppText variant="caption" tone="subtle">
        {summary}
      </AppText>
      <Button label="Done" onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 48, borderRadius: radius.md },
});
