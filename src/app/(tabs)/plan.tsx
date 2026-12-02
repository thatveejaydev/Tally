import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { AppText } from '../../components/ui/AppText';
import { Icon, type IconName } from '../../components/ui/Icon';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { radius, spacing } from '../../constants/theme';
import { useOwedTotals } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useDueCount, useFx, useMonthlyTotalText, useSortedSubscriptions } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { totalMonthlyCost } from '../../lib/subscriptions';
import { useLoansStore } from '../../store/loansStore';
import { useSettingsStore } from '../../store/settingsStore';

/** Hub for money with a schedule: subscriptions and loans, each opening its own screen. */
export default function PlanScreen() {
  return (
    <Screen>
      <ScreenTitle title="Plan" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]} showsVerticalScrollIndicator={false}>
        <SubscriptionsTile />
        <LoansTile />
      </ScrollView>
    </Screen>
  );
}

function SubscriptionsTile() {
  const { colors } = useTheme();
  const { active, all } = useSortedSubscriptions();
  const dueCount = useDueCount();
  const home = useSettingsStore((s) => s.currency);
  const fx = useFx();
  const totalText = useMonthlyTotalText();
  const monthly = totalText(totalMonthlyCost(active, home, fx), { mask: true });

  return (
    <Tile
      href="/subscriptions"
      title="Subscriptions"
      subtitle="Recurring bills & renewals"
      icon="repeat"
      iconColor={colors.accent}
      iconBackground={colors.accentSoft}
      empty={all.length === 0}
      emptyTitle="No subscriptions yet"
      emptyMessage="Track recurring bills and confirm each charge before it touches your balances."
      label="Monthly total"
      figure={`${monthly}/mo`}
      meta={`${active.length} active`}
      pill={dueCount > 0 ? <Pill text={`${dueCount} to confirm`} color={colors.warning} background={colors.warningSoft} /> : null}
      a11y={`Subscriptions, ${monthly} a month, ${active.length} active${dueCount > 0 ? `, ${dueCount} to confirm` : ''}`}
    />
  );
}

function LoansTile() {
  const { colors } = useTheme();
  const money = useMoney();
  const hasLoans = useLoansStore((s) => s.loans.length > 0);
  const totals = useOwedTotals();
  const owed = money(totals.outstanding, { mask: true });

  return (
    <Tile
      href="/loans"
      title="Loans"
      subtitle="Money lent to people"
      icon="people"
      iconColor={colors.transfer}
      iconBackground={colors.transferSoft}
      empty={!hasLoans}
      emptyTitle="No loans yet"
      emptyMessage="Keep track of money you lend and get reminded when it's due."
      label="Owed to you"
      figure={owed}
      meta={totals.openCount === 0 ? 'Everyone has paid you back' : `${totals.openCount} open`}
      pill={
        totals.overdueCount > 0 ? (
          <Pill text={`${totals.overdueCount} overdue`} icon="alert-circle" color={colors.danger} background={colors.dangerSoft} />
        ) : null
      }
      a11y={`Loans, ${owed} owed to you, ${totals.openCount} open${totals.overdueCount > 0 ? `, ${totals.overdueCount} overdue` : ''}`}
    />
  );
}

interface TileProps {
  href: Href;
  title: string;
  subtitle: string;
  icon: IconName;
  iconColor: string;
  iconBackground: string;
  empty: boolean;
  emptyTitle: string;
  emptyMessage: string;
  label: string;
  figure: string;
  meta: string;
  pill: ReactNode;
  a11y: string;
}

function Tile(p: TileProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={() => router.push(p.href)}
      hapticFeedback="selection"
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={p.empty ? `${p.title}, ${p.emptyTitle}` : p.a11y}
      accessibilityHint={`Opens ${p.title.toLowerCase()}`}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={styles.head}>
        <View style={[styles.icon, { backgroundColor: p.iconBackground }]}>
          <Icon name={p.icon} size={20} color={p.iconColor} />
        </View>
        <View style={styles.flex}>
          <AppText variant="subheading">{p.title}</AppText>
          {p.empty ? null : (
            <AppText variant="caption" tone="subtle">
              {p.subtitle}
            </AppText>
          )}
        </View>
        <Icon name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
      <View style={[styles.divider, { backgroundColor: colors.separator }]} />
      {p.empty ? (
        <View style={styles.stats}>
          <AppText variant="bodyStrong">{p.emptyTitle}</AppText>
          <AppText variant="caption" tone="muted">
            {p.emptyMessage}
          </AppText>
        </View>
      ) : (
        <View style={styles.stats}>
          <AppText variant="caption" tone="muted">
            {p.label}
          </AppText>
          <AppText variant="title" tabular numberOfLines={1} adjustsFontSizeToFit>
            {p.figure}
          </AppText>
          <View style={styles.metaRow}>
            <AppText variant="caption" tone="muted">
              {p.meta}
            </AppText>
            {p.pill}
          </View>
        </View>
      )}
    </PressableScale>
  );
}

function Pill({ text, icon, color, background }: { text: string; icon?: IconName; color: string; background: string }) {
  return (
    <View style={[styles.pill, { backgroundColor: background }]}>
      {icon ? <Icon name={icon} size={13} color={color} /> : null}
      <AppText variant="caption" weight="700" color={color}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.md },
  tile: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, padding: spacing.lg, gap: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  divider: { height: StyleSheet.hairlineWidth },
  stats: { gap: spacing.xxs },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xxs },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 2, borderRadius: radius.pill },
});
