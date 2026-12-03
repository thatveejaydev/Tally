import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AccountPicker } from '../../components/AccountPicker';
import { AmountInput } from '../../components/AmountInput';
import { CategoryGrid } from '../../components/CategoryGrid';
import { treeOrder } from '../../lib/categoryTree';
import { DateField } from '../../components/DateField';
import { StickyFooter } from '../../components/StickyFooter';
import { SubscriptionAvatar } from '../../components/subscriptions/SubscriptionAvatar';
import { SectionLabel } from '../../components/subscriptions/SubscriptionForm';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { TextField } from '../../components/ui/TextField';
import { isSystemCategory } from '../../constants/categories';
import { radius, spacing } from '../../constants/theme';
import { useLoanSummary } from '../../hooks/useLoans';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { recordRepayment } from '../../lib/loanActions';
import { isClosed, loanStatusText, planRepayment, type LoanSummary } from '../../lib/loans';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { isSpendable } from '../../lib/pockets';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useTransactionsStore } from '../../store/transactionsStore';

const NOTE_MAX = 200;
/** Default category for anything paid above what's owed. */
const OTHERS_INCOME_ID = 'inc-others';

/** Money received back from someone: partly, in full, or with something extra on top. */
export default function RepayLoanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const live = useLoanSummary(id);
  // Snapshot: recording changes what's owed, which must not re-render this form mid-close.
  const [snapshot] = useState(live);
  const summary = snapshot ?? live;
  if (!summary || isClosed(summary)) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Record repayment" />
        <EmptyState
          icon="checkmark-circle-outline"
          title={summary ? `${summary.loan.person} owes nothing` : 'Loan not found'}
          message={summary ? `This loan is ${loanStatusText(summary).toLowerCase()}. Reopen it from the loan to record more.` : 'It may have been deleted.'}
        />
      </View>
    );
  }
  return <RepayForm summary={summary} />;
}

