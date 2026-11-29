import { useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { deleteTransactionWithUndo } from '../../lib/transactionActions';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import type { Transaction } from '../../types/models';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { TransactionRow } from './TransactionRow';
import { FADE_IN, FADE_OUT, LAYOUT } from '../../constants/motion';

interface Props {
  tx: Transaction;
  onPress: (tx: Transaction) => void;
  perspectiveAccountId?: string;
  /**
   * Fade the row in on mount (default). Virtualized lists turn this off: their rows mount
   * while scrolling, so the fade would replay on every row scrolled into view.
   */
  fadeIn?: boolean;
}

/** Swipe left to delete. Subscription payments open the choice: reopen the charge or delete the expense only. */
export function SwipeableTransactionRow({ tx, onPress, perspectiveAccountId, fadeIn = true }: Props) {
  const { colors } = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  const remove = () => {
    ref.current?.close();
    // Read at swipe time, so rows don't subscribe to the subscriptions store just for this.
    const canReopen =
      tx.type === 'expense' &&
      tx.subscriptionId !== undefined &&
      useSubscriptionsStore.getState().subscriptions.some((sub) => sub.id === tx.subscriptionId);
    if (canReopen) {
      router.push({ pathname: '/transaction/[id]', params: { id: tx.id, action: 'reopen' } });
    } else deleteTransactionWithUndo(tx);
  };

  return (
    <Animated.View entering={fadeIn ? FADE_IN : undefined} exiting={FADE_OUT} layout={LAYOUT}>
      <ReanimatedSwipeable
        ref={ref}
        friction={1.6}
        rightThreshold={56}
        overshootRight={false}
        onSwipeableWillOpen={() => haptic.selection()}
        renderRightActions={(progress) => (
          <SwipeAction progress={progress} onPress={remove} color={colors.danger} textColor={colors.white} />
        )}
      >
        <TransactionRow tx={tx} onPress={onPress} perspectiveAccountId={perspectiveAccountId} />
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

/**
 * Hidden while the row is closed: otherwise its red background sits behind the row and
 * bleeds through the antialiased rounded corners of the card.
 */
function SwipeAction({
  progress,
  onPress,
  color,
  textColor,
}: {
  progress: SharedValue<number>;
  onPress: () => void;
  color: string;
  textColor: string;
}) {
  const visible = useAnimatedStyle(() => ({ opacity: progress.value > 0.01 ? 1 : 0 }));
  return (
    <Animated.View style={visible}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Delete transaction"
        style={[styles.action, { backgroundColor: color }]}
      >
        <Icon name="trash" size={20} color={textColor} />
        <AppText variant="micro" color={textColor}>
          Delete
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, width: 88, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
});
