import { useRef, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { haptic } from '../../lib/haptics';
import { DURATION, EASE_OUT } from '../../constants/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface Props extends Omit<PressableProps, 'style' | 'children'> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Scale when pressed (default 0.97). */
  scaleTo?: number;
  hapticFeedback?: 'light' | 'selection' | 'medium' | 'none';
  /**
   * Fire onPress the moment the finger touches down instead of on release.
   * Use only outside scroll views (e.g. the tab bar or a header), where a touch is never a scroll.
   */
  pressOnTouch?: boolean;
}

/** Pressable with a quick press-scale micro-interaction and optional haptics. */
export function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  hapticFeedback = 'none',
  pressOnTouch = false,
  onPressIn,
  onPressOut,
  onPress,
  disabled,
  ...rest
}: Props) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  /** Set when pressOnTouch already fired, so the release doesn't fire onPress again. */
  const firedOnTouch = useRef(false);

  const fire = (e: Parameters<NonNullable<PressableProps['onPress']>>[0]) => {
    if (hapticFeedback !== 'none') haptic[hapticFeedback]();
    onPress?.(e);
  };

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        scale.set(withTiming(scaleTo, { duration: DURATION.pressIn, easing: EASE_OUT }));
        onPressIn?.(e);
        if (pressOnTouch) {
          firedOnTouch.current = true;
          fire(e);
        }
      }}
      onPressOut={(e) => {
        scale.set(withTiming(1, { duration: DURATION.pressOut, easing: EASE_OUT }));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        // Screen readers activate via onPress only, so fire here unless the touch already did.
        if (firedOnTouch.current) {
          firedOnTouch.current = false;
          return;
        }
        fire(e);
      }}
      style={[style, animatedStyle, disabled ? { opacity: 0.5 } : null]}
    >
      {children}
    </AnimatedPressable>
  );
}
