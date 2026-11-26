import { useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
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
  /** 'solid' fills the active pill with the segment color. */
  appearance?: 'solid' | 'subtle';
  accessibilityLabel?: string;
}

export function SegmentedControl<T extends string | number>({
  segments,
  value,
  onChange,
  appearance = 'subtle',
  accessibilityLabel,
}: Props<T>) {
  const { colors } = useTheme();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, segments.findIndex((s) => s.value === value));
  const segWidth = segments.length > 0 ? (width - 8) / segments.length : 0;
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
      style={[styles.track, { backgroundColor: colors.surfaceAlt }]}
    >
      {width > 0 ? (
        <Animated.View
          style={[
            styles.pill,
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
              }
            }}
            style={styles.segment}
          >
            <AppText variant="bodyStrong" color={fg}>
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
});
