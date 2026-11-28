import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { FADE_IN } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useDueCharges, useRemindedCharges, useSubscriptionMoney, useToday } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { relativeDay, subscriptionTitle } from '../../lib/subscriptions';
import type { Subscription } from '../../types/models';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { openPayment } from './DueChargeCard';
import { SubscriptionAvatar } from './SubscriptionAvatar';

const MAX_ROWS = 3;

interface Item {
  sub: Subscription;
  date: Date;
  due: boolean;
  trial: boolean;
}

/** Reminders list: charges waiting for confirmation, then renewals and trials whose reminder has gone off. */
export function UpcomingSubscriptions() {
  const { colors } = useTheme();
  const price = useSubscriptionMoney();
  const today = useToday();
  const due = useDueCharges();
  const upcoming = useRemindedCharges();

  const items: Item[] = [
    ...due.map((d) => ({ sub: d.subscription, date: d.date, due: true, trial: false })),
    ...upcoming.map((u) => ({ sub: u.subscription, date: u.date, due: false, trial: u.trial })),
  ];
  if (items.length === 0) return null;
  const hidden = items.length - MAX_ROWS;

  return (
    <Animated.View entering={FADE_IN} style={[styles.box, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Icon name="repeat" size={16} color={colors.textMuted} />
        <AppText variant="bodyStrong" style={styles.flex} accessibilityRole="header">
          {due.length > 0 ? 'Subscriptions to confirm' : 'Renewing soon'}
        </AppText>
        <PressableScale
          onPress={() => router.navigate('/subscriptions')}
          hapticFeedback="selection"
          accessibilityRole="link"
          accessibilityLabel="See all subscriptions"
          style={styles.seeAll}
        >
          <AppText variant="caption" weight="700" tone="accent">
            See all
          </AppText>
          <Icon name="chevron-forward" size={14} color={colors.accent} />
        </PressableScale>
      </View>
      {items.slice(0, MAX_ROWS).map(({ sub, date, due: isDue, trial }) => {
        const when = relativeDay(date, today);
        return (
          <Pressable
            key={sub.id}
            onPress={() =>
              isDue ? openPayment(sub.id) : router.push({ pathname: '/subscription/[id]', params: { id: sub.id } })
            }
            accessibilityRole="button"
            accessibilityLabel={`${subscriptionTitle(sub)}, ${price(sub)}, ${isDue ? `due ${when}, tap to confirm` : trial ? `trial ends ${when}` : when}`}
            style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
          >
            <SubscriptionAvatar name={sub.name} size={32} />
            <AppText variant="body" numberOfLines={1} style={styles.flex}>
              {subscriptionTitle(sub)}
            </AppText>
            {isDue ? (
              <View style={[styles.dueTag, { backgroundColor: colors.warningSoft }]}>
                <AppText variant="micro" tone="warning">
                  {when === 'Today' ? 'DUE TODAY' : 'OVERDUE'}
                </AppText>
              </View>
            ) : (
              <AppText variant="caption" tone="subtle">
                {trial ? `Trial ends ${when.toLowerCase()}` : when}
              </AppText>
            )}
            <AppText variant="bodyStrong" tabular numberOfLines={1}>
              {price(sub)}
            </AppText>
          </Pressable>
        );
      })}
      {hidden > 0 ? (
        <AppText variant="caption" tone="subtle" style={styles.more}>
          +{hidden} more
        </AppText>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: {
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, minHeight: 36 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingLeft: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, minHeight: 48 },
  dueTag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm },
  more: { paddingHorizontal: spacing.lg, paddingTop: spacing.xs },
  flex: { flex: 1 },
});
