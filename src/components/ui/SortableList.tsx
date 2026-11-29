import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedReaction, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SNAP_SPRING } from '../../constants/motion';
import { HIT_TARGET } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { movePositions, moveItem } from '../../lib/reorder';
import { Icon } from './Icon';

type Positions = Record<string, number>;

function toPositions(ids: readonly string[]): Positions {
  const p: Positions = {};
  ids.forEach((id, i) => {
    p[id] = i;
  });
  return p;
}

interface Props<T extends { id: string }> {
  items: readonly T[];
  /** Row content; the drag handle is added on the right. */
  renderItem: (item: T) => ReactNode;
  /** Called once a drag ends with the new order. */
  onReorder: (orderedIds: string[]) => void;
  /** Lets the parent turn off scrolling while a row is being dragged. */
  onDragChange?: (dragging: boolean) => void;
  /** Spoken name of each item for the handle's accessibility label. */
  itemLabel: (item: T) => string;
  /** Left inset of the hairline separator between rows. */
  separatorInset?: number;
}

/**
 * Fixed-height rows that can be reordered by dragging the handle on the right.
 * Screen reader users get "Move up" / "Move down" actions on the handle instead.
 */
export function SortableList<T extends { id: string }>({ items, renderItem, onReorder, onDragChange, itemLabel, separatorInset = 0 }: Props<T>) {
  const ids = items.map((x) => x.id);
  const idsKey = ids.join('|');
  const positions = useSharedValue<Positions>(toPositions(ids));
  const activeId = useSharedValue<string | null>(null);
  const [height, setHeight] = useState(64);
  const measured = useRef(false);
  const rowHeight = useSharedValue(height);

  useEffect(() => {
    positions.set(toPositions(idsKey.split('|')));
  }, [idsKey, positions]);

  useEffect(() => {
    rowHeight.set(height);
  }, [height, rowHeight]);

  const onRowLayout = (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (h <= 0) return;
    setHeight((prev) => {
      if (!measured.current) {
        measured.current = true;
        return h;
      }
      return Math.max(prev, h);
    });
  };

  const commit = () => {
    const p = positions.get();
    const next = [...ids].sort((a, b) => (p[a] ?? 0) - (p[b] ?? 0));
    if (next.join('|') !== idsKey) onReorder(next);
  };

  const moveBy = (id: string, delta: number) => {
    const from = ids.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= ids.length) return;
    haptic.selection();
    onReorder(moveItem(ids, from, to));
  };

  return (
    <View style={{ height: height * items.length }}>
      {items.map((item, index) => (
        <SortableRow
          key={item.id}
          id={item.id}
          index={index}
          count={items.length}
          positions={positions}
          activeId={activeId}
          rowHeight={rowHeight}
          onLayout={onRowLayout}
          onStart={() => onDragChange?.(true)}
          onEnd={() => {
            onDragChange?.(false);
            commit();
          }}
          onMoveBy={(d) => moveBy(item.id, d)}
          label={itemLabel(item)}
          separatorInset={separatorInset}
        >
          {renderItem(item)}
        </SortableRow>
      ))}
    </View>
  );
}

interface RowProps {
  id: string;
  index: number;
  count: number;
  positions: SharedValue<Positions>;
  activeId: SharedValue<string | null>;
  rowHeight: SharedValue<number>;
  onLayout: (e: LayoutChangeEvent) => void;
  onStart: () => void;
  onEnd: () => void;
  onMoveBy: (delta: number) => void;
  label: string;
  separatorInset: number;
  children: ReactNode;
}

function SortableRow({ id, index, count, positions, activeId, rowHeight, onLayout, onStart, onEnd, onMoveBy, label, separatorInset, children }: RowProps) {
  const { colors } = useTheme();
  const top = useSharedValue(index * rowHeight.get());
  const startTop = useSharedValue(0);

  // Slide into place whenever this row's slot (or the row height) changes, unless it's the one being dragged.
  useAnimatedReaction(
    () => (positions.get()[id] ?? index) * rowHeight.get(),
    (target, prev) => {
      if (activeId.get() === id) return;
      top.set(prev === null ? target : withSpring(target, SNAP_SPRING));
    },
  );

  const pan = usePanGesture({
    enabled: count > 1,
    activeOffsetY: [-2, 2],
    onActivate: () => {
      'worklet';
      activeId.set(id);
      startTop.set(top.get());
      scheduleOnRN(haptic.selection);
      scheduleOnRN(onStart);
    },
    onUpdate: (e) => {
      'worklet';
      const h = rowHeight.get();
      const y = Math.min(Math.max(startTop.get() + e.translationY, 0), (count - 1) * h);
      top.set(y);
      const from = positions.get()[id];
      const to = Math.round(y / h);
      if (from !== undefined && to !== from) {
        positions.set(movePositions(positions.get(), from, to));
        scheduleOnRN(haptic.selection);
      }
    },
    onDeactivate: () => {
      'worklet';
      top.set(withSpring((positions.get()[id] ?? 0) * rowHeight.get(), SNAP_SPRING));
      activeId.set(null);
      scheduleOnRN(onEnd);
    },
  });

  const rowStyle = useAnimatedStyle(() => {
    const active = activeId.get() === id;
    return {
      // A transform, not `top`: moving the row doesn't re-run layout on every drag frame.
      transform: [{ translateY: top.get() }],
      zIndex: active ? 10 : 0,
      // Lift the dragged row off the list.
      elevation: active ? 6 : 0,
      shadowOpacity: active ? 0.18 : 0,
      backgroundColor: active ? colors.surfacePressed : colors.surface,
    };
  });
  const separatorStyle = useAnimatedStyle(() => ({
    opacity: positions.get()[id] === 0 || activeId.get() === id ? 0 : 1,
  }));

  return (
    <Animated.View
      onLayout={onLayout}
      style={[styles.row, rowStyle]}
    >
      <Animated.View style={[styles.sep, { left: separatorInset, backgroundColor: colors.separator }, separatorStyle]} />
      <View style={styles.content}>{children}</View>
      <GestureDetector gesture={pan}>
        <View
          style={styles.handle}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Reorder ${label}`}
          accessibilityHint="Drag up or down to move"
          accessibilityActions={[
            { name: 'increment', label: 'Move down' },
            { name: 'decrement', label: 'Move up' },
          ]}
          onAccessibilityAction={(e) => onMoveBy(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        >
          <Icon name="reorder-three-outline" size={22} color={colors.textSubtle} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 10,
  },
  content: { flex: 1 },
  sep: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  handle: { width: HIT_TARGET + 4, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
});
