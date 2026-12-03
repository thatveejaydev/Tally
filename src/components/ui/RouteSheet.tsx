import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, Keyboard, KeyboardAvoidingView, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { router, usePreventRemove } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { EASE_OUT, SNAP_SPRING } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';

const OPEN_MS = 280;
const CLOSE_MS = 220;
const EASE_IN = Easing.in(Easing.cubic);
const FLING_EASE = Easing.out(Easing.quad);
/** Swipe-to-close: past this share of the sheet's height, or flicked down this fast (pt/s). */
const DISMISS_FRACTION = 0.25;
const DISMISS_VELOCITY = 900;

interface Props {
  children: ReactNode;
  accessibilityLabel?: string;
  /** Unsaved input: closing (swipe, backdrop, back, Cancel) asks before discarding it. */
  confirmDiscard?: boolean;
  /** True when the screen is leaving on purpose (e.g. after saving): no question asked. */
  isLeaving?: () => boolean;
  discardTitle?: string;
}

/**
 * A whole route shown as a bottom sheet over the previous screen. The route must use
 * `presentation: 'transparentModal'` with `animation: 'none'`: the dim backdrop fades in place
 * while only the sheet slides. Any way of leaving the route (router.back(), the Android back
 * button, tapping the backdrop, swiping the sheet down) first plays the slide-down, then
 * completes the navigation.
 * Unlike SheetModal it is not an RN Modal, so screens pushed from it (e.g. "Add card") show on top.
 */
export function RouteSheet({ children, accessibilityLabel, confirmDiscard = false, isLeaving, discardTitle = 'Discard changes?' }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const progress = useSharedValue(0);
  /** Measured sheet height; until then, a value that is surely off-screen. */
  const height = useSharedValue(2000);
  /** How far the user has dragged the sheet down (pt). */
  const drag = useSharedValue(0);
  /** A swipe already started the slide-down (on the UI thread). */
  const flung = useSharedValue(false);
  /** The slide-down has finished: let the navigation through. */
  const [closed, setClosed] = useState(false);
  const closing = useRef(false);
  // A swipe-close needs both its animation and the blocked navigation before it can finish.
  const flingDone = useRef(false);
  const pendingRepeat = useRef<(() => void) | null>(null);
  /** Mirrors `confirmDiscard` for the swipe, which decides on the UI thread. */
  const mustConfirm = useSharedValue(confirmDiscard);
  useEffect(() => {
    mustConfirm.set(confirmDiscard);
  }, [confirmDiscard, mustConfirm]);
  /** The discard question is showing. */
  const asking = useRef(false);

  useEffect(() => {
    progress.set(withTiming(1, { duration: OPEN_MS, easing: EASE_OUT }));
  }, [progress]);

  const finish = (repeat: () => void) => {
    setClosed(true);
    repeat();
  };

  const onFlingDone = () => {
    flingDone.current = true;
    if (pendingRepeat.current) finish(pendingRepeat.current);
  };

  const slideDownAndLeave = (repeat: () => void) => {
    closing.current = true;
    Keyboard.dismiss();
    progress.set(withTiming(0, { duration: CLOSE_MS, easing: EASE_IN }, () => scheduleOnRN(finish, repeat)));
  };

  usePreventRemove(!closed, ({ repeat }) => {
    if (closing.current || asking.current) return;
    if (confirmDiscard && !flung.get() && !isLeaving?.()) {
      asking.current = true;
      Keyboard.dismiss();
      Alert.alert(discardTitle, 'What you entered will be lost.', [
        { text: 'Keep editing', style: 'cancel', onPress: () => (asking.current = false) },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            asking.current = false;
            slideDownAndLeave(repeat);
          },
        },
      ], { cancelable: true, onDismiss: () => (asking.current = false) });
      return;
    }
    closing.current = true;
    Keyboard.dismiss();
    if (flung.get()) {
      // The swipe is already sliding the sheet away: just wait for it to land.
      if (flingDone.current) finish(repeat);
      else pendingRepeat.current = repeat;
      return;
    }
    progress.set(withTiming(0, { duration: CLOSE_MS, easing: EASE_IN }, () => scheduleOnRN(finish, repeat)));
  });

  const close = () => router.back();
  const pan = usePanGesture({
    // Downward drags only; taps and sideways movement are left to the content.
    activeOffsetY: 8,
    failOffsetX: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      if (!flung.get()) drag.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (flung.get()) return;
      const dismiss = drag.get() > height.get() * DISMISS_FRACTION || e.velocityY > DISMISS_VELOCITY;
      if (dismiss && mustConfirm.get()) {
        // Unsaved input: settle back and ask first.
        drag.set(withSpring(0, SNAP_SPRING));
        scheduleOnRN(close);
      } else if (dismiss) {
        // Keep moving from the finger's position and speed right away; waiting for the
        // navigation round-trip to start the slide made the sheet pause midway.
        const h = height.get();
        const from = Math.max(0, progress.get() - drag.get() / h);
        const remaining = from * h;
        // Ease-out-quad starts at 2× its average speed: pick the duration that matches the fling.
        const duration = Math.min(CLOSE_MS, Math.max(120, (2 * remaining * 1000) / Math.max(e.velocityY, 1)));
        flung.set(true);
        drag.set(0);
        progress.set(from);
        progress.set(withTiming(0, { duration, easing: FLING_EASE }, () => scheduleOnRN(onFlingDone)));
        scheduleOnRN(close);
      } else {
        drag.set(withSpring(0, SNAP_SPRING));
      }
    },
  });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, progress.get() - drag.get() / height.get()) }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - progress.get()) * height.get() + drag.get() }] }));

  return (
    <KeyboardAvoidingView style={styles.root} behavior="padding">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Dismiss" />
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View
          accessibilityViewIsModal
          accessibilityLabel={accessibilityLabel}
          onLayout={(e) => height.set(e.nativeEvent.layout.height)}
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, maxHeight: screenHeight - insets.top - spacing.sm, paddingBottom: insets.bottom },
            sheetStyle,
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          {children}
        </Animated.View>
      </GestureDetector>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginTop: spacing.sm },
  sheet: { borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, overflow: 'hidden', flexShrink: 1 },
});
