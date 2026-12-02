import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LoanRow } from '../components/loans/LoanRow';
import { AppText } from '../components/ui/AppText';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { IconButton } from '../components/ui/IconButton';
import { ModalHeader } from '../components/ui/ModalHeader';
import { PressableScale } from '../components/ui/PressableScale';
import { radius, spacing } from '../constants/theme';
import { useLoanGroups, useOwedTotals } from '../hooks/useLoans';
import { useMoney } from '../hooks/useMoney';
import { useTheme } from '../hooks/useTheme';
import type { LoanSummary } from '../lib/loans';

const newLoan = () => router.push('/loan/new');

/** Everyone who owes you: overdue first, then due soon, open, and paid or written off. */
export default function LoansScreen() {
  const { colors } = useTheme();
  const money = useMoney();
  const groups = useLoanGroups();
  const totals = useOwedTotals();
  const [showClosed, setShowClosed] = useState(false);
  const empty = groups.overdue.length + groups.dueSoon.length + groups.open.length + groups.closed.length === 0;

  return (
    <View style={styles.flex}>
      <ModalHeader
        title="Loans"
        leading="back"
        right={<IconButton icon="add" onPress={newLoan} accessibilityLabel="Add loan" background={colors.accentSoft} color={colors.accent} />}
      />
      {empty ? (
        <EmptyState
          icon="people-outline"
          title="No loans yet"
          message="When you lend someone money, record it here. Tally keeps track of what they still owe and reminds you when it's due."
          actionLabel="Add loan"
          onAction={newLoan}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <AppText variant="caption" tone="muted">
              Owed to you
            </AppText>
            <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
              {money(totals.outstanding)}
            </AppText>
            <AppText variant="caption" tone="subtle">
              {totals.openCount === 0 ? 'Nothing owed right now' : `${totals.openCount} open ${totals.openCount === 1 ? 'loan' : 'loans'}`}
              {' · not part of your total balance'}
            </AppText>
            {totals.overdueCount > 0 ? (
              <View style={[styles.banner, { backgroundColor: colors.dangerSoft }]}>
                <Icon name="alert-circle" size={16} color={colors.danger} />
                <AppText variant="caption" color={colors.danger} style={styles.flex}>
                  {money(totals.overdue)} overdue from {totals.overdueCount} {totals.overdueCount === 1 ? 'person' : 'people'}
                </AppText>
              </View>
            ) : null}
          </View>

          <Section title="Overdue" items={groups.overdue} />
          <Section title="Due soon" items={groups.dueSoon} />
          <Section title="Open" items={groups.open} />

          {groups.closed.length > 0 ? (
            <View style={styles.section}>
              <PressableScale
                onPress={() => setShowClosed((v) => !v)}
                hapticFeedback="selection"
                accessibilityRole="button"
                accessibilityState={{ expanded: showClosed }}
                accessibilityLabel={`Paid and closed, ${groups.closed.length}`}
                style={styles.closedHeader}
              >
                <AppText variant="micro" tone="subtle" style={styles.flex}>
                  {`PAID & CLOSED · ${groups.closed.length}`}
                </AppText>
                <Icon name={showClosed ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSubtle} />
              </PressableScale>
              {showClosed ? (
                <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {groups.closed.map((s) => (
                    <LoanRow key={s.loan.id} summary={s} />
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

function Section({ title, items }: { title: string; items: LoanSummary[] }) {
  const { colors } = useTheme();
  if (items.length === 0) return null;
  return (
    <View style={styles.section}>
      <AppText variant="micro" tone="subtle" accessibilityRole="header" style={styles.sectionTitle}>
        {title.toUpperCase()}
      </AppText>
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {items.map((s) => (
          <LoanRow key={s.loan.id} summary={s} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60, gap: spacing.xl },
  summary: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.xs },
  banner: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, marginTop: spacing.sm },
  section: { gap: spacing.sm },
  sectionTitle: { marginLeft: spacing.xs },
  closedHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 36, paddingHorizontal: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg },
});
