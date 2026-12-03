import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';

interface Props {
  label: string;
  /** Selected value; a muted "Select" when missing. */
  value?: string;
  /** Muted text before the value, e.g. "Food › " for a sub-category. */
  prefix?: string;
  left?: ReactNode;
  onPress: () => void;
  error?: boolean;
}

/** Dropdown-style field: small label above the selected value, chevron on the right. */
export function PickerField({ label, value, prefix, left, onPress, error }: Props) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="selection"
      scaleTo={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value ? `${prefix ?? ''}${value}` : 'not selected'}`}
      style={[styles.box, { backgroundColor: colors.inputBackground, borderColor: error ? colors.danger : colors.border }]}
    >
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      <View style={styles.row}>
        {value ? left : null}
        <AppText variant="bodyStrong" tone={value ? 'default' : 'subtle'} numberOfLines={1} style={styles.value}>
          {value && prefix ? (
            <AppText variant="bodyStrong" tone="muted" weight="500">
              {prefix}
            </AppText>
          ) : null}
          {value ?? 'Select'}
        </AppText>
        <Icon name="chevron-down" size={18} color={colors.textMuted} />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  box: {
    flex: 1,
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  value: { flex: 1 },
});
