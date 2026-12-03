import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { HIT_TARGET, spacing } from '../../constants/theme';
import { useAccountLabel } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { monthLabel } from '../../lib/interest';
import { transactionEffectOnAccount } from '../../lib/balance';
import { formatTime } from '../../lib/dates';
import { useCategoriesStore } from '../../store/categoriesStore';
import type { Category, Transaction } from '../../types/models';
import { CategoryIcon } from '../CategoryIcon';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';

let categoryCache: { categories: Category[]; byId: ReadonlyMap<string, Category> } | null = null;
function categoryMap(categories: Category[]): ReadonlyMap<string, Category> {
  if (categoryCache?.categories !== categories) {
    categoryCache = { categories, byId: new Map(categories.map((c) => [c.id, c])) };
  }
  return categoryCache.byId;
}

interface Props {
  tx: Transaction;
  onPress?: (tx: Transaction) => void;
  /** When shown inside one account's history, sign transfers from that account's point of view. */
  perspectiveAccountId?: string;
}

export const TransactionRow = memo(function TransactionRow({ tx, onPress, perspectiveAccountId }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const isTransfer = tx.type === 'transfer';
  const note = tx.note?.trim();
  const category = useCategoriesStore((s) => (tx.categoryId ? categoryMap(s.categories).get(tx.categoryId) : undefined));
  const parentName = useCategoriesStore((s) => (category?.parentId ? categoryMap(s.categories).get(category.parentId)?.name : undefined));
  const fromLabel = useAccountLabel(
    isTransfer || (!note && !tx.interestMonth) ? tx.accountId : undefined,
    isTransfer ? 'Deleted' : 'Deleted account',
  );
  const toLabel = useAccountLabel(isTransfer ? tx.toAccountId : undefined, 'Deleted');

  const fee = tx.transferFee ?? 0;

  let title: string;
  let subtitle: string;
  if (isTransfer) {
    title = category && tx.categoryId ? category.name : 'Transfer';
    subtitle = `${fromLabel} → ${toLabel}`;
  } else {
    title = category?.name ?? 'Uncategorized';
    subtitle = note
      ? note
      : tx.interestMonth
        ? monthLabel(tx.interestMonth)
        : fromLabel;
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
    amountText = `+${money(tx.amount)}`;
    amountColor = colors.income;
  }

  const hasFee = tx.type !== 'income' && fee > 0;
  const a11y = `${parentName && !isTransfer ? `${parentName}, ` : ''}${title}, ${subtitle}, ${isTransfer ? 'transfer' : tx.type} ${money(tx.amount)}${
    hasFee ? `, fee ${money(fee)}` : ''
  }, ${formatTime(tx.date)}`;

  return (
    <Pressable
      onPress={onPress ? () => onPress(tx) : undefined}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityHint="Shows transaction details"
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
          {parentName && !isTransfer ? (
            <AppText variant="bodyStrong" tone="muted" weight="500">
              {parentName} ›{' '}
            </AppText>
          ) : null}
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
          {isTransfer && fee > 0 ? `fee ${money(fee)}` : hasFee ? `+ ${money(fee)} fee` : formatTime(tx.date)}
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
