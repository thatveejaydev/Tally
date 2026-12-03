import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { parseISO } from 'date-fns';
import { AccountCard, resolveLook } from '../cards/AccountCard';
import { CategorySheet } from '../CategorySheet';
import { DateField } from '../DateField';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Icon, type IconName } from '../ui/Icon';
import { OptionSheet, type SheetOption } from '../ui/OptionSheet';
import { PressableScale } from '../ui/PressableScale';
import { RouteSheet } from '../ui/RouteSheet';
import { SegmentedControl } from '../ui/SegmentedControl';
import { CalcKeypad } from './CalcKeypad';
import { PickerField } from './PickerField';
import { FEE_CATEGORY_ID, isSystemCategory } from '../../constants/categories';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { evaluateExpression, formatExpression, hasPendingOperation, pressKey, type CalcKey } from '../../lib/calculator';
import { format, isFutureDay, parseBillingDay, withTimeOf } from '../../lib/dates';
import { flushStorage } from '../../lib/storage';
import { haptic } from '../../lib/haptics';
import { isLoanPrincipal } from '../../lib/loans';
import { centavosToInput, currencySymbol } from '../../lib/money';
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

type Sheet = 'category' | 'from' | 'to' | 'date' | 'time' | 'reopen' | null;
/** Which value the keypad is typing into. */
type Target = 'amount' | 'fee';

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

/** Spendable accounts first, then set-aside pockets (each group keeps its order). */
function spendableFirst(list: Account[]): Account[] {
  return [...list.filter(isSpendable), ...list.filter((a) => !isSpendable(a))];
}

