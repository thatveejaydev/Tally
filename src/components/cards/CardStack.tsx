import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { radius, shadow, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import type { Account } from '../../types/models';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { AccountCard, CARD_RATIO } from './AccountCard';
import { SNAP_SPRING } from '../../constants/motion';

const PEEK = 12; // visible strip of each card behind the front one
const SCALE_STEP = 0.06;
const MAX_BEHIND = 2;

interface Props {
  accounts: Account[];
  width: number;
  index: number;
  onIndexChange: (index: number) => void;
  onPressCard: (account: Account) => void;
  /** Long-press on the front card (e.g. quick-add a transaction to it). */
  onLongPressCard?: (account: Account) => void;
  /** Adds a dashed "Add card" tile after the last card. */
  onAdd?: () => void;
}

/**
 * Swipeable stacked deck. The front card is fully visible, the next cards peek out
 * below it (offset, scaled down, dimmed). Swipe left/right to move through cards.
 */
export function CardStack({ accounts, width, index, onIndexChange, onPressCard, onLongPressCard, onAdd }: Props) {
  const height = width / CARD_RATIO;
  /** Slots in the stack: every card, plus the Add card tile. */
  const n = accounts.length + (onAdd ? 1 : 0);
  const current = Math.max(0, Math.min(index, n - 1));
  const position = useSharedValue(current);
  const start = useSharedValue(current);
  /** Index the gesture already animated to, so the prop update doesn't restart the spring. */
  const settledByGesture = useRef<number | null>(null);

  // Follow external index changes (cards added/removed, filters, restores).
  useEffect(() => {
    if (settledByGesture.current === current) {
      settledByGesture.current = null;
      return;
    }
    position.set(withSpring(current, SNAP_SPRING));
  }, [current, position]);

  const settle = useCallback(
    (target: number, fromGesture = false) => {
      if (target !== current) {
        if (fromGesture) settledByGesture.current = target;
        haptic.selection();
        onIndexChange(target);
      }
    },
    [current, onIndexChange],
  );

  const pan = usePanGesture({
    enabled: n > 1,
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onActivate: () => {
      'worklet';
      start.set(position.get());
    },
    onUpdate: (e) => {
      'worklet';
      const raw = start.get() - e.translationX / width;
      // Rubber-band past the ends.
      const min = 0;
      const max = n - 1;
      position.set(raw < min ? min + (raw - min) * 0.3 : raw > max ? max + (raw - max) * 0.3 : raw);
    },
    onDeactivate: (e) => {
      'worklet';
      const projected = position.get() - (e.velocityX / width) * 0.18;
      const base = Math.round(start.get());
      let target = Math.round(projected);
      target = Math.max(base - 1, Math.min(base + 1, target));
      target = Math.max(0, Math.min(n - 1, target));
      position.set(withSpring(target, SNAP_SPRING));
      scheduleOnRN(settle, target, true);
    },
  });

  const containerHeight = height + PEEK * MAX_BEHIND + spacing.sm;

  return (
    <View>
      <GestureDetector gesture={pan}>
        <Animated.View style={{ height: containerHeight, width }}>
          {/* Render last → first so lower indexes paint on top. Only cards that can be on
              screen are mounted: the one swiped away behind, the front, and the peeking ones
              (+1 so the next card is ready while dragging). */}
          {[...accounts.map((a, i) => ({ key: a.id, a, i })), ...(onAdd ? [{ key: 'add', a: undefined, i: accounts.length }] : [])]
            .filter(({ i }) => i >= current - 1 && i <= current + MAX_BEHIND + 1)
            .reverse()
            .map(({ key, a, i }) => (
              <StackCard
                key={key}
                i={i}
                position={position}
                width={width}
                height={height}
                isFront={i === current}
                onPress={a ? () => onPressCard(a) : onAdd!}
                onLongPress={a && onLongPressCard ? () => onLongPressCard(a) : undefined}
                label={a ? undefined : 'Add card'}
              >
                {a ? <AccountCard account={a} width={width} /> : <AddTile width={width} height={height} />}
              </StackCard>
            ))}
        </Animated.View>
      </GestureDetector>
      {n > 1 ? <Dots count={n} current={current} position={position} onSelect={settle} /> : null}
    </View>
  );
}

function StackCard({
  children,
  label,
  i,
  position,
  width,
  height,
  isFront,
  onPress,
  onLongPress,
}: {
  children: ReactNode;
  /** Accessibility label for a tile that isn't a card (the card labels itself). */
  label?: string;
  i: number;
  position: SharedValue<number>;
  width: number;
  height: number;
  isFront: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors } = useTheme();

  const style = useAnimatedStyle(() => {
    const rel = i - position.get();
    if (rel < 0) {
      // Swiped away to the left (or coming back from the left).
      return {
        opacity: interpolate(rel, [-1.2, -1, 0], [0, 1, 1], Extrapolation.CLAMP),
        transform: [
          { translateX: rel * (width + 48) },
          { translateY: 0 },
          { rotateZ: `${rel * 7}deg` },
          { scale: 1 },
        ],
      };
    }
    const scale = 1 - Math.min(rel, MAX_BEHIND + 1) * SCALE_STEP;
    // Shift down so the scaled card's bottom edge peeks out by PEEK per level.
    const translateY = Math.min(rel, MAX_BEHIND + 1) * (PEEK + (height * SCALE_STEP) / 2);
    return {
      opacity: interpolate(rel, [MAX_BEHIND, MAX_BEHIND + 0.8], [1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: 0 }, { translateY }, { rotateZ: '0deg' }, { scale }],
    };
  });

  const dimStyle = useAnimatedStyle(() => {
    const rel = Math.max(0, i - position.get());
    return { opacity: interpolate(rel, [0, 1, 2], [0, 0.28, 0.45], Extrapolation.CLAMP) };
  });

  return (
    <Animated.View
      style={[styles.abs, { width, height, borderRadius: 20 }, shadow(colors, 2), style]}
      pointerEvents={isFront ? 'auto' : 'none'}
      accessibilityElementsHidden={!isFront}
      importantForAccessibility={isFront ? 'auto' : 'no-hide-descendants'}
    >
      <PressableScale
        onPress={onPress}
        onLongPress={onLongPress}
        scaleTo={0.98}
        hapticFeedback="light"
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={label ? undefined : onLongPress ? 'Opens card details. Long-press to add a transaction.' : 'Opens card details'}
      >
        {children}
      </PressableScale>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.dim, { backgroundColor: colors.black, borderRadius: 20 }, dimStyle]} />
    </Animated.View>
  );
}

