import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AmountInput } from '../../components/AmountInput';
import { AccountCard } from '../../components/cards/AccountCard';
import { StickyFooter } from '../../components/StickyFooter';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ListRow } from '../../components/ui/ListGroup';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { OptionSheet } from '../../components/ui/OptionSheet';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { accruedInterest, lastInterestDate, planBalanceMatch } from '../../lib/interest';
import { markBalanceChecked, updateAccountBalance } from '../../lib/interestActions';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';

/**
 * Match bank balance: type the balance shown in the bank app and Tally records the difference,
 * as interest (for cards that earn it, when it looks like interest) and/or a balance adjustment.
 *
 * tally://card/balance?id=<accountId>  (no id: the first account that earns interest)
 */
export default function UpdateBalanceScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { active } = useSortedAccounts();
  const [initialId] = useState(() => {
    if (id && active.some((a) => a.id === id)) return id;
    return active.find((a) => a.interest)?.id ?? active[0]?.id;
  });
  const [accountId, setAccountId] = useState(initialId);
  const account = active.find((a) => a.id === accountId);

  if (!account) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Match bank balance" />
        <EmptyState icon="card-outline" title="No cards" message="Add a card first." />
      </View>
    );
  }
  // Keyed so the form resets when another card is picked.
  return <UpdateBalanceForm key={account.id} account={account} accounts={active} onPickAccount={setAccountId} />;
}

