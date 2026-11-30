import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View, type DimensionValue } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { EASE_OUT, SNAP_SPRING } from '../../constants/motion';
import { useTheme } from '../../hooks/useTheme';

const OPEN_MS = 280;
const CLOSE_MS = 220;
const EASE_IN = Easing.in(Easing.cubic);
/** Drag-to-close: past this share of the sheet's height, or flicked down this fast (pt/s). */
const DISMISS_FRACTION = 0.3;
const DISMISS_VELOCITY = 900;
const FLING_EASE = Easing.out(Easing.quad);

interface Props {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Lift the sheet above the keyboard (sheets with text fields). */
  keyboardAvoiding?: boolean;
  /** Cap on the sheet's height, relative to the screen. */
  maxHeight?: DimensionValue;
}

/**
 * Shared shell for every bottom sheet: the dimmed backdrop fades in place while only the sheet
 * slides up (RN's `animationType="slide"` moves both, so the dim area visibly slid with it).
 * Stays mounted after `visible` turns false until the close animation finishes. Drag the sheet
 * down to close it (scrollable content inside keeps its own scrolling).
 */
export function SheetModal({ visible, onClose, children, keyboardAvoiding, maxHeight }: Props) {
  const { colors } = useTheme();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const progress = useSharedValue(0);
  /** Measured sheet height; until then, a value that is surely off-screen. */
  const height = useSharedValue(2000);
  /** How far the user has dragged the sheet down (pt). */
  const drag = useSharedValue(0);
  /** A drag-release already started the close animation (on the UI thread). */
  const flung = useSharedValue(false);

  useEffect(() => {
    if (visible) {
      flung.set(false);
      drag.set(0);
      progress.set(withTiming(1, { duration: OPEN_MS, easing: EASE_OUT }));
    } else if (!flung.get()) {
      // Close from wherever a drag left the sheet, not from fully open.
      const h = height.get();
      const from = Math.max(0, progress.get() - drag.get() / h);
      drag.set(0);
      progress.set(from);
      progress.set(
        withTiming(0, { duration: CLOSE_MS, easing: EASE_IN }, (finished) => {
          if (finished) scheduleOnRN(setMounted, false);
        }),
      );
    }
  }, [visible, progress, drag, height, flung]);

  const pan = usePanGesture({
    enabled: visible,
    // Downward drags only; sideways movement (e.g. swipeable content) is left alone.
    activeOffsetY: 8,
    failOffsetX: [-16, 16],
    onUpdate: (e) => {
      'worklet';
      drag.set(Math.max(0, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (drag.get() > height.get() * DISMISS_FRACTION || e.velocityY > DISMISS_VELOCITY) {
        // Keep moving from the finger's position and speed right away; waiting for the parent's
        // re-render to start the close made the sheet pause before sliding off.
        const h = height.get();
        const from = Math.max(0, progress.get() - drag.get() / h);
        const remaining = from * h;
        // Ease-out-quad starts at 2× its average speed: pick the duration that matches the fling.
        const duration = Math.min(CLOSE_MS, Math.max(120, (2 * remaining * 1000) / Math.max(e.velocityY, 1)));
        flung.set(true);
        drag.set(0);
        progress.set(from);
        progress.set(
          withTiming(0, { duration, easing: FLING_EASE }, (finished) => {
            if (finished) scheduleOnRN(setMounted, false);
          }),
        );
        scheduleOnRN(onClose);
      } else {
        drag.set(withSpring(0, SNAP_SPRING));
      }
    },
  });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, progress.get() - drag.get() / height.get()) }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * height.get() + drag.get() }],
  }));

  const Anchor = keyboardAvoiding ? KeyboardAvoidingView : View;

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* Android: gestures inside a Modal need their own root. */}
      <GestureHandlerRootView style={styles.root}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, backdropStyle]}
          pointerEvents={visible ? 'auto' : 'none'}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Dismiss" />
        </Animated.View>
        <Anchor
          style={styles.anchor}
          pointerEvents={visible ? 'box-none' : 'none'}
          {...(keyboardAvoiding ? { behavior: 'padding' as const } : null)}
        >
          <GestureDetector gesture={pan}>
            <Animated.View
              style={[styles.sheet, maxHeight !== undefined && { maxHeight }, sheetStyle]}
              onLayout={(e) => height.set(e.nativeEvent.layout.height)}
            >
              {children}
            </Animated.View>
          </GestureDetector>
        </Anchor>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  anchor: { flex: 1, justifyContent: 'flex-end' },
  sheet: { flexShrink: 1 },
});
