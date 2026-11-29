import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AmountInput } from '../../components/AmountInput';
import { AccountCard } from '../../components/cards/AccountCard';
import { parseRate } from '../../components/cards/CardDetailsForm';
import { StickyFooter } from '../../components/StickyFooter';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { ListRow } from '../../components/ui/ListGroup';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { TextField } from '../../components/ui/TextField';
import { radius, spacing } from '../../constants/theme';
import { useBalances } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { canEarnInterest } from '../../lib/interest';
import { centavosToInput, parseToCentavos } from '../../lib/money';
import { canHavePockets, movableIntoPockets, pocketsOf } from '../../lib/pockets';
import { ensureReminderPermission } from '../../lib/reminders';
import { useAccountsStore } from '../../store/accountsStore';
import { useTransactionsStore } from '../../store/transactionsStore';
import { useUIStore } from '../../store/uiStore';
import type { Account } from '../../types/models';

const NAME_MAX = 20;

/**
 * Add a pocket to a card (?parentId=…) or edit one (?id=…).
 * Adding can also turn an existing card from the same provider into a pocket.
 */
export default function PocketScreen() {
  const { parentId, id } = useLocalSearchParams<{ parentId?: string; id?: string }>();
  const accounts = useAccountsStore((s) => s.accounts);
  const existing = id ? accounts.find((a) => a.id === id && a.parentId !== undefined) : undefined;
  const parent = accounts.find((a) => a.id === (existing?.parentId ?? parentId));

  if (!parent || (id && !existing) || !canHavePockets(parent)) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Pocket" />
        <EmptyState icon="card-outline" title="Card not found" message="It may have been deleted." />
      </View>
    );
  }
  return <PocketForm parent={parent} existing={existing} accounts={accounts} />;
}

