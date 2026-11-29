import { Fragment, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { DueChargeCard } from '../../components/subscriptions/DueChargeCard';
import { MonthForecastCard } from '../../components/subscriptions/MonthForecastCard';
import { SubscriptionRow } from '../../components/subscriptions/SubscriptionRow';
import { AppText } from '../../components/ui/AppText';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { FADE_IN } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useDueCharges, useFx, useSortedSubscriptions, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { sortSubscriptions } from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import type { Subscription } from '../../types/models';

function openSubscription(sub: Subscription) {
  router.push({ pathname: '/subscription/[id]', params: { id: sub.id } });
}

const addSubscription = () => router.push('/subscription/new');

export default function SubscriptionsScreen() {
  const { colors } = useTheme();
  const today = useToday();
  const { active, paused, cancelled, all } = useSortedSubscriptions();
  const due = useDueCharges();
  const [showInactive, setShowInactive] = useState(false);
  const inactive = [...paused, ...cancelled];
  const home = useSettingsStore((s) => s.currency);
  const fx = useFx();
  // Charges waiting under "To confirm" are listed there; Active lists the rest, next charge first.
  const sortedActive = useMemo(() => {
    const shown = new Set(due.map((d) => d.subscription.id));
    return sortSubscriptions(
      active.filter((s) => !shown.has(s.id)),
      'due',
      home,
      fx,
    );
  }, [active, due, home, fx]);

  return (
    <Screen>
      <ScreenTitle
        title="Subscriptions"
        right={
          <IconButton icon="add" onPress={addSubscription} pressOnTouch accessibilityLabel="Add subscription" background={colors.accentSoft} color={colors.accent} />
        }
      />
      {all.length === 0 ? (
        <View style={styles.center}>
          <EmptyState
            icon="repeat"
            title="Track your subscriptions"
            message="Add Netflix, Spotify, your phone plan and the rest. Tally reminds you before each renewal and asks you to confirm every charge before it touches your balances."
            actionLabel="Add subscription"
            onAction={addSubscription}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]} showsVerticalScrollIndicator={false}>
          {/* Still due this month, yearly cost, and a warning when a card is short */}
          <MonthForecastCard />

          {/* Waiting for confirmation */}
          {due.length > 0 ? (
            <View style={styles.section}>
              <SectionTitle title="To confirm" count={due.reduce((n, d) => n + d.pendingCount, 0)} />
              <AppText variant="caption" tone="subtle" style={styles.sectionHint}>
                Nothing is recorded until you mark a charge as paid.
              </AppText>
              <View style={styles.dueList}>
                {due.map((d) => (
                  <Animated.View key={d.subscription.id} entering={FADE_IN}>
                    <DueChargeCard due={d} now={today} />
                  </Animated.View>
                ))}
              </View>
            </View>
          ) : null}


          {/* Active */}
          {sortedActive.length > 0 ? (
            <View style={styles.section}>
              <SectionTitle title="Active" />
              <Group items={sortedActive} now={today} countdown />
            </View>
          ) : null}

          {/* Paused & cancelled */}
          {inactive.length > 0 ? (
            <View style={styles.section}>
              <Pressable
                onPress={() => setShowInactive((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: showInactive }}
                accessibilityLabel={`Paused and cancelled, ${inactive.length}`}
                style={styles.toggle}
              >
                <AppText variant="bodyStrong" tone="muted" style={styles.flex}>
                  Paused & cancelled ({inactive.length})
                </AppText>
                <Icon name={showInactive ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
              </Pressable>
              {showInactive ? <Group items={inactive} now={today} /> : null}
            </View>
          ) : null}
        </ScrollView>
      )}

    </Screen>
  );
}

function Group({ items, now, countdown }: { items: Subscription[]; now: Date; countdown?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {items.map((s, i) => (
        <Fragment key={s.id}>
          {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
          <SubscriptionRow sub={s} onPress={openSubscription} now={now} countdown={countdown} />
        </Fragment>
      ))}
    </View>
  );
}

function SectionTitle({ title, count }: { title: string; count?: number }) {
  const { colors } = useTheme();
  return (
    <View style={styles.sectionTitle}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      {count ? (
        <View style={[styles.count, { backgroundColor: colors.warningSoft }]}>
          <AppText variant="caption" weight="700" tone="warning">
            {count}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', paddingBottom: 80 },
  content: { paddingHorizontal: spacing.xl },
  section: { marginTop: spacing.xxl, gap: spacing.sm },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sectionHint: { marginTop: -spacing.xs, marginLeft: spacing.xxs },
  count: { minWidth: 24, paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.pill, alignItems: 'center' },
  dueList: { gap: spacing.sm },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
});
