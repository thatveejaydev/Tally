import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { HIT_TARGET, radius } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

interface Props {
  icon: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  color?: string;
  background?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  /** Fire on touch-down (see PressableScale). */
  pressOnTouch?: boolean;
}

/** Round icon-only button with a 44pt minimum touch target. */
export function IconButton({ icon, onPress, accessibilityLabel, color, background, size = 22, style, disabled, pressOnTouch }: Props) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      pressOnTouch={pressOnTouch}
      disabled={disabled}
      hapticFeedback="selection"
      scaleTo={0.93}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={4}
      style={[styles.btn, { backgroundColor: background ?? colors.surfaceAlt }, style]}
    >
      <Icon name={icon} size={size} color={color ?? colors.text} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: HIT_TARGET,
    height: HIT_TARGET,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
