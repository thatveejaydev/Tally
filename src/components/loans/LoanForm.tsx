import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { addDays, format, parseISO } from 'date-fns';
import { AccountPicker } from '../AccountPicker';
import { AmountInput } from '../AmountInput';
import { DateField } from '../DateField';
import { StickyFooter } from '../StickyFooter';
import { SectionLabel, ToggleRow } from '../subscriptions/SubscriptionForm';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { ModalHeader } from '../ui/ModalHeader';
import { TextField } from '../ui/TextField';
import { FEE_CATEGORY_ID } from '../../constants/categories';
import { radius, spacing } from '../../constants/theme';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { createLoan, updateLoanDetails } from '../../lib/loanActions';
import { pastPeople, PERSON_MAX } from '../../lib/loans';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { isSpendable } from '../../lib/pockets';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useLoansStore } from '../../store/loansStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { Loan } from '../../types/models';

const NOTE_MAX = 200;
const MAX_SUGGESTIONS = 5;
/** Default due date when the toggle is turned on. */
const DEFAULT_DUE_DAYS = 30;

const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');

/**
 * New loan: who, how much, from which card, when, and optionally a due date, fee and note.
 * Editing changes the details only; amounts lent or repaid are edited on their own entries.
 */
export function LoanForm({ existing }: { existing?: Loan }) {
  const { colors } = useTheme();
  const money = useMoney();
  const { active } = useSortedAccounts();
  const loans = useLoansStore((s) => s.loans);
  const feeCategoryName = useCategoriesStore((s) => s.categories.find((c) => c.id === FEE_CATEGORY_ID)?.name ?? 'Fees');
  const isEdit = existing !== undefined;

  const [person, setPerson] = useState(existing?.person ?? '');
  const [amount, setAmount] = useState(existing?.openingAmount ? centavosToInput(existing.openingAmount) : '');
  const [beforeTracking, setBeforeTracking] = useState(false);
  const fromOptions = useMemo(() => [...active.filter(isSpendable), ...active.filter((a) => !isSpendable(a))], [active]);
  const [accountId, setAccountId] = useState<string | undefined>(() => {
    const s = useSettingsStore.getState();
    const preferred = [s.defaultAccountId, s.lastUsedAccountId].find((id) => id && active.some((a) => a.id === id && isSpendable(a)));
    return preferred ?? fromOptions[0]?.id;
  });
  const [date, setDate] = useState(() => new Date());
  const [hasDue, setHasDue] = useState(!!existing?.dueDate);
  const [due, setDue] = useState(() => (existing?.dueDate ? parseISO(existing.dueDate) : addDays(new Date(), DEFAULT_DUE_DAYS)));
  const [feeOpen, setFeeOpen] = useState(false);
  const [fee, setFee] = useState('');
  const [note, setNote] = useState(existing?.note ?? '');
  const [submitted, setSubmitted] = useState(false);

  const suggestions = useMemo(() => {
    const typed = person.trim().toLowerCase();
    return pastPeople(loans)
      .filter((p) => p.toLowerCase() !== typed && (typed === '' || p.toLowerCase().includes(typed)))
      .slice(0, MAX_SUGGESTIONS);
  }, [loans, person]);

  // Edit: only a loan owed from before tracking has an amount here.
  const showAmount = !isEdit || (existing.openingAmount ?? 0) > 0;
  const usesCard = !isEdit && !beforeTracking;
  const amountCentavos = parseToCentavos(amount);
  const feeCentavos = !usesCard || !feeOpen || fee === '' ? 0 : parseToCentavos(fee);

  const personError = person.trim() === '' ? 'Enter who you lent to' : null;
  const amountError = showAmount && (amountCentavos === null || amountCentavos <= 0) ? 'Enter an amount greater than 0' : null;
  const accountError = usesCard && (!accountId || !active.some((a) => a.id === accountId)) ? 'Choose the card the money came from' : null;
  const feeError = feeCentavos === null ? 'Enter a valid fee' : null;
  const error = personError ?? amountError ?? accountError ?? feeError;

  const save = () => {
    setSubmitted(true);
    if (error) {
      haptic.error();
      return;
    }
    const dueDate = hasDue ? dayKey(due) : null;
    if (isEdit) {
      updateLoanDetails(existing.id, {
        person,
        dueDate,
        note,
        ...(showAmount ? { openingAmount: amountCentavos ?? 0 } : null),
      });
    } else {
      createLoan({
        person,
        amount: amountCentavos ?? 0,
        ...(usesCard ? { accountId, fee: feeCentavos ?? 0 } : null),
        date: date.toISOString(),
        dueDate,
        note,
      });
    }
    router.back();
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title={isEdit ? 'Edit loan' : 'New loan'} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={styles.section}>
          <TextField
            label="Lent to"
            value={person}
            onChangeText={setPerson}
            placeholder="Name"
            maxLength={PERSON_MAX}
            autoFocus={!isEdit}
            autoCapitalize="words"
            returnKeyType="next"
            error={submitted ? personError : null}
            left={<Icon name="person-outline" size={20} color={colors.textSubtle} />}
          />
          {suggestions.length > 0 ? (
            <View style={styles.chips}>
              {suggestions.map((p) => (
                <Chip key={p} label={p} icon="time-outline" onPress={() => setPerson(p)} />
              ))}
            </View>
          ) : null}
        </View>

        {showAmount ? (
          <AmountInput
            variant="large"
            label={isEdit ? 'Owed from before tracking' : 'Amount'}
            value={amount}
            onChangeText={setAmount}
            color={colors.transfer}
            error={submitted || amount !== '' ? amountError : null}
            placeholder="0.00"
            accessibilityLabel="Amount lent"
          />
        ) : null}

        {!isEdit ? (
          <ToggleRow
            label="Lent before using Tally"
            hint="The money already left your cards, so nothing is deducted now."
            value={beforeTracking}
            onChange={setBeforeTracking}
          />
        ) : null}

        {usesCard ? (
          <View style={styles.section}>
            <SectionLabel text="Lent from" />
            <View style={styles.bleed}>
              <AccountPicker label="Lent from" accounts={fromOptions} selectedId={accountId} onSelect={setAccountId} color={colors.transfer} />
            </View>
            {submitted && accountError ? (
              <AppText variant="caption" tone="danger">
                {accountError}
              </AppText>
            ) : null}
          </View>
        ) : null}

        {usesCard ? (
          <View style={styles.section}>
            <SectionLabel text="Date lent" />
            <DateField value={date} onChange={setDate} />
          </View>
        ) : null}

        {usesCard ? (
          feeOpen ? (
            <View style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.rowBetween}>
                <SectionLabel text="Fee" />
                <Chip
                  label="Remove"
                  icon="close"
                  onPress={() => {
                    setFee('');
                    setFeeOpen(false);
                  }}
                />
              </View>
              <AmountInput value={fee} onChangeText={setFee} error={feeError} placeholder="0.00" accessibilityLabel="Fee" />
              <AppText variant="caption" tone="subtle">
                Paid to send the money (e.g. a bank transfer fee). It counts under {feeCategoryName}; the loan itself isn&apos;t spending.
              </AppText>
            </View>
          ) : (
            <View style={styles.rowStart}>
              <Chip label="Add fee" icon="add" onPress={() => setFeeOpen(true)} />
            </View>
          )
        ) : null}

        <View style={styles.section}>
          <ToggleRow label="Due date" hint="When they said they'd pay you back. Tally reminds you that day." value={hasDue} onChange={setHasDue} />
          {hasDue ? <DateField value={due} onChange={setDue} mode="upcoming" /> : null}
        </View>

        <TextField
          value={note}
          onChangeText={setNote}
          placeholder="Add a note, e.g. for rent"
          maxLength={NOTE_MAX}
          counter={note.length >= NOTE_MAX - 40}
          returnKeyType="done"
          submitBehavior="blurAndSubmit"
          accessibilityLabel="Note, optional"
          left={<Icon name="document-text-outline" size={20} color={colors.textSubtle} />}
        />

        {usesCard && amountCentavos !== null && amountCentavos > 0 ? (
          <View style={[styles.helper, { backgroundColor: colors.transferSoft }]}>
            <Icon name="information-circle" size={16} color={colors.transfer} />
            <AppText variant="caption" color={colors.transfer} style={styles.flex}>
              {money(amountCentavos + (feeCentavos ?? 0))} leaves your card. It&apos;s not counted as spending, and shows under Owed to you until it&apos;s paid back.
            </AppText>
          </View>
        ) : null}
        {isEdit ? (
          <AppText variant="caption" tone="subtle">
            To change an amount you lent or got back, edit that entry in the loan&apos;s history.
          </AppText>
        ) : null}
      </ScrollView>

      <StickyFooter>
        {submitted && error ? (
          <AppText variant="caption" tone="danger" align="center">
            {error}
          </AppText>
        ) : null}
        <Button label={isEdit ? 'Save changes' : 'Save loan'} size="lg" color={colors.transfer} onPress={save} style={error ? styles.incomplete : undefined} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  section: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bleed: { marginHorizontal: -spacing.xl },
  box: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowStart: { flexDirection: 'row' },
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  incomplete: { opacity: 0.5 },
});
