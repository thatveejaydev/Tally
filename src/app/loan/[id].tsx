import { useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { router, useLocalSearchParams } from 'expo-router';
import { format } from 'date-fns';
import { SubscriptionAvatar } from '../../components/subscriptions/SubscriptionAvatar';
import { StatusBadge } from '../../components/subscriptions/SubscriptionRow';
import { GroupedTransactions } from '../../components/transactions/GroupedTransactions';
import { closeOpenSwipeRow } from '../../components/transactions/SwipeableTransactionRow';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon, type IconName } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { radius, spacing } from '../../constants/theme';
import { useLoanSummary } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { deleteLoanWithUndo, reopenLoan, writeOffWithUndo } from '../../lib/loanActions';
import { isClosed, isLoanPrincipal, loanStatusText, type LoanSummary } from '../../lib/loans';
import { sortNewestFirst } from '../../lib/selectors';
import { useTransactionsStore } from '../../store/transactionsStore';

export default function LoanDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const summary = useLoanSummary(id);
  if (!summary) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Loan" leading="back" />
        <EmptyState icon="people-outline" title="Loan not found" message="It may have been deleted." />
      </View>
    );
  }
  return <Detail summary={summary} />;
}

function Detail({ summary }: { summary: LoanSummary }) {
  const { colors } = useTheme();
  const money = useMoney();
  const { loan, status, lent, repaid, remaining } = summary;
  const closed = isClosed(summary);
  const transactions = useTransactionsStore((s) => s.transactions);
  const history = useMemo(() => sortNewestFirst(transactions.filter((t) => t.loanId === loan.id)), [transactions, loan.id]);
  const entries = history.filter(isLoanPrincipal).length;
  const progress = lent > 0 ? Math.min(1, repaid / lent) : 0;
  const statusText = loanStatusText(summary);

  const openRepay = () => router.push({ pathname: '/loan/repay', params: { id: loan.id } });

  const confirmWriteOff = () => {
    haptic.warning();
    Alert.alert(
      `Write off ${money(remaining)}?`,
      `Use this when you don't expect ${loan.person} to pay the rest. The loan closes and reminders stop.\n\nYour card balances don't change (the money already left), and it isn't counted as spending. It shows as written off in your lending figures.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Write off', style: 'destructive', onPress: () => writeOffWithUndo(loan.id) },
      ],
    );
  };

  const confirmDelete = () => {
    haptic.warning();
    Alert.alert(
      `Delete loan to ${loan.person}?`,
      entries > 0
        ? `Its ${entries} lending and repayment ${entries === 1 ? 'entry is' : 'entries are'} deleted too, so your card balances go back to how they were before. To keep the history, use Write off instead.`
        : 'It is removed completely.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            router.back();
            deleteLoanWithUndo(loan.id);
          },
        },
      ],
    );
  };

  return (
    <View style={styles.flex}>
      <ModalHeader
        title={loan.person}
        leading="back"
        right={<IconButton icon="create-outline" onPress={() => router.push({ pathname: '/loan/edit', params: { id: loan.id } })} accessibilityLabel="Edit loan" />}
      />
      <ScrollView contentContainerStyle={styles.content} onScrollBeginDrag={closeOpenSwipeRow}>
        <View style={styles.hero}>
          <SubscriptionAvatar name={loan.person} size={64} muted={closed} />
          <AppText variant="caption" tone="muted">
            {closed ? 'Lent' : 'Still owes you'}
          </AppText>
          <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
            {money(closed ? lent : remaining)}
          </AppText>
          <View style={styles.badges}>
            {status === 'overdue' ? <StatusBadge label={statusText} tone="warning" /> : null}
            {status === 'paid' ? <StatusBadge label="Paid" tone="transfer" /> : null}
            {status === 'writtenOff' ? <StatusBadge label="Written off" tone="muted" /> : null}
          </View>
        </View>

        {lent > 0 ? (
          <View style={styles.progressBlock} accessible accessibilityLabel={`${money(repaid)} of ${money(lent)} repaid`}>
            <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
              <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: colors.income }]} />
            </View>
            <AppText variant="caption" tone="subtle" tabular>
              {money(repaid)} of {money(lent)} repaid
            </AppText>
          </View>
        ) : null}

        {!closed ? (
          <Button label="Record repayment" icon="checkmark" size="lg" color={colors.income} onPress={openRepay} style={styles.primary} />
        ) : null}

        <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Stat
            label="Due"
            value={loan.dueDate && summary.due ? `${format(summary.due, 'EEE, MMM d, yyyy')}${closed ? '' : ` · ${statusText}`}` : 'No due date'}
            color={status === 'overdue' ? colors.danger : undefined}
          />
          <Divider />
          <View style={styles.statRow}>
            <Stat label="Lent" value={money(lent)} />
            <Stat label="Repaid" value={money(repaid)} />
          </View>
          {(loan.openingAmount ?? 0) > 0 ? (
            <>
              <Divider />
              <Stat label="Owed before tracking" value={money(loan.openingAmount ?? 0)} />
            </>
          ) : null}
          {summary.writtenOff > 0 ? (
            <>
              <Divider />
              <Stat label="Written off" value={`${money(summary.writtenOff)} · ${format(new Date(loan.writtenOffAt!), 'MMM d, yyyy')}`} />
            </>
          ) : null}
          {loan.note ? (
            <>
              <Divider />
              <Stat label="Note" value={loan.note} multiline />
            </>
          ) : null}
        </View>

        <View style={styles.actions}>
          {status === 'writtenOff' ? (
            <Action icon="refresh" label="Reopen" onPress={() => reopenLoan(loan.id)} />
          ) : !closed ? (
            <Action icon="close-circle" label="Write off" onPress={confirmWriteOff} />
          ) : null}
          <Action icon="trash" label="Delete" onPress={confirmDelete} destructive />
        </View>

        <AppText variant="heading" style={styles.sectionTitle}>
          History
        </AppText>
        {history.length === 0 ? (
          <EmptyState compact icon="receipt-outline" title="Nothing recorded yet" message="Money you lend and get back from this loan shows up here." />
        ) : (
          <GroupedTransactions transactions={history} />
        )}
      </ScrollView>
    </View>
  );
}

function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.separator }]} />;
}

function Stat({ label, value, multiline, color }: { label: string; value: string; multiline?: boolean; color?: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="bodyStrong" tabular color={color} numberOfLines={multiline ? undefined : 1}>
        {value}
      </AppText>
    </View>
  );
}

function Action({ icon, label, onPress, destructive }: { icon: IconName; label: string; onPress: () => void; destructive?: boolean }) {
  const { colors } = useTheme();
  const fg = destructive ? colors.danger : colors.accent;
  return (
    <PressableScale
      onPress={onPress}
      hapticFeedback="light"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.action, { backgroundColor: destructive ? colors.dangerSoft : colors.accentSoft }]}
    >
      <Icon name={icon} size={22} color={fg} />
      <AppText variant="caption" weight="600" color={fg}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  hero: { alignItems: 'center', gap: spacing.xs, marginTop: spacing.sm, marginBottom: spacing.lg },
  badges: { flexDirection: 'row', gap: spacing.xs },
  progressBlock: { gap: spacing.xs, marginBottom: spacing.lg },
  track: { height: 8, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  primary: { marginBottom: spacing.lg },
  stats: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.lg },
  stat: { flex: 1, gap: 2 },
  divider: { height: StyleSheet.hairlineWidth },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  action: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 68, borderRadius: radius.lg },
  sectionTitle: { marginTop: spacing.xxl, marginBottom: spacing.xs },
});