/**
 * Add / edit a transaction, shown as a bottom sheet. Top to bottom: date and time, type
 * (Expense | Income, with Transfer on the side button), account and category dropdowns, then
 * notes, fee and amount (transfers: amount, fee, notes), a calculator keypad, and Cancel / Save.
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
  const currency = useSettingsStore((s) => s.currency);
  const isEdit = existing !== undefined;
  // Lending or a repayment of a loan: its type and category are what make it part of the loan.
  const loanEntry = existing !== undefined && isLoanPrincipal(existing);
  const loanPerson = useLoansStore((s) => (loanEntry ? s.loans.find((l) => l.id === existing?.loanId)?.person : undefined));

  // Edit loads `existing`; Duplicate seeds the same fields from `template` (except the date).
  const seed = existing ?? template;
  const [type, setType] = useState<TransactionType>(seed?.type ?? initialType ?? 'expense');
  /** The type to return to when Transfer is switched off. */
  const [lastFlowType, setLastFlowType] = useState<'expense' | 'income'>(seed?.type === 'income' ? 'income' : 'expense');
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
  const [target, setTarget] = useState<Target>('amount');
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
  // What the form opened with: closing without saving only asks for confirmation after a change.
  const [initial] = useState(() => ({ type, amount, fee, note, categoryId, accountId, toAccountId, date: date.getTime() }));
  /** Set right before leaving on purpose (save, delete), so that exit isn't questioned. */
  const leaving = useRef(false);
  // "Add new" / "Add card" from a picker: what existed before, so the new one can be selected on return.
  const [awaitingCategory, setAwaitingCategory] = useState<Set<string> | null>(null);
  const [awaitingCard, setAwaitingCard] = useState<{ ids: Set<string>; field: 'from' | 'to' } | null>(null);
  // The keypad steps aside while the keyboard is up for the notes.
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardUp(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardUp(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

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
      if (initialType !== 'transfer') setLastFlowType(initialType);
      setCategoryId(undefined);
      if (initialType === 'income') {
        setFee('');
        setFeeOpen(false);
        setTarget('amount');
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
  const typeSoft = type === 'expense' ? colors.expenseSoft : type === 'income' ? colors.incomeSoft : colors.transferSoft;
  const isTransfer = type === 'transfer';
  const hasFeeField = type !== 'income';
  const feeCategoryName = categories.find((c) => c.id === FEE_CATEGORY_ID)?.name ?? 'Fees';

  // Accounts selectable here: active ones, plus any archived account this transaction already uses.
  const selectable = useMemo(() => {
    const keep = new Set([existing?.accountId, existing?.toAccountId].filter(Boolean));
    return all.filter((a) => !a.archived || keep.has(a.id));
  }, [all, existing]);
  const toOptions = useMemo(() => selectable.filter((a) => a.id !== accountId), [selectable, accountId]);
  const fromOptions = useMemo(() => (type === 'expense' ? spendableFirst(selectable) : selectable), [type, selectable]);
  const typeCategories = useMemo(
    () =>
      loanEntry
        ? categories.filter((c) => c.id === existing?.categoryId)
        : categories.filter(
            (c) => c.type === (type === 'income' ? 'income' : 'expense') && (!isSystemCategory(c.id) || c.id === existing?.categoryId),
          ),
    [categories, type, existing?.categoryId, loanEntry],
  );

  // Back from adding a category or card: select the one just created.
  if (awaitingCategory) {
    const added = typeCategories.find((c) => !awaitingCategory.has(c.id));
    if (added) {
      setAwaitingCategory(null);
      setCategoryId(added.id);
    }
  }
  if (awaitingCard) {
    const added = active.find((a) => !awaitingCard.ids.has(a.id));
    if (added) {
      setAwaitingCard(null);
      if (awaitingCard.field === 'to') {
        if (added.id !== accountId) setToAccountId(added.id);
      } else {
        setAccountId(added.id);
        if (added.id === toAccountId) setToAccountId(active.find((a) => a.id !== added.id)?.id);
      }
    }
  }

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
    if (t !== 'transfer') setLastFlowType(t);
    // Reset incompatible fields.
    setCategoryId(undefined);
    if (t === 'transfer') {
      if (!toAccountId || toAccountId === accountId) setToAccountId(selectable.find((a) => a.id !== accountId)?.id);
    } else if (t === 'income') {
      // Expenses and transfers both take a fee, so it's kept when switching between them.
      setFee('');
      setFeeOpen(false);
      setTarget('amount');
    }
  };

  const toggleTransfer = () => changeType(isTransfer ? lastFlowType : 'transfer');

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

  const openFee = () => {
    Keyboard.dismiss();
    setFeeOpen(true);
    setTarget('fee');
  };

  const removeFee = () => {
    setFee('');
    setFeeOpen(false);
    setTarget('amount');
  };

  const onKey = (key: CalcKey) => {
    if (target === 'fee') setFee((v) => pressKey(v, key));
    else setAmount((v) => pressKey(v, key));
  };

  const focusTarget = (t: Target) => {
    Keyboard.dismiss();
    setTarget(t);
  };

  const openDate = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'date',
        firstDayOfWeek: weekStartsOn,
        // Switching days keeps the time of day, so entries still sort within the day.
        onValueChange: (_e, d) => setDate(withTimeOf(d, date)),
      });
    } else {
      setIosDate(date);
      setSheet('date');
    }
  };

  const openTime = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: date,
        mode: 'time',
        onValueChange: (_e, d) => setDate(withTimeOf(date, d)),
      });
    } else {
      setIosDate(date);
      setSheet('time');
    }
  };

  // ── Validation ──
  const amountCentavos = evaluateExpression(amount);
  const feeCentavos = fee === '' ? 0 : evaluateExpression(fee);
  const errors: string[] = [];
  let amountError: string | null = null;
  let toError: string | null = null;
  let feeError: string | null = null;
  let categoryError: string | null = null;
  if (amountCentavos === null || amountCentavos <= 0) {
    errors.push('Enter an amount greater than 0');
    if (submitted) amountError = amount === '' ? 'Amount is required' : amountCentavos === null ? 'Check the amount' : 'Amount must be greater than 0';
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
  if (hasFeeField && (feeCentavos === null || feeCentavos < 0)) {
    feeError = 'Enter a valid fee';
    errors.push(feeError);
  }
  if (note.length > NOTE_MAX) errors.push(`Note must be ${NOTE_MAX} characters or less`);
  const valid = errors.length === 0;

  // ── Negative balance warning (non-blocking) ──
  const feeValue = hasFeeField && feeCentavos !== null && feeCentavos > 0 ? feeCentavos : 0;
  const totalOut = Math.max(0, amountCentavos ?? 0) + feeValue;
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
  const from = all.find((a) => a.id === accountId);
  const to = all.find((a) => a.id === toAccountId);
  const setAsideHint = type === 'expense' && from && !isSpendable(from) ? `${label(from)} is set-aside money.` : null;
  const category = categories.find((c) => c.id === categoryId);
  const categoryParent = category?.parentId ? categories.find((c) => c.id === category.parentId) : undefined;

  const save = () => {
    // "=" is implied: a pending sum is saved as its result.
    setSubmitted(true);
    if (!valid || !accountId || amountCentavos === null) {
      haptic.error();
      if (amountCentavos === null || amountCentavos <= 0) setTarget('amount');
      else if (feeError) setTarget('fee');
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
    leave();
  };

  const removeExpense = () => {
    if (!existing) return;
    setSheet(null);
    leave();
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
    leave();
  };

  const leave = () => {
    leaving.current = true;
    router.back();
  };

  const dirty =
    type !== initial.type ||
    amount !== initial.amount ||
    fee !== initial.fee ||
    note !== initial.note ||
    categoryId !== initial.categoryId ||
    accountId !== initial.accountId ||
    toAccountId !== initial.toAccountId ||
    date.getTime() !== initial.date;

  // Close the picker before leaving, so it isn't left open over the next screen.
  const addCategory = () => {
    setSheet(null);
    setAwaitingCategory(new Set(categories.map((c) => c.id)));
    router.push({ pathname: '/categories', params: { add: type === 'income' ? 'income' : 'expense' } });
  };
  const addCard = (field: 'from' | 'to') => {
    setSheet(null);
    setAwaitingCard({ ids: new Set(all.map((a) => a.id)), field });
    router.push('/card/new');
  };

  const accountOptions = (list: Account[]): SheetOption<string>[] =>
    list.map((a) => ({
      value: a.id,
      label: label(a),
      description: [money(balances[a.id] ?? 0, { mask: true }), !isSpendable(a) ? 'Set aside' : a.archived ? 'Archived' : null].filter(Boolean).join(' · '),
      left: <AccountCard account={a} size="mini" width={56} showBalance={false} />,
    }));


  // ── Pieces ──

  const accountSwatch = (a: Account | undefined) =>
    a ? <View style={[styles.swatch, { backgroundColor: resolveLook(a).gradient[0] }]} /> : null;

  const notesBox = (
    <View style={[styles.box, styles.notesBox, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Add notes"
        placeholderTextColor={colors.textSubtle}
        maxLength={NOTE_MAX}
        multiline
        textAlignVertical="top"
        onFocus={() => setTarget('amount')}
        accessibilityLabel="Notes, optional"
        style={[styles.notesInput, { color: colors.text }]}
      />
      {note.length >= NOTE_MAX - 40 ? (
        <AppText variant="micro" tone="subtle" align="right">
          {note.length}/{NOTE_MAX}
        </AppText>
      ) : null}
    </View>
  );

  const amountActive = target === 'amount' && !keyboardUp;
  const amountBox = (
    <PressableScale
      onPress={() => focusTarget('amount')}
      scaleTo={1}
      accessibilityRole="button"
      accessibilityLabel={`Amount, ${amountCentavos !== null ? money(amountCentavos) : 'empty'}`}
      style={[
        styles.box,
        styles.amountBox,
        {
          backgroundColor: colors.inputBackground,
          borderColor: amountError ? colors.danger : amountActive && feeOpen ? typeColor : colors.border,
        },
      ]}
    >
      <View style={styles.amountLeft}>
        <AppText variant="caption" tone="muted">
          Amount
        </AppText>
        {hasPendingOperation(amount) && amountCentavos !== null ? (
          <AppText variant="caption" tone="subtle" tabular numberOfLines={1}>
            = {money(amountCentavos)}
          </AppText>
        ) : null}
        {amountError ? (
          <AppText variant="caption" tone="danger" numberOfLines={1}>
            {amountError}
          </AppText>
        ) : null}
      </View>
      <View style={styles.amountRight}>
        <AppText variant="heading" tone="subtle" style={styles.currency}>
          {currencySymbol(currency)}
        </AppText>
        <AppText
          variant="hero"
          tabular
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          maxFontSizeMultiplier={1.2}
          color={amount === '' ? colors.textSubtle : typeColor}
          style={styles.amountText}
        >
          {amount === '' ? '0' : formatExpression(amount)}
        </AppText>
      </View>
      <BackspaceKey
        onPress={() => {
          setTarget('amount');
          setAmount((v) => pressKey(v, 'back'));
        }}
        onClear={() => setAmount('')}
        label="Delete last digit of amount"
      />
    </PressableScale>
  );

  const feeActive = target === 'fee' && !keyboardUp;
  const feeBlock = !hasFeeField ? null : feeOpen ? (
    <View style={styles.feeBlock}>
      <PressableScale
        onPress={() => focusTarget('fee')}
        scaleTo={1}
        accessibilityRole="button"
        accessibilityLabel={`${isTransfer ? 'Transfer fee' : 'Fee'}, ${feeCentavos !== null ? money(feeCentavos) : 'invalid'}`}
        style={[
          styles.box,
          styles.feeBox,
          { backgroundColor: colors.inputBackground, borderColor: feeError && submitted ? colors.danger : feeActive ? typeColor : colors.border },
        ]}
      >
        <Icon name="receipt-outline" size={18} color={colors.textMuted} />
        <AppText variant="bodyStrong" tone="muted" style={styles.flex}>
          {isTransfer ? 'Transfer fee' : 'Fee'}
        </AppText>
        <AppText variant="subheading" tabular numberOfLines={1} color={fee === '' ? colors.textSubtle : colors.text}>
          {currencySymbol(currency)}
          {fee === '' ? '0' : formatExpression(fee)}
        </AppText>
        <BackspaceKey
          size={22}
          onPress={() => {
            setTarget('fee');
            setFee((v) => pressKey(v, 'back'));
          }}
          onClear={() => setFee('')}
          label="Delete last digit of fee"
        />
        <PressableScale onPress={removeFee} hitSlop={10} accessibilityRole="button" accessibilityLabel={isTransfer ? 'Remove transfer fee' : 'Remove fee'} style={styles.feeRemove}>
          <Icon name="close-circle" size={20} color={colors.textSubtle} />
        </PressableScale>
      </PressableScale>
      {feeValue > 0 ? (
        <AppText variant="caption" tone="muted" numberOfLines={2} style={styles.feeNote}>
          {money(totalOut)} total from {label(from, 'the account')} · fee counts under {feeCategoryName}
        </AppText>
      ) : null}
    </View>
  ) : (
    <PressableScale onPress={openFee} hapticFeedback="selection" accessibilityRole="button" accessibilityLabel={isTransfer ? 'Add transfer fee' : 'Add fee'} style={styles.addFee}>
      <Icon name="add-circle-outline" size={18} color={colors.textMuted} />
      <AppText variant="caption" tone="muted" weight="600">
        {isTransfer ? 'Add transfer fee' : 'Add fee'}
      </AppText>
      <AppText variant="caption" tone="subtle">
        optional
      </AppText>
    </PressableScale>
  );

  const hints: { icon: IconName; text: string; color: string }[] = [];
  if (toError) hints.push({ icon: 'alert-circle', text: toError, color: colors.danger });
  if (submitted && categoryError) hints.push({ icon: 'alert-circle', text: categoryError, color: colors.danger });
  if (setAsideHint) hints.push({ icon: 'lock-closed-outline', text: setAsideHint, color: colors.income });
  if (negativeWarning) hints.push({ icon: 'warning', text: negativeWarning, color: colors.warning });
  if (isFutureDay(date)) hints.push({ icon: 'calendar-outline', text: 'This date is in the future', color: colors.warning });

  return (
    <RouteSheet
      accessibilityLabel={isEdit ? 'Edit transaction' : template ? 'Duplicate transaction' : 'New transaction'}
      confirmDiscard={dirty}
      isLeaving={() => leaving.current}
      discardTitle={isEdit ? 'Discard changes?' : 'Discard this transaction?'}
    >
      <View style={styles.top}>
        {/* Date and time */}
        <View style={styles.whenRow}>
          <PressableScale onPress={openDate} hapticFeedback="selection" accessibilityRole="button" accessibilityLabel={`Date, ${format(date, 'EEEE, MMMM d, yyyy')}`} style={styles.when}>
            <Icon name="calendar-outline" size={20} color={typeColor} />
            <AppText variant="subheading">{format(date, 'MMM d, yyyy')}</AppText>
          </PressableScale>
          {isEdit || template ? (
            <AppText variant="caption" tone="subtle">
              {isEdit ? 'Editing' : 'Duplicate'}
            </AppText>
          ) : null}
          <PressableScale onPress={openTime} hapticFeedback="selection" accessibilityRole="button" accessibilityLabel={`Time, ${format(date, 'h:mm a')}`} style={styles.when}>
            <Icon name="time-outline" size={20} color={typeColor} />
            <AppText variant="subheading">{format(date, 'h:mm a')}</AppText>
          </PressableScale>
        </View>

        {/* Type: Expense | Income, Transfer on the side button */}
        <View style={styles.typeRow}>
          {isTransfer ? (
            <PressableScale
              onPress={toggleTransfer}
              hapticFeedback="selection"
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel={`Transfer. Tap to switch back to ${lastFlowType}`}
              style={[styles.transferPill, { backgroundColor: colors.transferSoft, borderColor: colors.transfer }]}
            >
              <AppText variant="bodyStrong" color={colors.transfer}>
                Transfer
              </AppText>
            </PressableScale>
          ) : (
            <View style={styles.flex}>
              <SegmentedControl<TransactionType>
                accessibilityLabel="Transaction type"
                appearance="solid"
                value={type}
                onChange={changeType}
                segments={[
                  { value: 'expense', label: 'Expense', color: colors.expense },
                  { value: 'income', label: 'Income', color: colors.income },
                ]}
              />
            </View>
          )}
          <PressableScale
            onPress={toggleTransfer}
            hapticFeedback="selection"
            scaleTo={0.94}
            accessibilityRole="switch"
            accessibilityState={{ checked: isTransfer }}
            accessibilityLabel="Transfer between accounts"
            style={[
              styles.transferButton,
              isTransfer
                ? { backgroundColor: colors.transfer, borderColor: colors.transfer }
                : { backgroundColor: colors.inputBackground, borderColor: colors.border },
            ]}
          >
            <Icon name="swap-horizontal" size={22} color={isTransfer ? colors.white : colors.textMuted} />
          </PressableScale>
        </View>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Account(s) and category */}
        <View style={styles.pickers}>
          <PickerField
            label={isTransfer ? 'From account' : 'Account'}
            value={from ? label(from) : undefined}
            left={accountSwatch(from)}
            onPress={() => setSheet('from')}
            error={submitted && !from}
          />
          {isTransfer ? (
            <PickerField label="To account" value={to ? label(to) : undefined} left={accountSwatch(to)} onPress={() => setSheet('to')} error={!!toError || (submitted && !to)} />
          ) : (
            <PickerField
              label="Category"
              value={category && typeCategories.includes(category) ? category.name : undefined}
              prefix={categoryParent ? `${categoryParent.name} › ` : undefined}
              left={category ? <Icon name={category.icon} size={20} color={category.color} /> : null}
              onPress={() => setSheet('category')}
              error={submitted && !!categoryError}
            />
          )}
          {isTransfer && from && to ? (
            <PressableScale
              onPress={swapAccounts}
              scaleTo={0.9}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Swap From and To"
              style={[styles.swap, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Icon name="swap-horizontal" size={16} color={colors.textMuted} />
            </PressableScale>
          ) : null}
        </View>

        {hints.map((h) => (
          <View key={h.text} style={styles.hint}>
            <Icon name={h.icon} size={15} color={h.color} />
            <AppText variant="caption" color={h.color} style={styles.flex}>
              {h.text}
            </AppText>
          </View>
        ))}

        {isTransfer ? (
          <>
            {amountBox}
            {feeBlock}
            {notesBox}
          </>
        ) : (
          <>
            {notesBox}
            {feeBlock}
            {amountBox}
          </>
        )}
      </ScrollView>

      <View style={styles.bottom}>
        {keyboardUp ? null : <CalcKeypad onKey={onKey} color={typeColor} soft={typeSoft} contrast={colors.white} />}
        {submitted && !valid ? (
          <AppText variant="caption" tone="danger" align="center">
            {errors[0]}
          </AppText>
        ) : null}
        <View style={styles.footer}>
          <FooterButton icon="close" label="Cancel" color={colors.textMuted} onPress={() => router.back()} />
          {isEdit ? <FooterButton icon="trash-outline" label="Delete" color={colors.danger} onPress={remove} /> : null}
          <FooterButton
            icon="checkmark"
            label={isEdit ? 'Save changes' : 'Save'}
            color={typeColor}
            onPress={save}
            dim={!valid}
            hint={valid ? undefined : errors.join('. ')}
          />
        </View>
      </View>

      {/* ── Sheets ── */}

      <OptionSheet
        visible={sheet === 'from'}
        title={isTransfer ? 'From account' : type === 'income' ? 'Received in' : 'Paid from'}
        options={accountOptions(fromOptions)}
        selected={accountId}
        onSelect={(id) => {
          changeFrom(id);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
        action={{ label: 'Add card', icon: 'add', onPress: () => addCard('from') }}
      />
      <OptionSheet
        visible={sheet === 'to'}
        title="To account"
        options={accountOptions(toOptions)}
        selected={toAccountId}
        onSelect={(id) => {
          setToAccountId(id);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
        action={{ label: 'Add card', icon: 'add', onPress: () => addCard('to') }}
      />
      <CategorySheet
        visible={sheet === 'category'}
        title="Select category"
        categories={typeCategories}
        selected={categoryId}
        onSelect={(id) => {
          if (id) setCategoryId(id);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
        action={loanEntry ? undefined : { label: 'Add new', icon: 'add', onPress: addCategory }}
      />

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

      {Platform.OS === 'ios' ? (
        <BottomSheet visible={sheet === 'date' || sheet === 'time'} title={sheet === 'time' ? 'Time' : 'Date'} onClose={() => setSheet(null)}>
          <DateTimePicker
            value={iosDate}
            mode={sheet === 'time' ? 'time' : 'date'}
            display={sheet === 'time' ? 'spinner' : 'inline'}
            themeVariant={isDark ? 'dark' : 'light'}
            accentColor={typeColor}
            onValueChange={(_e, d) => setIosDate(d)}
          />
          <Button
            label="Done"
            onPress={() => {
              setDate(sheet === 'time' ? withTimeOf(date, iosDate) : withTimeOf(iosDate, date));
              setSheet(null);
            }}
          />
        </BottomSheet>
      ) : null}
    </RouteSheet>
  );
}

function BackspaceKey({ onPress, onClear, label, size = 26 }: { onPress: () => void; onClear: () => void; label: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={() => {
        haptic.medium();
        onClear();
      }}
      pressOnTouch
      hapticFeedback="selection"
      scaleTo={0.9}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint="Long press to clear"
      style={styles.backspace}
    >
      <Icon name="backspace-outline" size={size} color={colors.textMuted} />
    </PressableScale>
  );
}

function FooterButton({ icon, label, color, onPress, dim, hint }: { icon: IconName; label: string; color: string; onPress: () => void; dim?: boolean; hint?: string }) {
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="selection"
      scaleTo={0.95}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={[styles.footerButton, dim && styles.dim]}
    >
      <Icon name={icon} size={20} color={color} />
      <AppText variant="subheading" color={color}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { paddingTop: spacing.sm, paddingHorizontal: spacing.lg, gap: spacing.md },
  whenRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  when: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: HIT_TARGET },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  transferPill: { flex: 1, minHeight: 44, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  transferButton: { width: 52, height: 44, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexShrink: 1 },
  scrollContent: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.md, gap: spacing.md },
  pickers: { flexDirection: 'row', gap: spacing.sm },
  swatch: { width: 22, height: 15, borderRadius: 4 },
  swap: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 30,
    height: 30,
    marginLeft: -15,
    marginTop: -15,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs },
  box: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  notesBox: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 104 },
  notesInput: { flex: 1, fontSize: 16, padding: 0, minHeight: 72 },
  amountBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.lg, paddingRight: spacing.sm, minHeight: 84 },
  amountLeft: { gap: 2, maxWidth: '40%' },
  amountRight: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'flex-end', gap: spacing.xs },
  currency: { fontWeight: '600' },
  amountText: { flexShrink: 1, textAlign: 'right' },
  backspace: { width: HIT_TARGET, height: HIT_TARGET, alignItems: 'center', justifyContent: 'center' },
  feeBlock: { gap: spacing.sm },
  feeBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.lg, paddingRight: spacing.md, minHeight: 52 },
  feeRemove: { padding: spacing.xxs },
  feeNote: { paddingHorizontal: spacing.xs },
  addFee: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', paddingHorizontal: spacing.xs, minHeight: 32 },
  bottom: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footerButton: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: HIT_TARGET + 8, paddingHorizontal: spacing.sm },
  dim: { opacity: 0.5 },
});
