import { StyleSheet, View } from 'react-native';
import { withAlpha } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { Icon } from './ui/Icon';

interface Props {
  icon: string;
  /** Category color (data, not a theme token). */
  color: string;
  size?: number;
  solid?: boolean;
}

/** Category glyph in a soft colored circle. */
export function CategoryIcon({ icon, color, size = 42, solid }: Props) {
  const { isDark, colors } = useTheme();
  return (
    <View
      style={[
        styles.circle,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: solid ? color : withAlpha(color, isDark ? 0.24 : 0.15),
        },
      ]}
    >
      <Icon name={icon} size={size * 0.48} color={solid ? colors.white : color} />
    </View>
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center' } });
