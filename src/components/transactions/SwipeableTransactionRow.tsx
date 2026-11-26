import { useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated from 'react-native-reanimated';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { confirmDeleteTransaction } from '../../lib/transactionActions';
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

/** Transaction row with swipe-left-to-delete (confirm + Undo toast) and enter/exit animations. */
export function SwipeableTransactionRow({ tx, onPress, perspectiveAccountId }: Props) {
  const { colors } = useTheme();
  const ref = useRef<SwipeableMethods>(null);

  const askDelete = () => {
    haptic.medium();
    confirmDeleteTransaction(tx, { onCancel: () => ref.current?.close() });
  };

  return (
    <Animated.View entering={FADE_IN} exiting={FADE_OUT} layout={LAYOUT}>
      <ReanimatedSwipeable
        ref={ref}
        friction={1.6}
        rightThreshold={56}
        overshootRight={false}
        onSwipeableWillOpen={() => haptic.selection()}
        containerStyle={{ backgroundColor: colors.danger }}
        renderRightActions={() => (
          <Pressable
            onPress={askDelete}
            accessibilityRole="button"
            accessibilityLabel="Delete transaction"
            style={[styles.action, { backgroundColor: colors.danger }]}
          >
            <Icon name="trash" size={20} color={colors.white} />
            <AppText variant="micro" color={colors.white}>
              Delete
            </AppText>
          </Pressable>
        )}
      >
        <TransactionRow tx={tx} onPress={onPress} perspectiveAccountId={perspectiveAccountId} />
      </ReanimatedSwipeable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  action: { width: 88, alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
});
