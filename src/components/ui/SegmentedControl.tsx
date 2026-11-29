import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { radius, shadow, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from './AppText';
import { DURATION, EASE_OUT } from '../../constants/motion';

export interface Segment<T extends string | number> {
  value: T;
  label: string;
  /** Color of the active pill + label for this segment. */
  color?: string;
}

interface Props<T extends string | number> {
  segments: Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Called when the already-selected segment is tapped (e.g. to reopen a picker). */
  onReselect?: (value: T) => void;
  /** 'solid' fills the active pill with the segment color. */
  appearance?: 'solid' | 'subtle';
  accessibilityLabel?: string;
  /** 'sm' is a compact control that fits on the right of a list row. */
  size?: 'md' | 'sm';
  style?: StyleProp<ViewStyle>;
}

export function SegmentedControl<T extends string | number>({
  segments,
  value,
  onChange,
  onReselect,
  appearance = 'subtle',
  accessibilityLabel,
  size = 'md',
  style,
}: Props<T>) {
  const sm = size === 'sm';
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((s) => s.value === value));
  const inset = sm ? 3 : 4; // track padding
  const segWidth = segments.length > 0 ? (width - inset * 2) / segments.length : 0;
  const active = segments[index];
  const activeColor = active?.color ?? colors.accent;

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: withTiming(index * segWidth, { duration: DURATION.fast, easing: EASE_OUT }) }],
  }));

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, sm && styles.trackSm, { backgroundColor: colors.surfaceAlt }, style]}
    >
      {width > 0 ? (
        <Animated.View
          style={[
            styles.pill,
            sm && styles.pillSm,
            shadow(colors, 1),
            {
              width: segWidth,
              backgroundColor: appearance === 'solid' ? activeColor : colors.surface,
            },
            pillStyle,
          ]}
        />
      ) : null}
      {segments.map((s) => {
        const selected = s.value === value;
        const fg =
          selected && appearance === 'solid'
            ? colors.white
            : selected
              ? (s.color ?? colors.text)
              : colors.textMuted;
        return (
          <Pressable
            key={String(s.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={s.label}
            onPress={() => {
              if (!selected) {
                haptic.selection();
                onChange(s.value);
              } else if (onReselect) {
                haptic.selection();
                onReselect(s.value);
              }
            }}
            style={[styles.segment, sm && styles.segmentSm]}
          >
            <AppText variant={sm ? 'caption' : 'bodyStrong'} weight={sm ? '600' : undefined} color={fg} numberOfLines={1}>
              {s.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.lg,
    padding: 4,
    minHeight: 48,
  },
  pill: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radius.md,
  },
  segment: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingHorizontal: spacing.sm,
  },
  trackSm: { minHeight: 34, padding: 3, borderRadius: radius.md },
  pillSm: { top: 3, bottom: 3, left: 3, borderRadius: radius.sm },
  segmentSm: { minHeight: 28, paddingHorizontal: spacing.xs },
});
