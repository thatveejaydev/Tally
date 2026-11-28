import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { parseISO } from 'date-fns';
import { AmountInput } from '../AmountInput';
import { AccountCard } from '../cards/AccountCard';
import { CategoryGrid } from '../CategoryGrid';
import { CategoryIcon } from '../CategoryIcon';
import { DateField } from '../DateField';
import { StickyFooter } from '../StickyFooter';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ListRow } from '../ui/ListGroup';
import { ModalHeader } from '../ui/ModalHeader';
import { OptionSheet } from '../ui/OptionSheet';
import { SegmentedControl } from '../ui/SegmentedControl';
import { TextField } from '../ui/TextField';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { format, isFutureDay, isSameDay, withTimeOf, yesterdayAtNow } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { isAdjustmentCategory } from '../../lib/interest';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { reopenPaymentWithUndo } from '../../lib/subscriptionActions';
import { deleteTransactionWithUndo } from '../../lib/transactionActions';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account, Transaction, TransactionType } from '../../types/models';

export const NOTE_MAX = 200;

interface Props {
  /** Existing transaction → edit mode. */
  existing?: Transaction;
  reopenOnMount?: boolean;
  /** Preselect an account (e.g. "Add" from a card's detail screen). */
  initialAccountId?: string;
  /** Preselect a type (e.g. from the home-screen widget). */
  initialType?: TransactionType;
  /** Transfers: preselect the "To" account (e.g. "Move between pockets"). */
  initialToAccountId?: string;
}

type Sheet = 'from' | 'to' | 'category' | 'date' | 'note' | 'reopen' | null;

function pickDefaultAccount(active: Account[], preferred: (string | null | undefined)[]): string | undefined {
  for (const id of preferred) if (id && active.some((a) => a.id === id)) return id;
  return active[0]?.id;
}

/** "Today, Nov 27", "Yesterday, Nov 26", "Mon, Nov 24", or "Nov 24, 2025" for other years. */
function dateLabel(d: Date): string {
  const now = new Date();
  if (isSameDay(d, now)) return `Today, ${format(d, 'MMM d')}`;
  if (isSameDay(d, yesterdayAtNow())) return `Yesterday, ${format(d, 'MMM d')}`;
  return d.getFullYear() === now.getFullYear() ? format(d, 'EEE, MMM d') : format(d, 'MMM d, yyyy');
}

/**
 * Add / edit a transaction. Layout: type switch, a boxed amount, one details card (account,
 * category, date — each opens a sheet), the transfer fee for transfers, and a note row.
 */
