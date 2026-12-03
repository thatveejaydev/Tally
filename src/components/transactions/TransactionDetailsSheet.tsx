import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { FEE_CATEGORY_ID } from '../../constants/categories';
import { spacing } from '../../constants/theme';
import { useAccountLabel } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { formatLongDate, formatTime, parseBillingDay } from '../../lib/dates';
import { isAdjustmentCategory, monthLabel } from '../../lib/interest';
import { isLoanPrincipal } from '../../lib/loans';
import { useLoansStore } from '../../store/loansStore';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Transaction } from '../../types/models';
import { CategoryIcon } from '../CategoryIcon';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { duplicateTransaction, editTransaction, requestDeleteTransaction } from './transactionNav';

const TYPE_LABEL = { expense: 'Expense', income: 'Income', transfer: 'Transfer' } as const;

const stamp = (iso: string) => format(parseISO(iso), 'MMM d, yyyy · h:mm a');

/** Global host for the transaction details sheet (mounted once in the root layout). */
export function TransactionDetailsHost() {
  const details = useUIStore((s) => s.transactionDetails);
  const show = useUIStore((s) => s.showTransactionDetails);
  // Live: edits made elsewhere show up, and a deleted transaction closes the sheet.
  const tx = useTransactionsStore((s) => (details ? s.transactions.find((t) => t.id === details.id) : undefined));

  useEffect(() => {
    if (details && !tx) show(null);
  }, [details, tx, show]);

  // Keep the last transaction on screen while the sheet animates closed.
  const [shown, setShown] = useState<{ tx: Transaction; perspectiveAccountId?: string } | null>(null);
  if (tx && (shown?.tx !== tx || shown.perspectiveAccountId !== details?.perspectiveAccountId)) {
    setShown({ tx, perspectiveAccountId: details?.perspectiveAccountId });
  }

  if (!shown) return null;
  return (
    <TransactionDetailsSheet
      visible={!!tx}
      tx={shown.tx}
      perspectiveAccountId={shown.perspectiveAccountId}
      onClose={() => show(null)}
    />
  );
}

