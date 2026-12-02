import { useCallback, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { dayLabel } from '../../lib/dates';
import { useToday } from '../../hooks/useSubscriptions';
import { groupByDay, type TransactionSection } from '../../lib/selectors';
import type { Transaction } from '../../types/models';
import { AppText } from '../ui/AppText';
import { SwipeableTransactionRow } from './SwipeableTransactionRow';
import { openTransaction } from './transactionNav';

export { openTransaction };

/** Net total for a day section (expenses/fees negative, income positive, transfers neutral). */
export function sectionNet(section: TransactionSection, perspectiveAccountId?: string): number {
  let net = 0;
  for (const tx of section.data) {
    if (perspectiveAccountId) net += transactionEffectOnAccount(tx, perspectiveAccountId);
    else if (tx.type === 'income') net += tx.amount;
    else if (tx.type === 'expense') net -= tx.amount + (tx.transferFee ?? 0);
    else net -= tx.transferFee ?? 0;
  }
  return net;
}

export function SectionHeader({ section, perspectiveAccountId }: { section: TransactionSection; perspectiveAccountId?: string }) {
  const money = useMoney();
  const net = sectionNet(section, perspectiveAccountId);
  return (
    <View style={styles.header}>
      <AppText variant="caption" weight="700" tone="muted" accessibilityRole="header">
        {section.title}
      </AppText>
      {net !== 0 ? (
        <AppText variant="caption" tone="subtle" tabular>
          {money(net, { signed: true })}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * One row of a day section in a SectionList: draws its slice of the rounded card
 * (top corners on the first row, bottom corners on the last) so a day reads as one group.
 */
export function SectionItem({
  tx,
  index,
  count,
  perspectiveAccountId,
}: {
  tx: Transaction;
  index: number;
  count: number;
  perspectiveAccountId?: string;
}) {
  const { colors } = useTheme();
  const onPress = useCallback((t: Transaction) => openTransaction(t, perspectiveAccountId), [perspectiveAccountId]);
  return (
    <View
      style={[
        { backgroundColor: colors.surface, borderColor: colors.border },
        styles.itemWrap,
        index === 0 && styles.first,
        index === count - 1 && styles.last,
      ]}
    >
      {index > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
      <SwipeableTransactionRow tx={tx} onPress={onPress} perspectiveAccountId={perspectiveAccountId} fadeIn={false} />
    </View>
  );
}

interface Props {
  transactions: readonly Transaction[];
  perspectiveAccountId?: string;
}

/**
 * Date-grouped transaction cards for use inside a ScrollView. Renders every row, so only for
 * short, capped lists (e.g. Overview's recent). Long lists: SectionList + SectionHeader/SectionItem.
 */
export function GroupedTransactions({ transactions, perspectiveAccountId }: Props) {
  const { colors } = useTheme();
  const onPress = useCallback((t: Transaction) => openTransaction(t, perspectiveAccountId), [perspectiveAccountId]);
  // "Today" / "Yesterday" headers move on at midnight.
  const today = useToday();
  const sections = useMemo(() => groupByDay(transactions, (iso) => dayLabel(iso, today)), [transactions, today]);
  return (
    <View style={styles.wrap}>
      {sections.map((section) => (
        <View key={section.key}>
          <SectionHeader section={section} perspectiveAccountId={perspectiveAccountId} />
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {section.data.map((tx, i) => (
              <View key={tx.id}>
                {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                <SwipeableTransactionRow tx={tx} onPress={onPress} perspectiveAccountId={perspectiveAccountId} />
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

export const groupedStyles = StyleSheet.create({
  group: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xs,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  itemWrap: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  ...groupedStyles,
});