export function TransactionForm({ existing, initialAccountId, initialToAccountId, initialType, reopenOnMount }: Props) {
  const { colors, isDark } = useTheme();
  const money = useMoney();
  const { active, all } = useSortedAccounts();
  const balances = useBalances();
  const label = useAccountLabeler();
  const categories = useCategoriesStore((s) => s.categories);
  const addTransaction = useTransactionsStore((s) => s.addTransaction);
  const updateTransaction = useTransactionsStore((s) => s.updateTransaction);
  const subscriptionId = existing?.type === 'expense' ? existing.subscriptionId : undefined;
  const subscription = useSubscriptionsStore((s) => subscriptionId ? s.subscriptions.find((sub) => sub.id === subscriptionId) : undefined);
  const weekStartsOn = useSettingsStore((s) => s.weekStartsOn);
  const isEdit = existing !== undefined;

  const [type, setType] = useState<TransactionType>(existing?.type ?? initialType ?? 'expense');
  const [amount, setAmount] = useState(existing ? centavosToInput(existing.amount) : '');
  const [accountId, setAccountId] = useState<string | undefined>(() => {
    if (existing) return existing.accountId;
    const s = useSettingsStore.getState();
    return pickDefaultAccount(active, [initialAccountId, s.defaultAccountId, s.lastUsedAccountId]);
  });
  const [toAccountId, setToAccountId] = useState<string | undefined>(() => {
    if (existing) return existing.toAccountId;
    // Opened straight into Transfer (widget/shortcut): preselect a different "To" account.
    if (initialType !== 'transfer') return undefined;
    if (initialToAccountId && initialToAccountId !== accountId && active.some((a) => a.id === initialToAccountId)) return initialToAccountId;
    return active.find((a) => a.id !== accountId)?.id;
  });
  const [fee, setFee] = useState(existing?.transferFee ? centavosToInput(existing.transferFee) : '');
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.type !== 'transfer' ? existing?.categoryId : undefined);
  const [date, setDate] = useState<Date>(() => (existing ? parseISO(existing.date) : new Date()));
  const [note, setNote] = useState(existing?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(reopenOnMount && subscription ? 'reopen' : null);
  const [billingDate, setBillingDate] = useState(() => existing ? new Date(existing.subscriptionChargeDate ?? existing.date) : new Date());
  const [reopenError, setReopenError] = useState(false);
  const [iosDate, setIosDate] = useState(date);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);

  const typeColor = type === 'expense' ? colors.expense : type === 'income' ? colors.income : colors.transfer;
  const isTransfer = type === 'transfer';

  // Accounts selectable here: active ones, plus any archived account this transaction already uses.
  const selectable = useMemo(() => {
    const keep = new Set([existing?.accountId, existing?.toAccountId].filter(Boolean));
    return all.filter((a) => !a.archived || keep.has(a.id));
  }, [all, existing]);
  const toOptions = useMemo(() => selectable.filter((a) => a.id !== accountId), [selectable, accountId]);
  const typeCategories = useMemo(
    () =>
      categories.filter(
        (c) => c.type === (type === 'income' ? 'income' : 'expense') && (!isAdjustmentCategory(c.id) || c.id === existing?.categoryId),
      ),
    [categories, type, existing?.categoryId],
  );

  const changeType = (t: TransactionType) => {
    setType(t);
    // Reset incompatible fields.
    setCategoryId(undefined);
    if (t === 'transfer') {
      if (!toAccountId || toAccountId === accountId) setToAccountId(selectable.find((a) => a.id !== accountId)?.id);
    } else {
      setFee('');
    }
  };

  const changeFrom = (id: string) => {
    setAccountId(id);
    if (id === toAccountId) setToAccountId(selectable.find((a) => a.id !== id)?.id);
  };

  const swap = () => {
    if (!accountId || !toAccountId) return;
    haptic.light();
    setAccountId(toAccountId);
    setToAccountId(accountId);
  };

  const openDate = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'date',
        firstDayOfWeek: weekStartsOn,
        onValueChange: (_e, d) => setDate(withTimeOf(d, date)),
      });
    } else {
      setIosDate(date);
      setSheet('date');
    }
  };

  // ── Validation ──
  const amountCentavos = parseToCentavos(amount);
  const feeCentavos = fee === '' ? 0 : parseToCentavos(fee);
  const errors: string[] = [];
  let amountError: string | null = null;
  let toError: string | null = null;
  let feeError: string | null = null;
  let categoryError: string | null = null;
  if (amountCentavos === null || amountCentavos <= 0) {
    errors.push('Enter an amount greater than 0');
    if (submitted || amount !== '') amountError = amount === '' ? 'Amount is required' : 'Amount must be greater than 0';
  }
  if (!accountId || !selectable.some((a) => a.id === accountId)) errors.push(isTransfer ? 'Choose a From account' : 'Choose an account');
  if (isTransfer) {
    if (!toAccountId) errors.push('Choose a To account');
    else if (toAccountId === accountId) {
      toError = 'From and To must be different accounts';
      errors.push(toError);
    }
    if (feeCentavos === null) {
      feeError = 'Enter a valid fee';
      errors.push(feeError);
    }
  } else if (!categoryId || !typeCategories.some((c) => c.id === categoryId)) {
    categoryError = 'Pick a category';
    errors.push(categoryError);
  }
  if (note.length > NOTE_MAX) errors.push(`Note must be ${NOTE_MAX} characters or less`);
  const valid = errors.length === 0;

  // ── Negative balance warning (non-blocking) ──
  const totalOut = (amountCentavos ?? 0) + (isTransfer ? (feeCentavos ?? 0) : 0);
  let negativeWarning: string | null = null;
  if (accountId && type !== 'income' && totalOut > 0) {
    const current = balances[accountId] ?? 0;
    const withoutThis = existing ? current - transactionEffectOnAccount(existing, accountId) : current;
    const after = withoutThis - totalOut;
    const acc = all.find((a) => a.id === accountId);
    if (after < 0 && acc && acc.kind !== 'credit') {
      negativeWarning = `${label(acc)} will go negative (${money(after, { reveal: true })}).`;
    }
  }

  const from = all.find((a) => a.id === accountId);
  const to = all.find((a) => a.id === toAccountId);
  const category = typeCategories.find((c) => c.id === categoryId);
  const fromName = label(from, 'the source account');

  /** Not enough cards to make a transfer: there is nothing to pick as the other side. */
  const needsAnotherCard = isTransfer && toOptions.length === 0;

  const save = () => {
    setSubmitted(true);
    if (!valid || !accountId || amountCentavos === null) {
      haptic.error();
      // Take the user to the first thing that's missing (same order as `errors`).
      if (amountCentavos === null || amountCentavos <= 0) amountRef.current?.focus();
      else if (!accountId || !selectable.some((a) => a.id === accountId)) {
        if (selectable.length > 0) setSheet('from');
      } else if (isTransfer) {
        if (!toAccountId && toOptions.length > 0) setSheet('to');
      } else if (!category) setSheet('category');
      return;
    }
    const input = {
      type,
      amount: amountCentavos,
      accountId,
      date: date.toISOString(),
      note,
      ...(isTransfer ? { toAccountId, transferFee: feeCentavos ?? 0 } : { categoryId }),
    };
    if (isEdit && existing) updateTransaction(existing.id, input);
    else addTransaction(input);
    useSettingsStore.getState().update({ lastUsedAccountId: accountId });
    haptic.success();
    useUIStore.getState().showToast({ message: isEdit ? 'Transaction updated' : 'Transaction saved', tone: 'success' });
    router.back();
  };

  const removeExpense = () => {
    if (!existing) return;
    setSheet(null);
    router.back();
    deleteTransactionWithUndo(existing);
  };

  const remove = () => {
    if (subscription) {
      setReopenError(false);
      setSheet('reopen');
      return;
    }
    removeExpense();
  };

  const changeBillingDate = (value: Date) => {
    setBillingDate(value);
    setReopenError(false);
  };

  const reopen = () => {
    if (!existing || !reopenPaymentWithUndo(existing.id, billingDate)) {
      setReopenError(true);
      return;
    }
    setSheet(null);
    router.back();
  };

  const accountOptions = (list: Account[]) =>
    list.map((a) => ({
      value: a.id,
      label: label(a),
      description: money(balances[a.id] ?? 0, { reveal: true }),
      // Pockets sit indented under their card.
      left: a.parentId ? (
        <View style={styles.pocketLeft}>
          <AccountCard account={a} size="mini" width={42} showBalance={false} />
        </View>
      ) : (
        <AccountCard account={a} size="mini" width={56} showBalance={false} />
      ),
    }));

  const sep = <View style={[styles.sep, { backgroundColor: colors.separator }]} />;
  const noteTrimmed = note.trim();

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader
        title={isEdit ? 'Edit transaction' : 'New transaction'}
        right={
          isEdit ? (
            <IconButton
              icon={subscription ? 'arrow-undo-outline' : 'trash-outline'}
              onPress={remove}
              accessibilityLabel={subscription ? 'Reopen charge' : 'Delete transaction'}
              color={colors.danger}
              background={colors.dangerSoft}
            />
          ) : undefined
        }
      />
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
      >
        <SegmentedControl<TransactionType>
          accessibilityLabel="Transaction type"
          appearance="solid"
          value={type}
          onChange={changeType}
          segments={[
            { value: 'expense', label: 'Expense', color: colors.expense },
            { value: 'income', label: 'Income', color: colors.income },
            { value: 'transfer', label: 'Transfer', color: colors.transfer },
          ]}
        />

        <AmountInput
          variant="large"
          label="Amount"
          ref={amountRef}
          value={amount}
          onChangeText={setAmount}
          autoFocus={!isEdit}
          color={typeColor}
          error={amountError}
          placeholder="0.00"
          accessibilityLabel={`${type} amount`}
        />

        {/* Details */}
        <View style={styles.section}>
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {isTransfer ? (
              <>
                <ListRow icon="arrow-up-circle-outline" iconColor={colors.transfer} label="From" value={label(from, 'Choose')} onPress={() => setSheet('from')} />
                {/* Swap sits on the line between From and To. */}
                <View style={styles.swapLine} pointerEvents="box-none">
                  <View style={[styles.swapRule, { backgroundColor: colors.separator }]} />
                  <IconButton
                    icon="swap-vertical"
                    size={18}
                    onPress={swap}
                    accessibilityLabel="Swap From and To accounts"
                    background={colors.surface}
                    color={colors.transfer}
                    disabled={!accountId || !toAccountId}
                    style={[styles.swapBtn, { borderColor: colors.border }]}
                  />
                </View>
                <ListRow
                  icon="arrow-down-circle-outline"
                  iconColor={colors.transfer}
                  label="To"
                  value={label(to, 'Choose')}
                  onPress={() => setSheet('to')}
                />
              </>
            ) : (
              <>
                <ListRow
                  icon="wallet-outline"
                  label={type === 'income' ? 'Received in' : 'Paid from'}
                  value={label(from, 'Choose')}
                  onPress={() => setSheet('from')}
                />
                {sep}
                <ListRow
                  icon="pricetag-outline"
                  left={category ? <CategoryIcon icon={category.icon} color={category.color} size={30} /> : undefined}
                  label="Category"
                  value={category?.name ?? 'Choose'}
                  onPress={() => setSheet('category')}
                />
              </>
            )}
            {sep}
            <ListRow
              icon="calendar-outline"
              label="Date"
              value={dateLabel(date)}
              hint={isFutureDay(date) ? 'This date is in the future' : undefined}
              onPress={openDate}
            />
          </View>
          {toError || (submitted && categoryError) ? (
            <AppText variant="caption" tone="danger" style={styles.inset}>
              {toError ?? categoryError}
            </AppText>
          ) : null}
          {needsAnotherCard ? (
            <View style={[styles.helper, { backgroundColor: colors.transferSoft }]}>
              <Icon name="information-circle" size={16} color={colors.transfer} />
              <AppText variant="caption" color={colors.transfer} style={styles.flex}>
                You need another card to transfer to.
              </AppText>
              <Button label="Add card" size="sm" onPress={() => router.push('/card/new')} />
            </View>
          ) : null}
          {negativeWarning ? (
            <View style={[styles.helper, { backgroundColor: colors.warningSoft }]}>
              <Icon name="warning" size={16} color={colors.warning} />
              <AppText variant="caption" tone="warning" style={styles.flex}>
                {negativeWarning}
              </AppText>
            </View>
          ) : null}
        </View>

        {/* Transfer fee */}
        {isTransfer ? (
          <View style={styles.section}>
            <AmountInput label="Transfer fee" value={fee} onChangeText={setFee} error={feeError} placeholder="0.00" accessibilityLabel="Transfer fee" />
            <View style={[styles.helper, { backgroundColor: colors.transferSoft }]}>
              <Icon name="information-circle" size={16} color={colors.transfer} />
              <AppText variant="caption" color={colors.transfer} style={styles.flex}>
                {money(totalOut, { reveal: true })} will be deducted from {fromName}
                {(feeCentavos ?? 0) > 0 ? ` (${money(amountCentavos ?? 0, { reveal: true })} + ${money(feeCentavos ?? 0, { reveal: true })} fee)` : ''}.
              </AppText>
            </View>
          </View>
        ) : null}

        {/* Note */}
        <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ListRow
            icon="document-text-outline"
            label={noteTrimmed ? 'Note' : 'Add a note'}
            hint={noteTrimmed || undefined}
            value={noteTrimmed ? undefined : 'Optional'}
            onPress={() => setSheet('note')}
          />
        </View>
        {subscription ? (
          <Button label="Reopen charge" icon="arrow-undo-outline" variant="secondary" onPress={remove} />
        ) : null}
      </ScrollView>

      <StickyFooter>
        {submitted && !valid ? (
          <AppText variant="caption" tone="danger" align="center">
            {errors[0]}
          </AppText>
        ) : null}
        <Button
          label={isEdit ? 'Save changes' : `Save ${type}`}
          icon="checkmark"
          size="lg"
          color={typeColor}
          // Stays tappable when incomplete: the tap shows what's missing and opens it.
          style={valid ? undefined : styles.incomplete}
          onPress={save}
          accessibilityHint={valid ? undefined : errors.join('. ')}
        />
      </StickyFooter>

      <BottomSheet
        visible={sheet === 'reopen' && subscription !== undefined}
        title="Reopen charge"
        message={existing?.subscriptionChargeDate
          ? `Remove this expense and reopen the charge due ${format(billingDate, 'MMM d, yyyy')}?`
          : 'Choose the original billing date. Tally will remove this expense and reopen that charge.'}
        onClose={() => setSheet(null)}
      >
        {!existing?.subscriptionChargeDate && Platform.OS === 'ios' ? (
          <DateTimePicker
            value={billingDate}
            mode="date"
            display="compact"
            themeVariant={isDark ? 'dark' : 'light'}
            onValueChange={(_e, value) => changeBillingDate(value)}
            accessibilityLabel="Original billing date"
          />
        ) : null}
        {!existing?.subscriptionChargeDate && Platform.OS !== 'ios' ? (
          <DateField value={billingDate} onChange={changeBillingDate} mode="upcoming" />
        ) : null}
        {reopenError ? (
          <AppText variant="caption" tone="danger">This charge could not be reopened. Check whether it’s already in the subscription’s history or waiting for confirmation.</AppText>
        ) : null}
        <Button label="Reopen charge" variant="danger" onPress={reopen} />
        <Button label="Delete expense only" variant="secondary" onPress={removeExpense} accessibilityHint="Keeps the subscription schedule as it is" />
      </BottomSheet>

      {/* ── Sheets ── */}
      <OptionSheet
        visible={sheet === 'from'}
        title={isTransfer ? 'From' : type === 'income' ? 'Received in' : 'Paid from'}
        selected={accountId}
        options={accountOptions(selectable)}
        onSelect={(v) => {
          changeFrom(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet
        visible={sheet === 'to'}
        title="To"
        selected={toAccountId}
        options={accountOptions(toOptions)}
        onSelect={(v) => {
          setToAccountId(v);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />

      <BottomSheet visible={sheet === 'category'} title="Category" onClose={() => setSheet(null)}>
        <ScrollView style={styles.categoryList}>
          <CategoryGrid
            categories={typeCategories}
            selectedId={categoryId}
            onSelect={(id) => {
              setCategoryId(id);
              setSheet(null);
            }}
            onManage={() => {
              setSheet(null);
              router.push('/categories');
            }}
          />
        </ScrollView>
      </BottomSheet>

      <BottomSheet visible={sheet === 'note'} title="Note" onClose={() => setSheet(null)}>
        <TextField
          value={note}
          onChangeText={setNote}
          placeholder={isTransfer ? 'e.g. Savings top-up' : 'e.g. Jollibee with friends'}
          multiline
          autoFocus
          maxLength={NOTE_MAX}
          counter
          accessibilityLabel="Note"
        />
        <Button label="Done" onPress={() => setSheet(null)} />
      </BottomSheet>

      {Platform.OS === 'ios' ? (
        <BottomSheet visible={sheet === 'date'} title="Date" onClose={() => setSheet(null)}>
          <DateTimePicker
            value={iosDate}
            mode="date"
            display="inline"
            themeVariant={isDark ? 'dark' : 'light'}
            accentColor={typeColor}
            onValueChange={(_e, d) => setIosDate(d)}
          />
          <Button
            label="Done"
            onPress={() => {
              setDate(withTimeOf(iosDate, date));
              setSheet(null);
            }}
          />
        </BottomSheet>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  pocketLeft: { width: 56, alignItems: 'flex-end' },
  flex: { flex: 1 },
  content: { paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  section: { gap: spacing.sm },
  inset: { marginLeft: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  swapLine: { height: 38, marginVertical: -19, zIndex: 1, alignItems: 'center', justifyContent: 'center' },
  swapRule: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth },
  swapBtn: { position: 'absolute', width: 38, height: 38, borderWidth: StyleSheet.hairlineWidth },
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  categoryList: { maxHeight: 420 },
  incomplete: { opacity: 0.5 },
});