function TransactionDetailsSheet({
  visible,
  tx,
  perspectiveAccountId,
  onClose,
}: {
  visible: boolean;
  tx: Transaction;
  perspectiveAccountId?: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const money = useMoney();
  const appCurrency = useSettingsStore((s) => s.currency);
  const category = useCategoriesStore((s) => (tx.categoryId ? s.categories.find((c) => c.id === tx.categoryId) : undefined));
  const parentName = useCategoriesStore((s) => (category?.parentId ? s.categories.find((c) => c.id === category.parentId)?.name : undefined));
  const subscription = useSubscriptionsStore((s) =>
    tx.subscriptionId ? s.subscriptions.find((sub) => sub.id === tx.subscriptionId) : undefined,
  );
  const loan = useLoansStore((s) => (tx.loanId ? s.loans.find((l) => l.id === tx.loanId) : undefined));
  const loanEntry = isLoanPrincipal(tx);
  const isTransfer = tx.type === 'transfer';
  const fromLabel = useAccountLabel(tx.accountId, 'Deleted account');
  const toLabel = useAccountLabel(tx.toAccountId, 'Deleted account');
  const fee = tx.transferFee ?? 0;
  const feeCategoryName = useCategoriesStore((s) => s.categories.find((c) => c.id === FEE_CATEGORY_ID)?.name ?? 'Fees');
  const note = tx.note?.trim();

  const title = category?.name ?? (isTransfer ? 'Transfer' : 'Uncategorized');
  const amountColor = tx.type === 'expense' ? colors.expense : tx.type === 'income' ? colors.income : colors.transfer;
  const amountText =
    tx.type === 'expense' ? `−${money(tx.amount)}` : tx.type === 'income' ? `+${money(tx.amount)}` : money(tx.amount);

  // Subscription priced in another currency: show the provider's price and the rate the card charged.
  const subCurrency = subscription?.currency;
  const foreignPrice =
    subCurrency && subCurrency !== appCurrency && tx.subscriptionPrice !== undefined && tx.subscriptionPrice > 0
      ? tx.subscriptionPrice
      : undefined;
  const perspectiveEffect =
    isTransfer && perspectiveAccountId && (tx.accountId === perspectiveAccountId || tx.toAccountId === perspectiveAccountId)
      ? transactionEffectOnAccount(tx, perspectiveAccountId)
      : undefined;

  /** Close first so the sheet isn't left behind the next screen. */
  const then = (action: () => void) => () => {
    onClose();
    action();
  };

  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <View style={styles.hero}>
        {isTransfer ? (
          <View style={[styles.transferIcon, { backgroundColor: colors.transferSoft }]}>
            <Icon name="swap-horizontal" size={22} color={colors.transfer} />
          </View>
        ) : (
          <CategoryIcon icon={category?.icon ?? 'help'} color={category?.color ?? colors.textSubtle} />
        )}
        <View style={styles.heroText}>
          <AppText variant="title" color={amountColor} tabular numberOfLines={1} adjustsFontSizeToFit>
            {amountText}
          </AppText>
          <AppText variant="caption" tone="muted">
            {TYPE_LABEL[tx.type]}
          </AppText>
        </View>
      </View>

      <View style={[styles.rows, { borderColor: colors.separator }]}>
        {isTransfer ? (
          <>
            <Row label="From" value={fromLabel} />
            <Row label="To" value={toLabel} />
            {fee > 0 ? <Row label="Fee" value={money(fee)} /> : null}
            {fee > 0 ? <Row label="Total deducted" value={money(tx.amount + fee)} /> : null}
            {perspectiveEffect !== undefined ? (
              <Row label="This card" value={money(perspectiveEffect, { signed: true })} />
            ) : null}
            {category ? <Row label="Category" value={category.name} /> : null}
          </>
        ) : (
          <>
            <Row label="Account" value={fromLabel} />
            <Row label="Category" value={category ? (parentName ? `${parentName} › ${category.name}` : category.name) : 'Uncategorized'} />
            {tx.type === 'expense' && fee > 0 ? <Row label="Fee" value={`${money(fee)} · ${feeCategoryName}`} /> : null}
            {tx.type === 'expense' && fee > 0 ? <Row label="Total deducted" value={money(tx.amount + fee)} /> : null}
          </>
        )}
        {tx.interestMonth ? <Row label="Interest for" value={monthLabel(tx.interestMonth)} /> : null}
        {tx.loanId ? (
          <Row
            label="Loan"
            value={loan ? `${tx.type === 'expense' ? 'To' : 'From'} ${loan.person}` : 'Deleted loan'}
            hint="Opens the loan"
            onPress={loan ? then(() => router.navigate({ pathname: '/loan/[id]', params: { id: loan.id } })) : undefined}
          />
        ) : null}
        {tx.subscriptionId ? (
          <Row
            label="Subscription"
            value={subscription?.name ?? 'Deleted subscription'}
            onPress={
              subscription
                ? then(() => router.navigate({ pathname: '/subscription/[id]', params: { id: subscription.id } }))
                : undefined
            }
          />
        ) : null}
        {tx.subscriptionChargeDate ? (
          <Row label="Billing date" value={format(parseBillingDay(tx.subscriptionChargeDate), 'MMM d, yyyy')} />
        ) : null}
        {foreignPrice !== undefined && subCurrency ? (
          <>
            <Row label="Price" value={money(foreignPrice, { currency: subCurrency })} />
            <Row
              label="Rate"
              value={`${money(Math.round((tx.amount / foreignPrice) * 100))} per ${money(100, { currency: subCurrency })}`}
            />
          </>
        ) : null}
        {note ? <Row label="Note" value={note} multiline /> : null}
        <Row label="Date" value={`${formatLongDate(tx.date)} · ${formatTime(tx.date)}`} />
        {/* Only when it differs from the transaction date (e.g. yesterday's purchase logged today);
            the date defaults to when the form opened, so allow a few minutes of slack. */}
        {Math.abs(Date.parse(tx.createdAt) - Date.parse(tx.date)) > 10 * 60_000 ? <Row label="Recorded" value={stamp(tx.createdAt)} subtle /> : null}
        {tx.updatedAt !== tx.createdAt ? <Row label="Last edited" value={stamp(tx.updatedAt)} subtle /> : null}
      </View>

      {loanEntry ? (
        <AppText variant="caption" tone="muted">
          {tx.type === 'expense'
            ? 'Money lent: it left this card but is still yours, so it isn’t counted as spending.'
            : 'A loan repayment: your own money coming back, so it isn’t counted as income.'}
        </AppText>
      ) : null}
      {isAdjustmentCategory(tx.categoryId) ? (
        <AppText variant="caption" tone="muted">
          A balance adjustment: recorded to bring this card in line with your actual balance.
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button label="Edit" icon="material:edit" onPress={then(() => editTransaction(tx))} style={styles.action} smallLabel />
        {loanEntry ? null : <Button
          label="Duplicate"
          icon="copy-outline"
          variant="secondary"
          onPress={then(() => duplicateTransaction(tx))}
          style={styles.action}
          smallLabel
        />}
        <Button
          label="Delete"
          icon="trash-outline"
          variant="dangerGhost"
          onPress={then(() => requestDeleteTransaction(tx))}
          style={styles.action}
          smallLabel
        />
      </View>
    </BottomSheet>
  );
}

function Row({
  label,
  value,
  multiline,
  subtle,
  onPress,
  hint = 'Opens the subscription',
}: {
  label: string;
  value: string;
  multiline?: boolean;
  subtle?: boolean;
  onPress?: () => void;
  hint?: string;
}) {
  const { colors } = useTheme();
  const content: ReactNode = (
    <>
      <AppText variant="caption" tone="muted" style={styles.label}>
        {label}
      </AppText>
      <AppText
        variant={subtle ? 'caption' : 'body'}
        tone={subtle ? 'muted' : undefined}
        style={styles.value}
        numberOfLines={multiline ? undefined : 2}
      >
        {value}
      </AppText>
      {onPress ? <Icon name="chevron-forward" size={16} color={colors.textSubtle} /> : null}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hero: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroText: { flex: 1, gap: 2 },
  transferIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md, minHeight: 24 },
  label: { width: 110, paddingTop: 2 },
  value: { flex: 1, textAlign: 'right' },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  action: { flex: 1 },
});
