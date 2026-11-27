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
  /** Small icon after the label, e.g. a chevron on chips that open a picker. */
  trailingIcon?: IconName;
}

export function Chip({ label, selected, onPress, icon, color, trailingIcon }: Props) {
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
      {trailingIcon ? <Icon name={trailingIcon} size={14} color={selected ? colors.accentContrast : colors.textMuted} /> : null}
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
