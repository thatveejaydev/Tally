import { StyleSheet, View } from 'react-native';
import { CATEGORY_COLORS } from '../../constants/categories';
import { withAlpha } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from '../ui/AppText';

/** Stable color per name, so "Netflix" always looks the same. */
export function colorForName(name: string): string {
  let h = 0;
  for (const ch of name.trim().toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CATEGORY_COLORS[h % CATEGORY_COLORS.length]!;
}

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '?';
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[1]![0]!).toUpperCase();
}

/** Monogram in a soft colored circle (subscriptions have no logos). */
export function SubscriptionAvatar({ name, size = 42, muted }: { name: string; size?: number; muted?: boolean }) {
  const { colors, isDark } = useTheme();
  const color = muted ? colors.textSubtle : colorForName(name);
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: withAlpha(color, isDark ? 0.24 : 0.15) },
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    >
      <AppText color={color} weight="800" style={{ fontSize: size * 0.36 }} maxFontSizeMultiplier={1}>
        {initials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({ circle: { alignItems: 'center', justifyContent: 'center' } });
