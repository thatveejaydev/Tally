import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { parseISO } from 'date-fns';
import { AccountPicker } from '../AccountPicker';
import { AmountInput } from '../AmountInput';
import { CategoryGrid } from '../CategoryGrid';
import { DateField } from '../DateField';
import { StickyFooter } from '../StickyFooter';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { ModalHeader } from '../ui/ModalHeader';
import { SegmentedControl } from '../ui/SegmentedControl';
import { TextField } from '../ui/TextField';
import { radius, spacing } from '../../constants/theme';
import { useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { haptic } from '../../lib/haptics';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { confirmDeleteTransaction } from '../../lib/transactionActions';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account, Transaction, TransactionType } from '../../types/models';
import { FADE_IN, FADE_OUT, LAYOUT } from '../../constants/motion';
import { useDeferredMount } from '../../hooks/useDeferredMount';

export const NOTE_MAX = 200;

interface Props {
  /** Existing transaction → edit mode. */
  existing?: Transaction;
  /** Preselect an account (e.g. "Add" from a card's detail screen). */
  initialAccountId?: string;
  /** Preselect a type (e.g. from the home-screen widget). */
  initialType?: TransactionType;
}

function pickDefaultAccount(active: Account[], preferred: (string | null | undefined)[]): string | undefined {
  for (const id of preferred) if (id && active.some((a) => a.id === id)) return id;
  return active[0]?.id;
}