function UpdateBalanceForm({ account, accounts, onPickAccount }: { account: Account; accounts: Account[]; onPickAccount: (id: string) => void }) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const label = useAccountLabeler();
  const transactions = useTransactionsStore((s) => s.transactions);
  const [amount, setAmount] = useState('');
  const [picking, setPicking] = useState(false);
  /** The user's own interest amount; null = use the suggestion. */
  const [interestInput, setInterestInput] = useState<string | null>(null);

  const tallyBalance = balances[account.id] ?? 0;
  // Credit cards and overdrawn accounts: the user types what they owe.
  const owed = account.kind === 'credit' || tallyBalance < 0;
  const entered = parseToCentavos(amount);
  const actual = entered === null ? null : owed ? -entered : entered;
  const diff = actual === null ? 0 : actual - tallyBalance;

  const hasInterest = !!account.interest;
  const expected = useMemo(
    () => (account.interest ? accruedInterest(account.interest, tallyBalance, lastInterestDate(transactions, account.id)) : 0),
    [account.interest, tallyBalance, transactions, account.id],
  );
  const plan = planBalanceMatch(diff, expected);
  const custom = interestInput === null || interestInput === '' ? null : parseToCentavos(interestInput);
  const interest = !hasInterest ? 0 : interestInput === null ? plan.interest : (custom ?? 0);
  // Whatever the interest doesn't explain.
  const adjustment = diff - interest;
  const showSplit = hasInterest && actual !== null && diff !== 0;
  const warn = showSplit && plan.suspicious && interestInput === null;
  const title = 'Match bank balance';

  // A new bank amount means a new suggestion.
  const changeAmount = (v: string) => {
    setAmount(v);
    setInterestInput(null);
  };

  const save = () => {
    if (actual === null) {
      haptic.error();
      return;
    }
    if (diff === 0) {
      // Nothing to record, but the check itself still clears the interest reminder.
      markBalanceChecked(account);
      haptic.success();
      useUIStore.getState().showToast({ message: `${label(account)} already matches`, tone: 'success' });
      router.back();
      return;
    }
    const result = updateAccountBalance(account, actual, interest);
    haptic.success();
    const parts = [
      result.interest > 0 ? `Interest ${money(result.interest)}` : null,
      result.adjustment !== 0 ? `Adjustment ${money(result.adjustment, { signed: true })}` : null,
    ].filter(Boolean);
    useUIStore.getState().showToast({
      message: `${label(account)} updated${parts.length > 0 ? ` · ${parts.join(' · ')}` : ''}`,
      tone: 'success',
      actionLabel: 'Undo',
      onAction: () => {
        if (!result.undo()) useUIStore.getState().showToast({ message: 'This balance changed since. Match it again to correct it.' });
      },
    });
    router.back();
  };

  // Record the forgotten transaction properly; back here, the difference recalculates.
  const addMissing = () => router.push({ pathname: '/transaction/new', params: { accountId: account.id } });

  let explain: string | null = null;
  if (actual !== null) {
    if (diff === 0) {
      explain = 'Matches. Nothing to record.';
    } else if (!hasInterest) {
      explain = `Records ${money(diff, { signed: true })} as a balance adjustment (${diff > 0 ? 'income' : 'expense'}).`;
    } else if (interest > 0) {
      explain = `Records ${money(interest)} as interest income today.`;
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title={title} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ListRow
            left={<AccountCard account={account} size="mini" width={48} showBalance={false} />}
            label={label(account)}
            hint={`Tally shows ${money(tallyBalance)}`}
            onPress={accounts.length > 1 ? () => setPicking(true) : undefined}
          />
        </View>

        <AmountInput
          variant="large"
          label={owed ? 'Amount owed in your bank app' : 'Balance in your bank app'}
          value={amount}
          onChangeText={changeAmount}
          autoFocus
          placeholder="0.00"
          accessibilityLabel={owed ? 'Amount owed in your bank app' : 'Balance in your bank app'}
        />

        {actual !== null ? (
          <View style={[styles.result, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.diffRow}>
              <AppText variant="body" tone="muted" style={styles.flex}>
                Difference
              </AppText>
              <AppText variant="heading" tabular color={diff > 0 ? colors.income : diff < 0 ? colors.expense : colors.text}>
                {diff === 0 ? 'None' : money(diff, { signed: true })}
              </AppText>
            </View>

            {warn ? (
              <View style={[styles.warn, { backgroundColor: colors.warningSoft }]}>
                <View style={styles.explain}>
                  <Icon name="warning" size={16} color={colors.warning} />
                  <AppText variant="caption" tone="warning" style={styles.flex}>
                    {`${diff < 0 ? 'Lower than Tally shows' : `Much more than the ≈ ${money(plan.expected)} interest expected`}. Did you miss a transaction?`}
                  </AppText>
                </View>
                <Button label="Add missing transaction" icon="add" size="sm" variant="secondary" onPress={addMissing} />
              </View>
            ) : null}

            {showSplit ? (
              <View style={[styles.split, { borderTopColor: colors.separator }]}>
                <AmountInput
                  label="Interest"
                  value={interestInput ?? centavosToInput(plan.interest)}
                  onChangeText={setInterestInput}
                  helper={
                    account.interest
                      ? `About ${money(plan.expected)} expected at ${account.interest.rate}%/yr. Edit it if your bank shows a different amount.`
                      : undefined
                  }
                  accessibilityLabel="Interest"
                />
                <View style={styles.diffRow}>
                  <AppText variant="body" tone="muted" style={styles.flex}>
                    Adjustment
                  </AppText>
                  <AppText variant="bodyStrong" tabular>
                    {adjustment === 0 ? 'None' : money(adjustment, { signed: true })}
                  </AppText>
                </View>
              </View>
            ) : null}

            {explain ? (
              <View style={styles.explain}>
                <Icon name={diff === 0 ? 'checkmark-circle' : 'information-circle'} size={16} color={diff === 0 ? colors.income : colors.textMuted} />
                <AppText variant="caption" tone="muted" style={styles.flex}>
                  {explain}
                </AppText>
              </View>
            ) : null}
          </View>
        ) : (
          <AppText variant="caption" tone="subtle" style={styles.hint}>
            Open your bank or e-wallet app and type the balance it shows. Tally records the difference for you.
          </AppText>
        )}
      </ScrollView>

      <StickyFooter>
        <Button label={warn ? 'Match anyway' : title} icon="checkmark" size="lg" disabled={actual === null} onPress={save} />
      </StickyFooter>

      <OptionSheet
        visible={picking}
        title="Card"
        selected={account.id}
        options={accounts.map((a) => ({
          value: a.id,
          label: label(a),
          description: [money(balances[a.id] ?? 0), a.interest ? `${a.interest.rate}% interest` : null].filter(Boolean).join(' · '),
          left: <AccountCard account={a} size="mini" width={56} showBalance={false} />,
        }))}
        onSelect={(v) => {
          setPicking(false);
          onPickAccount(v);
        }}
        onClose={() => setPicking(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingTop: spacing.sm, paddingHorizontal: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  result: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  diffRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  explain: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  hint: { marginHorizontal: spacing.xs },
  warn: { borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  split: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.md, gap: spacing.md },
});