function RepayForm({ summary }: { summary: LoanSummary }) {
  const { colors } = useTheme();
  const money = useMoney();
  const { active } = useSortedAccounts();
  const categories = useCategoriesStore((s) => s.categories);
  // Sub-categories sit right after their parent.
  const incomeCategories = useMemo(() => treeOrder(categories.filter((c) => c.type === 'income' && !isSystemCategory(c.id))), [categories]);
  const { loan, remaining } = summary;

  const [amount, setAmount] = useState(centavosToInput(remaining));
  // Default: the card the money was lent from, if it's still around.
  const [accountId, setAccountId] = useState<string | undefined>(() => {
    const lentFrom = useTransactionsStore.getState().transactions.find((t) => t.loanId === loan.id && t.type === 'expense')?.accountId;
    const s = useSettingsStore.getState();
    return [lentFrom, s.defaultAccountId, s.lastUsedAccountId].find((x) => x && active.some((a) => a.id === x)) ?? active.find(isSpendable)?.id ?? active[0]?.id;
  });
  const [date, setDate] = useState(() => new Date());
  const [note, setNote] = useState('');
  const [extraCategoryId, setExtraCategoryId] = useState<string | undefined>(
    () => incomeCategories.find((c) => c.id === OTHERS_INCOME_ID)?.id ?? incomeCategories[0]?.id,
  );
  const [submitted, setSubmitted] = useState(false);

  const amountCentavos = parseToCentavos(amount);
  const plan = planRepayment(remaining, amountCentavos ?? 0);
  const extraCategory = incomeCategories.find((c) => c.id === extraCategoryId);

  const amountError = amountCentavos === null || amountCentavos <= 0 ? 'Enter an amount greater than 0' : null;
  const accountError = !accountId || !active.some((a) => a.id === accountId) ? 'Choose the card it went into' : null;
  const categoryError = plan.extra > 0 && !extraCategory ? 'Pick a category for the extra' : null;
  const error = amountError ?? accountError ?? categoryError;

  const save = () => {
    setSubmitted(true);
    if (error || !accountId || amountCentavos === null || !extraCategoryId) {
      haptic.error();
      return;
    }
    recordRepayment(loan.id, { amount: amountCentavos, accountId, date: date.toISOString(), note, extraCategoryId });
    router.back();
  };

  const half = Math.round(remaining / 2);

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Record repayment" />
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.padded, styles.hero]}>
          <SubscriptionAvatar name={loan.person} size={56} />
          <AppText variant="heading" align="center" numberOfLines={2}>
            {loan.person}
          </AppText>
          <AppText variant="caption" color={summary.status === 'overdue' ? colors.danger : colors.textMuted} align="center">
            Owes {money(remaining)} · {loanStatusText(summary)}
          </AppText>
        </View>

        <View style={styles.padded}>
          <AmountInput
            variant="hero"
            value={amount}
            onChangeText={setAmount}
            color={colors.income}
            error={submitted || amount !== '' ? amountError : null}
            accessibilityLabel="Amount received"
          />
          <View style={styles.chips}>
            <Chip label={`All ${money(remaining)}`} selected={amountCentavos === remaining} color={colors.income} onPress={() => setAmount(centavosToInput(remaining))} />
            {half > 0 && half < remaining ? (
              <Chip label={`Half ${money(half)}`} selected={amountCentavos === half} color={colors.income} onPress={() => setAmount(centavosToInput(half))} />
            ) : null}
          </View>
        </View>

        {amountCentavos !== null && amountCentavos > 0 ? (
          <View style={styles.padded}>
            <View style={[styles.helper, { backgroundColor: colors.incomeSoft }]}>
              <Icon name="information-circle" size={16} color={colors.income} />
              <AppText variant="caption" color={colors.income} style={styles.flex}>
                {plan.extra > 0
                  ? `${money(plan.principal)} pays off the loan. The extra ${money(plan.extra)} is saved as income under ${extraCategory?.name ?? 'the category below'}.`
                  : plan.principal === remaining
                    ? 'This pays off the loan. Repayments are your own money coming back, so they aren’t counted as income.'
                    : `${money(remaining - plan.principal)} will still be owed. Repayments aren’t counted as income.`}
              </AppText>
            </View>
          </View>
        ) : null}

        {plan.extra > 0 ? (
          <View style={[styles.padded, styles.section]}>
            <SectionLabel text="Extra counts as" />
            <CategoryGrid categories={incomeCategories} selectedId={extraCategoryId} onSelect={setExtraCategoryId} />
          </View>
        ) : null}

        <View style={styles.section}>
          <SectionLabel text="Received in" inset />
          <AccountPicker label="Received in" accounts={active} selectedId={accountId} onSelect={setAccountId} color={colors.income} />
          {submitted && accountError ? (
            <AppText variant="caption" tone="danger" style={styles.padded}>
              {accountError}
            </AppText>
          ) : null}
        </View>

        <View style={[styles.padded, styles.section]}>
          <SectionLabel text="Date" />
          <DateField value={date} onChange={setDate} />
        </View>

        <View style={styles.padded}>
          <TextField
            value={note}
            onChangeText={setNote}
            placeholder="Add a note, optional"
            maxLength={NOTE_MAX}
            returnKeyType="done"
            submitBehavior="blurAndSubmit"
            accessibilityLabel="Note, optional"
            left={<Icon name="document-text-outline" size={20} color={colors.textSubtle} />}
          />
        </View>
      </ScrollView>

      <StickyFooter>
        {submitted && error ? (
          <AppText variant="caption" tone="danger" align="center">
            {error}
          </AppText>
        ) : null}
        <Button label="Record repayment" icon="checkmark" size="lg" color={colors.income} onPress={save} style={error ? styles.incomplete : undefined} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingBottom: spacing.xxxl, gap: spacing.lg },
  padded: { paddingHorizontal: spacing.xl },
  hero: { alignItems: 'center', gap: spacing.xs, paddingTop: spacing.sm },
  section: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm, justifyContent: 'center' },
  helper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  incomplete: { opacity: 0.5 },
});
