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
}

/** Swipe left to delete a transaction or reopen a subscription charge. */
export function SwipeableTransactionRow({ tx, onPress, perspectiveAccountId }: Props) {
  const { colors } = useTheme();
  const ref = useRef<SwipeableMethods>(null);
  const canReopen = useSubscriptionsStore((s) => tx.type === 'expense' && s.subscriptions.some((sub) => sub.id === tx.subscriptionId));

  const remove = () => {
    ref.current?.close();
    if (canReopen) {
      router.push({ pathname: '/transaction/[id]', params: { id: tx.id, action: 'reopen' } });
    } else deleteTransactionWithUndo(tx);
  };

  return (
    <Animated.View entering={FADE_IN} exiting={FADE_OUT} layout={LAYOUT}>
      <ReanimatedSwipeable
        ref={ref}
        friction={1.6}
        rightThreshold={56}
        overshootRight={false}
        onSwipeableWillOpen={() => haptic.selection()}
        renderRightActions={(progress) => (
          <SwipeAction progress={progress} onPress={remove} color={colors.danger} textColor={colors.white} reopen={canReopen} />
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
  reopen,
}: {
  progress: SharedValue<number>;
  onPress: () => void;
  color: string;
  textColor: string;
  reopen: boolean;
}) {
  const visible = useAnimatedStyle(() => ({ opacity: progress.value > 0.01 ? 1 : 0 }));
  return (
    <Animated.View style={visible}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={reopen ? 'Reopen charge' : 'Delete transaction'}
        style={[styles.action, { backgroundColor: color }]}
      >
        <Icon name={reopen ? 'arrow-undo' : 'trash'} size={20} color={textColor} />
        <AppText variant="micro" color={textColor}>
          {reopen ? 'Reopen' : 'Delete'}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { flex: 1, width: 88, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
});
