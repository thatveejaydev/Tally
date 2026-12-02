import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
// Gesture-aware: scrolling inside a sheet doesn't drag the sheet closed.
import { ScrollView as SheetScrollView } from 'react-native-gesture-handler';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { parseISO } from 'date-fns';
import { AmountInput } from '../AmountInput';
import { AccountPicker } from '../AccountPicker';
import { CategoryGrid } from '../CategoryGrid';
import { DateField } from '../DateField';
import { StickyFooter } from '../StickyFooter';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { PressableScale } from '../ui/PressableScale';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ModalHeader } from '../ui/ModalHeader';
import { SegmentedControl } from '../ui/SegmentedControl';
import { TextField } from '../ui/TextField';
import { FEE_CATEGORY_ID, isSystemCategory } from '../../constants/categories';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { format, isFutureDay, isSameDay, parseBillingDay, withTimeOf, yesterdayAtNow } from '../../lib/dates';
import { flushStorage } from '../../lib/storage';
import { haptic } from '../../lib/haptics';
import { isLoanPrincipal } from '../../lib/loans';
import { centavosToInput, currencySymbol, parseToCentavos } from '../../lib/money';
import { isSpendable } from '../../lib/pockets';
import { reopenPaymentWithUndo } from '../../lib/subscriptionActions';
import { deleteTransactionWithUndo } from '../../lib/transactionActions';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useLoansStore } from '../../store/loansStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account, Transaction, TransactionType } from '../../types/models';

export const NOTE_MAX = 200;
/** About the modal dismiss animation (Android fade_from_bottom ~210 ms). */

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
  /** New transaction prefilled from this one (Duplicate), dated now. Links aren't copied. */
  template?: Transaction;
}

type Sheet = 'category' | 'date' | 'reopen' | null;

/**
 * `explicit` (e.g. "Add" from a card's screen) wins as-is. Remembered defaults and the
 * fallback skip set-aside pockets, so savings never get picked without the user choosing them.
 */
function pickDefaultAccount(active: Account[], explicit: string | undefined, remembered: (string | null | undefined)[]): string | undefined {
  if (explicit && active.some((a) => a.id === explicit)) return explicit;
  const spendable = active.filter(isSpendable);
  for (const id of remembered) if (id && spendable.some((a) => a.id === id)) return id;
  return (spendable[0] ?? active[0])?.id;
}

/** Categories shown inline; the rest sit behind "More". */
const QUICK_CATEGORIES = 7;

/** Spendable accounts first, then set-aside pockets (each group keeps its order). */
function spendableFirst(list: Account[]): Account[] {
  return [...list.filter(isSpendable), ...list.filter((a) => !isSpendable(a))];
}

type DayChoice = 'today' | 'yesterday' | 'other';

/** A picked day that isn't today/yesterday: "Nov 24", or "Nov 24, 2025" for other years. */
function otherDayLabel(d: Date): string {
  return d.getFullYear() === new Date().getFullYear() ? format(d, 'MMM d') : format(d, 'MMM d, yyyy');
}

/**
 * Add / edit a transaction. Layout: type switch, a boxed amount, one details card (account,
 * category, date — each opens a sheet), an optional fee for expenses and transfers, and a note row.
 */
