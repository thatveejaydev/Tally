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
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { radius, spacing } from '../../constants/theme';
import { useAccountLabeler, useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { monthLabel, pendingEstimates, planInterestTotal, planInterestUpdate } from '../../lib/interest';
import { accountsNeedingInterestUpdate, updateAccountBalance, type BalanceUpdateMode } from '../../lib/interestActions';
import { parseToCentavos } from '../../lib/money';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';

/**
 * Match bank balance: type the balance shown in the bank app and Tally records the difference,
 * as interest (correcting any month-end estimates) or as a balance adjustment.
 *
 * tally://card/balance?id=<accountId>  (no id: the first account with interest to check)
 */
export default function UpdateBalanceScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { active } = useSortedAccounts();
  const transactions = useTransactionsStore((s) => s.transactions);
  const [initialId] = useState(() => {
    if (id && active.some((a) => a.id === id)) return id;
    return accountsNeedingInterestUpdate(active, transactions)[0]?.id ?? active.find((a) => a.interest)?.id ?? active[0]?.id;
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
  const [modeChoice, setModeChoice] = useState<BalanceUpdateMode | null>(null);

  const tallyBalance = balances[account.id] ?? 0;
  // Credit cards and overdrawn accounts: the user types what they owe.
  const owed = account.kind === 'credit' || tallyBalance < 0;
  const entered = parseToCentavos(amount);
  const actual = entered === null ? null : owed ? -entered : entered;
  const diff = actual === null ? 0 : actual - tallyBalance;

  const estimates = useMemo(() => pendingEstimates(transactions, account.id), [transactions, account.id]);
  const estimatedTotal = estimates.reduce((s, t) => s + t.amount, 0);
  const plan = planInterestUpdate(diff, estimates);
  const interestTotal = planInterestTotal(plan);
  // Interest only for accounts that earn it (or still have estimates from when they did), and
  // only when something positive is left to call interest. Otherwise it's a plain adjustment.
  const hasInterest = !!account.interest || estimates.length > 0;
  const canInterest = hasInterest && (estimates.length > 0 || diff > 0);
  const mode: BalanceUpdateMode = modeChoice ?? 'interest';
  const title = 'Match bank balance';
  const effectiveMode: BalanceUpdateMode = canInterest ? mode : 'adjustment';

  const save = () => {
    if (actual === null) {
      haptic.error();
      return;
    }
    if (diff === 0 && estimates.length === 0) {
      haptic.success();
      useUIStore.getState().showToast({ message: `${label(account)} already matches`, tone: 'success' });
      router.back();
      return;
    }
    const result = updateAccountBalance(account, actual, effectiveMode);
    haptic.success();
    const parts = [
      result.interest > 0 ? `Interest ${money(result.interest, { reveal: true })}` : null,
      result.adjustment !== 0 ? `Adjustment ${money(result.adjustment, { reveal: true, signed: true })}` : null,
    ].filter(Boolean);
    useUIStore.getState().showToast({
      message: `${label(account)} updated${parts.length > 0 ? ` · ${parts.join(' · ')}` : ''}`,
      tone: 'success',
    });
    router.back();
  };

  let explain: string | null = null;
  if (actual !== null) {
    if (diff === 0) {
      explain = estimates.length > 0 ? `Matches. The estimated interest (≈ ${money(estimatedTotal, { reveal: true })}) will be marked as exact.` : 'Matches. Nothing to record.';
    } else if (effectiveMode === 'interest') {
      if (estimates.length > 0) {
        const months = estimates.length === 1 ? monthLabel(estimates[0]!.interestMonth!) : `${estimates.length} months`;
        explain = `Estimated interest for ${months} (≈ ${money(estimatedTotal, { reveal: true })}) becomes ${money(interestTotal, { reveal: true })}.`;
        if (plan.adjustment !== 0) explain += ` The other ${money(plan.adjustment, { reveal: true, signed: true })} is recorded as an adjustment.`;
      } else {
        explain = `Records ${money(diff, { reveal: true })} as Interest income today.`;
      }
    } else {
      explain = `Records ${money(diff, { reveal: true, signed: true })} as a balance adjustment (${diff > 0 ? 'income' : 'expense'}, category Others).`;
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
            hint={`Tally shows ${money(tallyBalance, { reveal: true })}${estimates.length > 0 ? `, incl. ≈ ${money(estimatedTotal, { reveal: true })} estimated interest` : ''}`}
            onPress={accounts.length > 1 ? () => setPicking(true) : undefined}
          />
        </View>

        <AmountInput
          variant="large"
          label={owed ? 'Amount owed in your bank app' : 'Balance in your bank app'}
          value={amount}
          onChangeText={setAmount}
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
                {diff === 0 ? 'None' : money(diff, { reveal: true, signed: true })}
              </AppText>
            </View>
            {diff !== 0 && canInterest ? (
              <SegmentedControl<BalanceUpdateMode>
                accessibilityLabel="Record the difference as"
                value={effectiveMode}
                onChange={setModeChoice}
                segments={[
                  { value: 'interest', label: 'Interest' },
                  { value: 'adjustment', label: 'Adjustment' },
                ]}
              />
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
        <Button label={title} icon="checkmark" size="lg" disabled={actual === null} onPress={save} />
      </StickyFooter>

      <OptionSheet
        visible={picking}
        title="Card"
        selected={account.id}
        options={accounts.map((a) => ({
          value: a.id,
          label: label(a),
          description: [money(balances[a.id] ?? 0, { reveal: true }), a.interest ? `${a.interest.rate}% interest` : null].filter(Boolean).join(' · '),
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
});