function AddTile({ width, height }: { width: number; height: number }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.add, { width, height, backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={[styles.addIcon, { backgroundColor: colors.accentSoft }]}>
        <Icon name="add" size={26} color={colors.accent} />
      </View>
      <AppText variant="bodyStrong">Add card</AppText>
      <AppText variant="caption" tone="subtle">
        Bank, e-wallet or cash
      </AppText>
    </View>
  );
}

function Dots({
  count,
  current,
  position,
  onSelect,
}: {
  count: number;
  current: number;
  position: SharedValue<number>;
  onSelect: (index: number) => void;
}) {
  return (
    <View
      style={styles.dots}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Card stack"
      accessibilityHint="Swipe up or down to switch cards"
      accessibilityValue={{ min: 1, max: count, now: current + 1, text: `${current + 1} of ${count}` }}
      accessibilityActions={[
        { name: 'increment', label: 'Next card' },
        { name: 'decrement', label: 'Previous card' },
      ]}
      onAccessibilityAction={(e) => {
        const delta = e.nativeEvent.actionName === 'increment' ? 1 : e.nativeEvent.actionName === 'decrement' ? -1 : 0;
        if (delta === 0) return;
        onSelect(Math.max(0, Math.min(count - 1, current + delta)));
      }}
    >
      {Array.from({ length: count }, (_, i) => (
        <Dot key={i} i={i} position={position} />
      ))}
    </View>
  );
}

function Dot({ i, position }: { i: number; position: SharedValue<number> }) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => {
    const d = Math.min(1, Math.abs(i - position.get()));
    return {
      width: interpolate(d, [0, 1], [22, 7]),
      opacity: interpolate(d, [0, 1], [1, 0.35]),
    };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: colors.accent }, style]} />;
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', top: 0, left: 0 },
  dim: {},
  add: { borderRadius: 20, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  addIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: spacing.xs, minHeight: 24 },
  dot: { height: 7, borderRadius: radius.pill },
});