export function TransactionForm({ existing, template, initialAccountId, initialToAccountId, initialType, reopenOnMount }: Props) {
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
  // Lending or a repayment of a loan: its type and category are what make it part of the loan.
  const loanEntry = existing !== undefined && isLoanPrincipal(existing);
  const loanPerson = useLoansStore((s) => (loanEntry ? s.loans.find((l) => l.id === existing?.loanId)?.person : undefined));

  // Edit loads `existing`; Duplicate seeds the same fields from `template` (except the date).
  const seed = existing ?? template;
  const [type, setType] = useState<TransactionType>(seed?.type ?? initialType ?? 'expense');
  const [amount, setAmount] = useState(seed ? centavosToInput(seed.amount) : '');
  const [accountId, setAccountId] = useState<string | undefined>(() => {
    if (existing) return existing.accountId;
    const s = useSettingsStore.getState();
    return pickDefaultAccount(active, template?.accountId ?? initialAccountId, [s.defaultAccountId, s.lastUsedAccountId]);
  });
  const [toAccountId, setToAccountId] = useState<string | undefined>(() => {
    if (existing) return existing.toAccountId;
    if (template?.type === 'transfer') {
      const to = template.toAccountId;
      if (to && to !== accountId && active.some((a) => a.id === to)) return to;
      return active.find((a) => a.id !== accountId)?.id;
    }
    // Opened straight into Transfer (widget/shortcut): preselect a different "To" account.
    if (initialType !== 'transfer') return undefined;
    if (initialToAccountId && initialToAccountId !== accountId && active.some((a) => a.id === initialToAccountId)) return initialToAccountId;
    return active.find((a) => a.id !== accountId)?.id;
  });
  const [fee, setFee] = useState(seed?.transferFee ? centavosToInput(seed.transferFee) : '');
  const [feeOpen, setFeeOpen] = useState(!!seed?.transferFee);
  const currency = useSettingsStore((s) => s.currency);
  const [categoryId, setCategoryId] = useState<string | undefined>(() => {
    if (!seed || seed.type === 'transfer') return undefined;
    // A duplicate never copies a system category (adjustments and loans aren't offered for new entries).
    if (!existing && isSystemCategory(seed.categoryId)) return undefined;
    return seed.categoryId;
  });
  const [date, setDate] = useState<Date>(() => (existing ? parseISO(existing.date) : new Date()));
  const [note, setNote] = useState(seed?.note ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [sheet, setSheet] = useState<Sheet>(reopenOnMount && subscription ? 'reopen' : null);
  const [billingDate, setBillingDate] = useState(() =>
    existing ? (existing.subscriptionChargeDate ? parseBillingDay(existing.subscriptionChargeDate) : parseISO(existing.date)) : new Date(),
  );
  const [reopenError, setReopenError] = useState(false);
  const [iosDate, setIosDate] = useState(date);
  const amountRef = useRef<ComponentRef<typeof TextInput>>(null);

  // A widget or shortcut tap while this form is open changes the route params: follow the new
  // intent (type and any account it names) and keep everything else the user entered.
  const [routeIntent, setRouteIntent] = useState({ initialType, initialAccountId, initialToAccountId });
  if (
    !existing &&
    (routeIntent.initialType !== initialType ||
      routeIntent.initialAccountId !== initialAccountId ||
      routeIntent.initialToAccountId !== initialToAccountId)
  ) {
    setRouteIntent({ initialType, initialAccountId, initialToAccountId });
    const nextFrom = initialAccountId && active.some((a) => a.id === initialAccountId) ? initialAccountId : accountId;
    if (nextFrom !== accountId) setAccountId(nextFrom);
    if (initialType && initialType !== type) {
      setType(initialType);
      setCategoryId(undefined);
      if (initialType === 'income') {
        setFee('');
        setFeeOpen(false);
      }
    }
    // The type this form is switching to (the old `type` is still in scope this render).
    if ((initialType ?? type) === 'transfer') {
      const to = initialToAccountId && initialToAccountId !== nextFrom && active.some((a) => a.id === initialToAccountId)
        ? initialToAccountId
        : toAccountId && toAccountId !== nextFrom ? toAccountId : active.find((a) => a.id !== nextFrom)?.id;
      if (to !== toAccountId) setToAccountId(to);
    }
  }

  // A transfer opened with one card, then a second one was added: it becomes the "To" card.
  if (!existing && type === 'transfer' && accountId !== undefined && toAccountId === undefined && active.length > 1) {
    const to = active.find((a) => a.id !== accountId)?.id;
    if (to) setToAccountId(to);
  }

  // Opened with no cards, then one was added from the picker: select it.
  if (!existing && accountId === undefined && active.length > 0) {
    const s = useSettingsStore.getState();
    const first = pickDefaultAccount(active, initialAccountId, [s.defaultAccountId, s.lastUsedAccountId]);
    if (first) {
      setAccountId(first);
      if (type === 'transfer' && toAccountId === undefined) {
        const to = active.find((a) => a.id !== first)?.id;
        if (to) setToAccountId(to);
      }
    }
  }

  const typeColor = type === 'expense' ? colors.expense : type === 'income' ? colors.income : colors.transfer;
  const typeSoft = type === 'expense' ? colors.expenseSoft : colors.transferSoft;
  const isTransfer = type === 'transfer';
  const hasFeeField = type !== 'income';
  const feeCategoryName = categories.find((c) => c.id === FEE_CATEGORY_ID)?.name ?? 'Fees';

  // Accounts selectable here: active ones, plus any archived account this transaction already uses.
  const selectable = useMemo(() => {
    const keep = new Set([existing?.accountId, existing?.toAccountId].filter(Boolean));
    return all.filter((a) => !a.archived || keep.has(a.id));
  }, [all, existing]);
  const toOptions = useMemo(() => selectable.filter((a) => a.id !== accountId), [selectable, accountId]);
  const typeCategories = useMemo(
    () =>
      loanEntry
        ? categories.filter((c) => c.id === existing?.categoryId)
        : categories.filter(
            (c) => c.type === (type === 'income' ? 'income' : 'expense') && (!isSystemCategory(c.id) || c.id === existing?.categoryId),
          ),
    [categories, type, existing?.categoryId, loanEntry],
  );

  // The first categories in the user's own order (Manage categories). The picked one always stays visible.
  const hasMoreCategories = typeCategories.length > QUICK_CATEGORIES + 1;
  const quickCategories = useMemo(() => {
    if (!hasMoreCategories) return typeCategories;
    const top = typeCategories.slice(0, QUICK_CATEGORIES);
    const picked = typeCategories.find((c) => c.id === categoryId);
    if (picked && !top.includes(picked)) top[top.length - 1] = picked;
    return top;
  }, [typeCategories, categoryId, hasMoreCategories]);
  const fromOptions = useMemo(() => (type === 'expense' ? spendableFirst(selectable) : selectable), [type, selectable]);

  const changeType = (t: TransactionType) => {
    if (t === type) return;
    // A subscription payment must stay an expense: as income or a transfer it would lose its
    // link while the charge stays marked paid. Reopening the charge is the explicit way out.
    if (subscription) {
      Alert.alert(
        `This is a ${subscription.name} payment`,
        'It can only be an expense. To record it differently, reopen the charge first (this removes the payment), then add a new transaction.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reopen charge…', onPress: remove },
        ],
      );
      return;
    }
    if (loanEntry) {
      const lending = existing?.type === 'expense';
      Alert.alert(
        lending ? `This is money lent to ${loanPerson ?? 'someone'}` : `This is a repayment from ${loanPerson ?? 'someone'}`,
        `It stays ${lending ? 'an expense' : 'income'} so the loan adds up. To record it differently, delete it and add it again from the loan.`,
      );
      return;
    }
    setType(t);
    // Reset incompatible fields.
    setCategoryId(undefined);
    if (t === 'transfer') {
      if (!toAccountId || toAccountId === accountId) setToAccountId(selectable.find((a) => a.id !== accountId)?.id);
    } else if (t === 'income') {
      // Expenses and transfers both take a fee, so it's kept when switching between them.
      setFee('');
      setFeeOpen(false);
    }
  };

  const changeFrom = (id: string) => {
    setAccountId(id);
    if (id === toAccountId) setToAccountId(selectable.find((a) => a.id !== id)?.id);
  };


  const swapAccounts = () => {
    if (!accountId || !toAccountId) return;
    setAccountId(toAccountId);
    setToAccountId(accountId);
    haptic.selection();
  };

  const removeFee = () => {
    setFee('');
    setFeeOpen(false);
  };

  const dayChoice: DayChoice = isSameDay(date, new Date()) ? 'today' : isSameDay(date, yesterdayAtNow()) ? 'yesterday' : 'other';
  // Switching days keeps the time of day, so entries still sort within the day.
  const pickDay = (choice: DayChoice) => {
    if (choice === 'today') setDate(withTimeOf(new Date(), date));
    else if (choice === 'yesterday') setDate(withTimeOf(yesterdayAtNow(), date));
    else openDate();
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
  } else if (!categoryId || !typeCategories.some((c) => c.id === categoryId)) {
    categoryError = 'Pick a category';
    errors.push(categoryError);
  }
  if (hasFeeField && feeCentavos === null) {
    feeError = 'Enter a valid fee';
    errors.push(feeError);
  }
  if (note.length > NOTE_MAX) errors.push(`Note must be ${NOTE_MAX} characters or less`);
  const valid = errors.length === 0;

  // ── Negative balance warning (non-blocking) ──
  const totalOut = (amountCentavos ?? 0) + (hasFeeField ? (feeCentavos ?? 0) : 0);
  let negativeWarning: string | null = null;
  if (accountId && type !== 'income' && totalOut > 0) {
    const current = balances[accountId] ?? 0;
    const withoutThis = existing ? current - transactionEffectOnAccount(existing, accountId) : current;
    const after = withoutThis - totalOut;
    const acc = all.find((a) => a.id === accountId);
    if (after < 0 && acc && acc.kind !== 'credit') {
      negativeWarning = `${label(acc)} will go negative (${money(after)}).`;
    }
  }

  // ── Paying from set-aside money (non-blocking) ──
  const fromAccount = all.find((a) => a.id === accountId);
  const setAsideHint = type === 'expense' && fromAccount && !isSpendable(fromAccount)
    ? `${label(fromAccount)} is set-aside money.`
    : null;

  const from = fromAccount;
  const fromName = label(from, 'the source account');

  const save = () => {
    setSubmitted(true);
    if (!valid || !accountId || amountCentavos === null) {
      haptic.error();
      // The amount is the only field off-screen-prone enough to jump to; the rest show inline errors.
      if (amountCentavos === null || amountCentavos <= 0) amountRef.current?.focus();
      return;
    }
    const input = {
      type,
      amount: amountCentavos,
      accountId,
      date: date.toISOString(),
      note,
      ...(isTransfer ? { toAccountId } : { categoryId }),
      ...(hasFeeField ? { transferFee: feeCentavos ?? 0 } : null),
    };
    // Don't remember set-aside pockets as the go-to account.
    if (from && isSpendable(from)) useSettingsStore.getState().update({ lastUsedAccountId: accountId });
    // Record it before confirming: a "saved" toast must never describe a transaction that a
    // killed process could still lose. The write is then flushed to disk right away.
    if (isEdit && existing) updateTransaction(existing.id, input);
    else addTransaction(input);
    void flushStorage();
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


  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader
        title={isEdit ? 'Edit transaction' : template ? 'Duplicate transaction' : 'New transaction'}
        right={
          isEdit ? (
            <IconButton
              icon="trash-outline"
              onPress={remove}
              // Subscription payments open a sheet: reopen the charge, or delete the expense only.
              accessibilityLabel="Delete transaction"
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

        {/* Account(s): mini cards instead of a sheet */}
        <View style={styles.section}>
          <FieldLabel text={isTransfer ? 'From' : type === 'income' ? 'Received in' : 'Paid from'} />
          <View style={styles.bleed}>
            <AccountPicker label={isTransfer ? 'From' : type === 'income' ? 'Received in' : 'Paid from'} accounts={fromOptions} selectedId={accountId} onSelect={changeFrom} color={typeColor} />
          </View>
          {isTransfer ? (
            <>
              <View style={styles.rowBetween}>
                <FieldLabel text="To" />
                <Chip label="Swap" icon="swap-vertical" onPress={swapAccounts} />
              </View>
              <View style={styles.bleed}>
                <AccountPicker label="To" accounts={toOptions} selectedId={toAccountId} onSelect={setToAccountId} color={typeColor} />
              </View>
            </>
          ) : null}
          {toError ? (
            <AppText variant="caption" tone="danger" style={styles.inset}>
              {toError}
            </AppText>
          ) : null}
          {setAsideHint ? (
            <View style={[styles.helper, { backgroundColor: colors.incomeSoft }]}>
              <Icon name="lock-closed-outline" size={16} color={colors.income} />
              <AppText variant="caption" color={colors.income} style={styles.flex}>
                {setAsideHint}
              </AppText>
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

        {/* Category: most-used inline, the full grid behind "More" */}
        {isTransfer ? null : (
          <View style={styles.section}>
            <FieldLabel text="Category" />
            <CategoryGrid
              categories={quickCategories}
              selectedId={categoryId}
              onSelect={setCategoryId}
              onMore={hasMoreCategories ? () => setSheet('category') : undefined}
            />
            {submitted && categoryError ? (
              <AppText variant="caption" tone="danger" style={styles.inset}>
                {categoryError}
              </AppText>
            ) : null}
          </View>
        )}

        {/* Fee (expenses and transfers): deducted on top of the amount, counted under Fees */}
        {hasFeeField ? (
          feeOpen ? (
            <View style={[styles.feeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <FieldLabel text={isTransfer ? 'Transfer fee' : 'Fee'} />
                <PressableScale onPress={removeFee} hitSlop={8} accessibilityRole="button" accessibilityLabel={isTransfer ? 'Remove transfer fee' : 'Remove fee'} style={styles.removeFee}>
                  <Icon name="close" size={14} color={colors.textMuted} />
                  <AppText variant="caption" tone="muted" weight="600">Remove</AppText>
                </PressableScale>
              </View>
              <View style={styles.feeRow}>
                <View style={styles.flex}>
                  <AmountInput value={fee} onChangeText={setFee} error={feeError} placeholder="0.00" accessibilityLabel={isTransfer ? 'Transfer fee' : 'Fee'} />
                </View>
                {FEE_PRESETS.map((p) => (
                  <Chip key={p} squared label={`${currencySymbol(currency)}${p}`} selected={feeCentavos === p * 100} color={typeColor} onPress={() => setFee(String(p))} />
                ))}
              </View>
              <View style={[styles.helper, { backgroundColor: typeSoft }]}>
                <Icon name="information-circle" size={16} color={typeColor} />
                <AppText variant="caption" color={typeColor} style={styles.flex}>
                  {money(totalOut)} will be deducted from {fromName}
                  {(feeCentavos ?? 0) > 0 ? ` (${money(amountCentavos ?? 0)} + ${money(feeCentavos ?? 0)} fee)` : ''}.
                  {(feeCentavos ?? 0) > 0 ? ` The fee counts under ${feeCategoryName}.` : ''}
                </AppText>
              </View>
            </View>
          ) : (
            <View style={styles.feeCollapsed}>
              <Chip label="Add fee" icon="add" onPress={() => setFeeOpen(true)} />
              <View style={styles.noFee}>
                <Icon name="checkmark" size={14} color={colors.income} />
                <AppText variant="caption" color={colors.income} weight="600">{money(0)} fee</AppText>
              </View>
            </View>
          )
        ) : null}

        {/* Date: one tap for today/yesterday; the third segment opens the calendar and shows the picked day. */}
        <View style={styles.section}>
          <FieldLabel text="Date" />
          <SegmentedControl<DayChoice>
            accessibilityLabel={`Date, ${format(date, 'EEEE, MMMM d, yyyy')}`}
            value={dayChoice}
            onChange={pickDay}
            onReselect={pickDay}
            segments={[
              { value: 'today', label: 'Today' },
              { value: 'yesterday', label: 'Yesterday' },
              { value: 'other', label: dayChoice === 'other' ? otherDayLabel(date) : 'Pick date' },
            ]}
          />
          {isFutureDay(date) ? (
            <AppText variant="caption" tone="warning" style={styles.inset}>
              This date is in the future
            </AppText>
          ) : null}
        </View>
        <TextField
          value={note}
          onChangeText={setNote}
          placeholder={isTransfer ? 'Add a note, e.g. Savings top-up' : 'Add a note, e.g. Jollibee with friends'}
          maxLength={NOTE_MAX}
          // Only worth showing once the note gets long.
          counter={note.length >= NOTE_MAX - 40}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          accessibilityLabel="Note, optional"
          left={<Icon name="document-text-outline" size={20} color={colors.textSubtle} />}
        />
      </ScrollView>

      <StickyFooter>
        {submitted && !valid ? (
          <AppText variant="caption" tone="danger" align="center">
            {errors[0]}
          </AppText>
        ) : null}
        <Button
          label={isEdit ? 'Save changes' : `Save ${type}`}
          size="lg"
          color={typeColor}
          // Stays tappable when incomplete: the tap shows what's missing.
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

      <BottomSheet visible={sheet === 'category'} title="Category" onClose={() => setSheet(null)}>
        <SheetScrollView style={styles.categoryList}>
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
        </SheetScrollView>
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
  flex: { flex: 1 },
  content: { paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  section: { gap: spacing.sm },
  inset: { marginLeft: spacing.xs },
  // AccountPicker brings its own side padding, so it runs edge to edge.
  bleed: { marginHorizontal: -spacing.xl },
  fieldLabel: { marginLeft: spacing.xs },
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  categoryList: { maxHeight: 420 },
  incomplete: { opacity: 0.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  feeCard: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  feeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  removeFee: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  feeCollapsed: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  noFee: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});

const FEE_PRESETS = [10, 15, 25];

function FieldLabel({ text }: { text: string }) {
  return (
    <AppText variant="caption" tone="muted" weight="600" style={styles.fieldLabel}>
      {text}
    </AppText>
  );
}