function PocketForm({ parent, existing, accounts }: { parent: Account; existing: Account | undefined; accounts: Account[] }) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const transactions = useTransactionsStore((s) => s.transactions);
  const addPocket = useAccountsStore((s) => s.addPocket);
  const updateAccount = useAccountsStore((s) => s.updateAccount);
  const moveIntoPocket = useAccountsStore((s) => s.moveIntoPocket);
  const isEdit = existing !== undefined;
  // The first pocket also names the card's own balance (e.g. "Wallet" next to "Savings").
  const firstPocket = !isEdit && pocketsOf(accounts, parent.id).length === 0;

  const [name, setName] = useState(existing?.name ?? (firstPocket ? 'Savings' : ''));
  const [mainName, setMainName] = useState(
    parent.mainPocketName ?? (parent.kind === 'ewallet' ? 'Wallet' : 'Main'),
  );
  const [starting, setStarting] = useState(
    existing && existing.startingBalance !== 0 ? centavosToInput(Math.abs(existing.startingBalance)) : '',
  );
  const [spendable, setSpendable] = useState(existing ? existing.spendable !== false : false);
  const [interestOn, setInterestOn] = useState(existing?.interest !== undefined);
  const [rate, setRate] = useState(existing?.interest ? String(existing.interest.rate) : '');
  const [showErrors, setShowErrors] = useState(false);

  const kind = spendable ? parent.kind : 'savings';
  const interestAllowed = canEarnInterest(kind);
  const movable = useMemo(() => (isEdit ? [] : movableIntoPockets(accounts, parent)), [isEdit, accounts, parent]);

  const errors = {
    name: name.trim() === '' ? 'Give this pocket a name.' : undefined,
    mainName: firstPocket && mainName.trim() === '' ? 'Name the current balance, e.g. Wallet.' : undefined,
    starting: starting !== '' && parseToCentavos(starting) === null ? 'Enter a valid amount.' : undefined,
    rate: interestOn && interestAllowed && parseRate(rate) === null ? 'Enter the yearly rate, e.g. 3.5.' : undefined,
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const save = () => {
    if (hasErrors) {
      setShowErrors(true);
      haptic.error();
      return;
    }
    const parsedRate = parseRate(rate);
    const interest = interestOn && interestAllowed && parsedRate !== null ? { rate: parsedRate } : null;
    if (existing) {
      const sign = existing.startingBalance < 0 ? -1 : 1;
      updateAccount(existing.id, {
        name,
        startingBalance: sign * (parseToCentavos(starting) ?? 0),
        kind,
        spendable,
        interest,
      });
      if (interest && !existing.interest) void ensureReminderPermission();
      useUIStore.getState().showToast({ message: 'Pocket updated', tone: 'success' });
    } else {
      if (firstPocket) updateAccount(parent.id, { mainPocketName: mainName });
      const pocket = addPocket(parent.id, { name, startingBalance: parseToCentavos(starting) ?? 0, spendable, interest });
      if (!pocket) return;
      if (pocket.interest) void ensureReminderPermission();
      useUIStore.getState().showToast({ message: `${parent.name} · ${pocket.name} added`, tone: 'success' });
    }
    haptic.success();
    router.back();
  };

  const confirmMove = (a: Account) => {
    const n = transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id).length;
    Alert.alert(
      `Make "${a.name}" a pocket?`,
      `It moves inside ${parent.name} and uses its card design. Its balance and ${n} transaction${n === 1 ? '' : 's'} are kept.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Make pocket',
          onPress: () => {
            if (firstPocket) updateAccount(parent.id, { mainPocketName: mainName.trim() || 'Main' });
            moveIntoPocket(a.id, parent.id);
            haptic.success();
            useUIStore.getState().showToast({
              message: `${a.name} is now a pocket of ${parent.name}`,
              actionLabel: 'Undo',
              onAction: () => useAccountsStore.getState().detachPocket(a.id),
            });
            router.back();
          },
        },
      ],
    );
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title={isEdit ? 'Edit pocket' : `Add pocket to ${parent.name}`} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <AppText variant="caption" tone="muted">
          {isEdit
            ? `A separate balance inside ${parent.name}.`
            : `A separate balance inside ${parent.name}, like savings or a goal. It shows on the ${parent.name} card and works like any other account.`}
        </AppText>

        {firstPocket ? (
          <TextField
            label={`Name for ${parent.name}'s current balance`}
            value={mainName}
            onChangeText={setMainName}
            placeholder="e.g. Wallet"
            maxLength={NAME_MAX}
            autoCapitalize="words"
            error={showErrors ? errors.mainName : undefined}
            helper={`Now ${money(balances[parent.id] ?? 0)}. Shown next to your pockets.`}
          />
        ) : null}

        <TextField
          label="Pocket name"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Savings, Emergency fund"
          maxLength={NAME_MAX}
          autoCapitalize="words"
          error={showErrors ? errors.name : undefined}
        />

        <AmountInput
          label="Starting balance"
          value={starting}
          onChangeText={setStarting}
          error={showErrors ? errors.starting : undefined}
          helper="Balance before tracking. 0 is fine."
        />

        <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <ListRow
            icon="lock-closed-outline"
            label="Set aside"
            hint="For savings: kept out of your spendable money."
            // Stored as `spendable`; the toggle shows the opposite.
            switchValue={!spendable}
            onSwitchChange={(v) => setSpendable(!v)}
          />
          {interestAllowed ? (
            <>
              <View style={[styles.sep, { backgroundColor: colors.separator }]} />
              <ListRow
                icon="trending-up"
                label="Earns interest"
                hint="Tally adds an estimate at the end of each month and reminds you to check it."
                switchValue={interestOn}
                onSwitchChange={setInterestOn}
              />
              {interestOn ? (
                <View style={styles.inner}>
                  <TextField
                    label="Interest rate (% per year)"
                    value={rate}
                    onChangeText={(t) => setRate(t.replace(/[^0-9.,]/g, '').slice(0, 6))}
                    placeholder="e.g. 3.5"
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    error={showErrors ? errors.rate : undefined}
                    helper="Only used for the estimate. Your bank app has the real amount."
                  />
                </View>
              ) : null}
            </>
          ) : null}
        </View>

        {movable.length > 0 ? (
          <View style={styles.block}>
            <AppText variant="micro" tone="subtle" style={styles.sectionTitle}>
              OR MOVE AN EXISTING CARD IN
            </AppText>
            <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {movable.map((a, i) => (
                <View key={a.id}>
                  {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                  <ListRow
                    left={<AccountCard account={a} size="mini" width={48} showBalance={false} />}
                    label={a.name}
                    hint={`${money(balances[a.id] ?? 0)} · history is kept`}
                    value="Make pocket"
                    onPress={() => confirmMove(a)}
                  />
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
      <StickyFooter>
        <Button label={isEdit ? 'Save changes' : 'Add pocket'} icon="checkmark" size="lg" onPress={save} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 140, gap: spacing.lg },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  inner: { padding: spacing.lg },
  block: { gap: spacing.sm },
  sectionTitle: { marginLeft: spacing.xs },
});
