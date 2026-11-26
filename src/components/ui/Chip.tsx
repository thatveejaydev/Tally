import { StyleSheet } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { PressableScale } from './PressableScale';

interface Props {
  label: string;
  selected?: boolean;
  onPress: () => void;
  icon?: IconName;
  color?: string;
}

export function Chip({ label, selected, onPress, icon, color }: Props) {
  const { colors } = useTheme();
  const active = color ?? colors.accent;
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="selection"
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      accessibilityLabel={label}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? active : colors.surfaceAlt,
          borderColor: selected ? active : colors.border,
        },
      ]}
    >
      {icon ? <Icon name={icon} size={15} color={selected ? colors.accentContrast : colors.textMuted} /> : null}
      <AppText variant="caption" weight="600" color={selected ? colors.accentContrast : colors.text}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 36,
    paddingHorizontal: spacing.md + 2,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
