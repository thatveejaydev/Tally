import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { AppText } from '../../components/ui/AppText';
import { Icon, type IconName } from '../../components/ui/Icon';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { radius, spacing } from '../../constants/theme';
import { isSystemCategory } from '../../constants/categories';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useOwedTotals } from '../../hooks/useLoans';
import { useMoney } from '../../hooks/useMoney';
import { useDueCount, useFx, useMonthlyTotalText, useSortedSubscriptions } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { totalMonthlyCost } from '../../lib/subscriptions';
import { useCategoriesStore } from '../../store/categoriesStore';
import { useLoansStore } from '../../store/loansStore';
import { useSettingsStore } from '../../store/settingsStore';

/** Hub tiles in a 2×2 grid, each opening its own screen. */
export default function ManageScreen() {
  return (
    <Screen>
      <ScreenTitle title="Manage" />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]} showsVerticalScrollIndicator={false}>
        <View style={styles.row}>
          <AccountsTile />
          <CategoriesTile />
        </View>
        <View style={styles.row}>
          <SubscriptionsTile />
          <LoansTile />
        </View>
      </ScrollView>
    </Screen>
  );
}

function AccountsTile() {
  const { colors } = useTheme();
  const { cards } = useSortedAccounts();
  const meta = cards.length === 0 ? 'None yet' : `${cards.length} ${cards.length === 1 ? 'account' : 'accounts'}`;
  return <Tile href="/cards" title="Accounts" icon="card" iconColor={colors.income} iconBackground={colors.incomeSoft} meta={meta} />;
}

function CategoriesTile() {
  const { colors } = useTheme();
  const count = useCategoriesStore((s) => s.categories.filter((c) => !isSystemCategory(c.id)).length);
  return (
    <Tile
      href="/categories"
      title="Categories"
      icon="pricetags"
      iconColor={colors.expense}
      iconBackground={colors.expenseSoft}
      meta={`${count} ${count === 1 ? 'category' : 'categories'}`}
    />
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
      icon="repeat"
      iconColor={colors.accent}
      iconBackground={colors.accentSoft}
      meta={all.length === 0 ? 'None yet' : `${monthly}/mo`}
      pill={dueCount > 0 ? <Pill text={`${dueCount} to confirm`} color={colors.warning} background={colors.warningSoft} /> : null}
    />
  );
}

function LoansTile() {
  const { colors } = useTheme();
  const money = useMoney();
  const hasLoans = useLoansStore((s) => s.loans.length > 0);
  const totals = useOwedTotals();

  return (
    <Tile
      href="/loans"
      title="Loans"
      icon="people"
      iconColor={colors.transfer}
      iconBackground={colors.transferSoft}
      meta={!hasLoans ? 'None yet' : totals.openCount === 0 ? 'All paid back' : `${money(totals.outstanding, { mask: true })} owed`}
      pill={
        totals.overdueCount > 0 ? (
          <Pill text={`${totals.overdueCount} overdue`} icon="alert-circle" color={colors.danger} background={colors.dangerSoft} />
        ) : null
      }
    />
  );
}

interface TileProps {
  href: Href;
  title: string;
  icon: IconName;
  iconColor: string;
  iconBackground: string;
  meta: string;
  pill?: ReactNode;
}

function Tile(p: TileProps) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={() => router.push(p.href)}
      hapticFeedback="selection"
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${p.title}, ${p.meta}`}
      accessibilityHint={`Opens ${p.title.toLowerCase()}`}
      style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <View style={[styles.icon, { backgroundColor: p.iconBackground }]}>
        <Icon name={p.icon} size={20} color={p.iconColor} />
      </View>
      <View style={styles.text}>
        <AppText variant="subheading" numberOfLines={1} adjustsFontSizeToFit>
          {p.title}
        </AppText>
        <AppText variant="caption" tone="muted" tabular numberOfLines={1}>
          {p.meta}
        </AppText>
        {p.pill ? <View style={styles.pillRow}>{p.pill}</View> : null}
      </View>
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
  content: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  tile: {
    flex: 1,
    minHeight: 132,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  text: { gap: spacing.xxs },
  pillRow: { flexDirection: 'row', marginTop: spacing.xxs },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 2, borderRadius: radius.pill },
});