export function TransactionForm({ existing, initialAccountId, initialType }: Props) {
  const { colors } = useTheme();
  /** Pickers and the category grid mount one frame after the modal opens. */
  const ready = useDeferredMount();
  const money = useMoney();
  const { active, all } = useSortedAccounts();
  const balances = useBalances();
  const categories = useCategoriesStore((s) => s.categories);
  const addTransaction = useTransactionsStore((s) => s.addTransaction);
  const updateTransaction = useTransactionsStore((s) => s.updateTransaction);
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
    return initialType === 'transfer' ? active.find((a) => a.id !== accountId)?.id : undefined;
  });
  const [fee, setFee] = useState(existing?.transferFee ? centavosToInput(existing.transferFee) : '');
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.type !== 'transfer' ? existing?.categoryId : undefined);
  const [date, setDate] = useState<Date>(() => (existing ? parseISO(existing.date) : new Date()));
  const [note, setNote] = useState(existing?.note ?? '');
  const [submitted, setSubmitted] = useState(false);

  const typeColor = type === 'expense' ? colors.expense : type === 'income' ? colors.income : colors.transfer;

  // Accounts selectable here: active ones, plus any archived account this transaction already uses.
  const selectable = useMemo(() => {
    const keep = new Set([existing?.accountId, existing?.toAccountId].filter(Boolean));
    return all.filter((a) => !a.archived || keep.has(a.id));
  }, [all, existing]);
  const toOptions = useMemo(() => selectable.filter((a) => a.id !== accountId), [selectable, accountId]);
  const typeCategories = useMemo(
    () => categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense')),
    [categories, type],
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

  // ── Validation ──
  const amountCentavos = parseToCentavos(amount);
  const feeCentavos = fee === '' ? 0 : parseToCentavos(fee);
  const errors: string[] = [];
  let amountError: string | null = null;
  let toError: string | null = null;
  let feeError: string | null = null;
  if (amountCentavos === null || amountCentavos <= 0) {
    errors.push('Enter an amount greater than 0');
    if (submitted || amount !== '') amountError = amount === '' ? 'Amount is required' : 'Amount must be greater than 0';
  }
  if (!accountId || !selectable.some((a) => a.id === accountId)) errors.push(type === 'transfer' ? 'Choose a From account' : 'Choose an account');
  if (type === 'transfer') {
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
    errors.push('Pick a category');
  }
  if (note.length > NOTE_MAX) errors.push(`Note must be ${NOTE_MAX} characters or less`);
  const valid = errors.length === 0;

  // ── Negative balance warning (non-blocking) ──
  const totalOut = (amountCentavos ?? 0) + (type === 'transfer' ? (feeCentavos ?? 0) : 0);
  let negativeWarning: string | null = null;
  if (accountId && type !== 'income' && totalOut > 0) {
    const current = balances[accountId] ?? 0;
    const withoutThis = existing ? current - transactionEffectOnAccount(existing, accountId) : current;
    const after = withoutThis - totalOut;
    const acc = all.find((a) => a.id === accountId);
    if (after < 0 && acc && acc.kind !== 'credit') {
      negativeWarning = `${acc.name} will go negative (${money(after, { reveal: true })}).`;
    }
  }

  const fromName = all.find((a) => a.id === accountId)?.name ?? 'the source account';

  const save = () => {
    setSubmitted(true);
    if (!valid || !accountId || amountCentavos === null) {
      haptic.error();
      return;
    }
    const input = {
      type,
      amount: amountCentavos,
      accountId,
      date: date.toISOString(),
      note,
      ...(type === 'transfer'
        ? { toAccountId, transferFee: feeCentavos ?? 0 }
        : { categoryId }),
    };
    if (isEdit && existing) updateTransaction(existing.id, input);
    else addTransaction(input);
    useSettingsStore.getState().update({ lastUsedAccountId: accountId });
    haptic.success();
    useUIStore.getState().showToast({ message: isEdit ? 'Transaction updated' : 'Transaction saved', tone: 'success' });
    router.back();
  };

  const remove = () => {
    if (!existing) return;
    confirmDeleteTransaction(existing, { onConfirm: () => router.back() });
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader
        title={isEdit ? 'Edit Transaction' : 'New Transaction'}
        right={
          isEdit ? (
            <IconButton icon="trash-outline" onPress={remove} accessibilityLabel="Delete transaction" color={colors.danger} background={colors.dangerSoft} />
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
        <View style={styles.padded}>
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
        </View>

        <View style={styles.padded}>
          <AmountInput
            variant="hero"
            value={amount}
            onChangeText={setAmount}
            autoFocus={!isEdit}
            color={typeColor}
            error={amountError}
            accessibilityLabel={`${type} amount`}
          />
        </View>

        {ready ? (
          <LayoutAnimationConfig skipEntering>
            {type === 'transfer' ? (
              <Animated.View entering={FADE_IN} exiting={FADE_OUT} layout={LAYOUT} style={styles.section}>
                <SectionLabel text="From" />
                <AccountPicker label="From" accounts={selectable} selectedId={accountId} onSelect={changeFrom} color={colors.transfer} />
                <View style={styles.swapRow}>
                  <View style={[styles.swapLine, { backgroundColor: colors.border }]} />
                  <IconButton
                    icon="swap-vertical"
                    onPress={swap}
                    accessibilityLabel="Swap From and To accounts"
                    background={colors.transferSoft}
                    color={colors.transfer}
                    disabled={!accountId || !toAccountId}
                  />
                  <View style={[styles.swapLine, { backgroundColor: colors.border }]} />
                </View>
                <SectionLabel text="To" />
                <AccountPicker label="To" accounts={toOptions} selectedId={toAccountId} onSelect={setToAccountId} color={colors.transfer} />
                {toError ? (
                  <AppText variant="caption" tone="danger" style={styles.padded}>
                    {toError}
                  </AppText>
                ) : null}

                <View style={[styles.padded, styles.feeBlock]}>
                  <AmountInput label="Transfer fee" value={fee} onChangeText={setFee} error={feeError} placeholder="0.00" accessibilityLabel="Transfer fee" />
                  <View style={[styles.helper, { backgroundColor: colors.transferSoft }]}>
                    <Icon name="information-circle" size={16} color={colors.transfer} />
                    <AppText variant="caption" color={colors.transfer} style={styles.flex}>
                      {money(totalOut, { reveal: true })} will be deducted from {fromName}
                      {(feeCentavos ?? 0) > 0 ? ` (${money(amountCentavos ?? 0, { reveal: true })} + ${money(feeCentavos ?? 0, { reveal: true })} fee)` : ''}.
                    </AppText>
                  </View>
                </View>
              </Animated.View>
            ) : (
              <Animated.View entering={FADE_IN} exiting={FADE_OUT} layout={LAYOUT} style={styles.section}>
                <SectionLabel text="Account" />
                <AccountPicker label="Account" accounts={selectable} selectedId={accountId} onSelect={setAccountId} color={typeColor} />
              </Animated.View>
            )}

            {negativeWarning ? (
              <View style={[styles.padded, styles.helper, styles.warnBox, { backgroundColor: colors.warningSoft }]}>
                <Icon name="warning" size={16} color={colors.warning} />
                <AppText variant="caption" tone="warning" style={styles.flex}>
                  {negativeWarning}
                </AppText>
              </View>
            ) : null}

            {type !== 'transfer' ? (
              <Animated.View entering={FADE_IN} layout={LAYOUT} style={[styles.section, styles.padded]}>
                <SectionLabel text="Category" inset={false} />
                <CategoryGrid
                  categories={typeCategories}
                  selectedId={categoryId}
                  onSelect={setCategoryId}
                  onManage={() => router.push('/categories')}
                />
                {submitted && !categoryId ? (
                  <AppText variant="caption" tone="danger">
                    Pick a category
                  </AppText>
                ) : null}
              </Animated.View>
            ) : null}

            <Animated.View layout={LAYOUT} style={[styles.section, styles.padded]}>
              <SectionLabel text="Date" inset={false} />
              <DateField value={date} onChange={setDate} />
            </Animated.View>

            <Animated.View layout={LAYOUT} style={[styles.section, styles.padded]}>
              <TextField
                label="Note (optional)"
                value={note}
                onChangeText={setNote}
                placeholder={type === 'transfer' ? 'e.g. Savings top-up' : 'e.g. Jollibee with friends'}
                multiline
                maxLength={NOTE_MAX}
                counter
              />
            </Animated.View>
          </LayoutAnimationConfig>
        ) : null}
      </ScrollView>

      <StickyFooter>
        {submitted && !valid ? (
          <AppText variant="caption" tone="danger" align="center">
            {errors[0]}
          </AppText>
        ) : !valid && amount !== '' ? (
          <AppText variant="caption" tone="subtle" align="center">
            {errors[0]}
          </AppText>
        ) : null}
        <Button
          label={isEdit ? 'Save changes' : `Save ${type}`}
          icon="checkmark"
          size="lg"
          color={typeColor}
          disabled={!valid}
          onPress={save}
          accessibilityHint={valid ? undefined : errors.join('. ')}
        />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

function SectionLabel({ text, inset = true }: { text: string; inset?: boolean }) {
  return (
    <AppText variant="micro" tone="subtle" style={[styles.label, inset && styles.padded]}>
      {text.toUpperCase()}
    </AppText>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: spacing.xxxl, gap: spacing.lg },
  padded: { paddingHorizontal: spacing.xl },
  section: { gap: spacing.sm },
  label: { marginLeft: spacing.xs },
  swapRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.xl, gap: spacing.md },
  swapLine: { flex: 1, height: StyleSheet.hairlineWidth },
  feeBlock: { gap: spacing.sm, marginTop: spacing.sm },
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  warnBox: { marginHorizontal: spacing.xl, paddingHorizontal: spacing.md },
});
