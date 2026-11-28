import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { HIT_TARGET, spacing } from '../../constants/theme';
import { useAccountLabeler } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { monthLabel } from '../../lib/interest';
import { transactionEffectOnAccount } from '../../lib/balance';
import { formatTime } from '../../lib/dates';
import { useAccountsStore } from '../../store/accountsStore';
import { useCategoriesStore } from '../../store/categoriesStore';
import type { Transaction } from '../../types/models';
import { CategoryIcon } from '../CategoryIcon';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';

interface Props {
  tx: Transaction;
  onPress?: (tx: Transaction) => void;
  /** When shown inside one account's history, sign transfers from that account's point of view. */
  perspectiveAccountId?: string;
}

export const TransactionRow = memo(function TransactionRow({ tx, onPress, perspectiveAccountId }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const category = useCategoriesStore((s) => (tx.categoryId ? s.categories.find((c) => c.id === tx.categoryId) : undefined));
  const from = useAccountsStore((s) => s.accounts.find((a) => a.id === tx.accountId));
  const to = useAccountsStore((s) => (tx.toAccountId ? s.accounts.find((a) => a.id === tx.toAccountId) : undefined));
  const label = useAccountLabeler();

  const isTransfer = tx.type === 'transfer';
  const fee = tx.transferFee ?? 0;

  let title: string;
  let subtitle: string;
  if (isTransfer) {
    title = category && tx.categoryId ? category.name : 'Transfer';
    subtitle = `${label(from, 'Deleted')} → ${label(to, 'Deleted')}`;
  } else {
    title = category?.name ?? 'Uncategorized';
    subtitle = tx.note?.trim()
      ? tx.note.trim()
      : tx.interestMonth
        ? `${tx.estimated ? 'Estimate · ' : ''}${monthLabel(tx.interestMonth)}`
        : label(from, 'Deleted account');
  }

  let amountText: string;
  let amountColor: string;
  if (isTransfer && perspectiveAccountId) {
    const effect = transactionEffectOnAccount(tx, perspectiveAccountId);
    amountText = money(effect, { signed: true });
    amountColor = effect < 0 ? colors.expense : colors.income;
  } else if (isTransfer) {
    amountText = `⇄ ${money(tx.amount)}`;
    amountColor = colors.text;
  } else if (tx.type === 'expense') {
    amountText = `−${money(tx.amount)}`;
    amountColor = colors.expense;
  } else {
    amountText = `${tx.estimated ? '≈ ' : ''}+${money(tx.amount)}`;
    amountColor = colors.income;
  }

  const a11y = `${title}, ${subtitle}, ${isTransfer ? 'transfer' : tx.type} ${money(tx.amount)}${
    isTransfer && fee > 0 ? `, fee ${money(fee)}` : ''
  }, ${formatTime(tx.date)}`;

  return (
    <Pressable
      onPress={onPress ? () => onPress(tx) : undefined}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint="Opens the transaction to edit"
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}
    >
      {isTransfer ? (
        <View style={[styles.transferIcon, { backgroundColor: colors.transferSoft }]}>
          <Icon name="swap-horizontal" size={20} color={colors.transfer} />
        </View>
      ) : (
        <CategoryIcon icon={category?.icon ?? 'help'} color={category?.color ?? colors.textSubtle} />
      )}
      <View style={styles.middle}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {subtitle}
          {isTransfer && tx.note?.trim() ? ` · ${tx.note.trim()}` : ''}
        </AppText>
      </View>
      <View style={styles.right}>
        <AppText variant="bodyStrong" color={amountColor} tabular numberOfLines={1}>
          {amountText}
        </AppText>
        <AppText variant="caption" tone="subtle" tabular numberOfLines={1}>
          {isTransfer && fee > 0 ? `fee ${money(fee)}` : formatTime(tx.date)}
        </AppText>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: HIT_TARGET + 20,
  },
  transferIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  middle: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '45%' },
});
