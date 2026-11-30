import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import type { Transaction } from '../../types/models';
import { AppText } from '../ui/AppText';
import { Icon, type AppIconName } from '../ui/Icon';
import { TransactionRow } from './TransactionRow';
import { editTransaction, requestDeleteTransaction } from './transactionNav';
import { FADE_IN, FADE_OUT, LAYOUT } from '../../constants/motion';

/** The row currently swiped open; only one at a time. */
let openRow: SwipeableMethods | null = null;

/** Closes whichever row is swiped open (lists call this when a scroll starts). */
export function closeOpenSwipeRow(): void {
  openRow?.close();
  openRow = null;
}

interface Props {
  tx: Transaction;
  onPress: (tx: Transaction) => void;
  perspectiveAccountId?: string;
  /**
   * Animate mount, exit, and layout transitions (default). Virtualized SectionLists turn this
   * off so scrolling and recycling cells never triggers Reanimated layout/exit animations.
   */
  fadeIn?: boolean;
}

/**
 * Tap for details, swipe right to edit, left to delete. Deleting a subscription payment opens the choice:
 * reopen the charge or delete the expense only.
 */
export function SwipeableTransactionRow({ tx, onPress, perspectiveAccountId, fadeIn = true }: Props) {
  const { colors } = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  useEffect(
    () => () => {
      if (openRow && openRow === ref.current) openRow = null;
    },
    [],
  );
  const remove = () => {
    ref.current?.close();
    requestDeleteTransaction(tx);
  };
  const edit = () => {
    // Navigate first so the screen transition isn't competing with the row's close spring;
    // snap the row shut once the edit screen has covered it.
    editTransaction(tx);
    setTimeout(() => ref.current?.reset(), 400);
  };

  const swipeable = (
    <ReanimatedSwipeable
      ref={ref}
      friction={1.6}
      // Require a clearly sideways drag before the row takes the touch, so slightly diagonal
      // scrolls stay with the list.
      dragOffsetFromRight={-24}
      dragOffsetFromLeft={24}
      leftThreshold={56}
      rightThreshold={56}
      overshootLeft={false}
      overshootRight={false}
      // Starting to drag this row shuts any other open row.
      onSwipeableOpenStartDrag={() => {
        if (openRow && openRow !== ref.current) openRow.close();
      }}
      onSwipeableWillOpen={() => {
        haptic.selection();
        if (openRow && openRow !== ref.current) openRow.close();
        openRow = ref.current;
      }}
      onSwipeableClose={() => {
        if (openRow === ref.current) openRow = null;
      }}
      renderLeftActions={(progress) => (
        <SwipeAction
          progress={progress}
          onPress={edit}
          icon="material:edit"
          label="Edit"
          accessibilityLabel="Edit transaction"
          color={colors.income}
          textColor={colors.white}
        />
      )}
      renderRightActions={(progress) => (
        <SwipeAction
          progress={progress}
          onPress={remove}
          icon="trash"
          label="Delete"
          accessibilityLabel="Delete transaction"
          color={colors.danger}
          textColor={colors.white}
        />
      )}
    >
      <TransactionRow tx={tx} onPress={onPress} perspectiveAccountId={perspectiveAccountId} />
    </ReanimatedSwipeable>
  );

  if (!fadeIn) return swipeable;

  return (
    <Animated.View entering={FADE_IN} exiting={FADE_OUT} layout={LAYOUT}>
      {swipeable}
    </Animated.View>
  );
}

/**
 * Hidden while the row is closed: otherwise its colored background sits behind the row and
 * bleeds through the antialiased rounded corners of the card.
 */
function SwipeAction({
  progress,
  onPress,
  icon,
  label,
  accessibilityLabel,
  color,
  textColor,
}: {
  progress: SharedValue<number>;
  onPress: () => void;
  icon: AppIconName;
  label: string;
  accessibilityLabel: string;
  color: string;
  textColor: string;
}) {
  const visible = useAnimatedStyle(() => ({ opacity: progress.value > 0.01 ? 1 : 0 }));
  return (
    <Animated.View style={visible}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[styles.action, { backgroundColor: color }]}
      >
        <Icon name={icon} size={20} color={textColor} />
        <AppText variant="micro" color={textColor}>
          {label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, width: 88, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
});
