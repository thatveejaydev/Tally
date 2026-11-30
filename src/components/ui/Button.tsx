import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type AppIconName } from './Icon';
import { PressableScale } from './PressableScale';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'dangerGhost';

interface Props {
  label: string;
  onPress: () => void;
  variant?: Variant;
  icon?: AppIconName;
  disabled?: boolean;
  loading?: boolean;
  size?: 'md' | 'lg' | 'sm';
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
  /** Override background (e.g. type color on the Save button). */
  color?: string;
  /** Smaller label and icon at the same height (e.g. paired action buttons). */
  smallLabel?: boolean;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  size = 'md',
  style,
  accessibilityHint,
  color,
  smallLabel = false,
}: Props) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: color ?? colors.accent, fg: colors.accentContrast },
    secondary: { bg: colors.surfaceAlt, fg: colors.text },
    danger: { bg: colors.danger, fg: colors.white },
    ghost: { bg: colors.transparent, fg: color ?? colors.accent },
    dangerGhost: { bg: colors.dangerSoft, fg: colors.danger },
  };
  const p = palette[variant];
  const height = size === 'lg' ? 56 : size === 'sm' ? HIT_TARGET : 50;

  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      hapticFeedback="light"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!(disabled || loading) }}
      style={[
        styles.base,
        { backgroundColor: p.bg, minHeight: height, paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={p.fg} />
      ) : (
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={smallLabel ? 15 : size === 'sm' ? 16 : 20} color={p.fg} /> : null}
          <AppText variant={smallLabel ? 'caption' : size === 'lg' ? 'subheading' : 'bodyStrong'} weight={smallLabel ? '600' : undefined} color={p.fg}>
            {label}
          </AppText>
        </View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
