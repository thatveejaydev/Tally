import { Fragment, useState } from 'react';
import { StyleSheet, View } from 'react-native';
// Gesture-aware: scrolling inside a sheet doesn't drag the sheet closed.
import { ScrollView } from 'react-native-gesture-handler';
import { router } from 'expo-router';
import { radius, spacing } from '../../constants/theme';
import { useFx, useMonthlyTotalText } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { format } from '../../lib/dates';
import { nextChargeDate, totalMonthlyCost } from '../../lib/subscriptions';
import { useSettingsStore } from '../../store/settingsStore';
import type { Subscription } from '../../types/models';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { SubscriptionAvatar } from './SubscriptionAvatar';
import { SubscriptionRow } from './SubscriptionRow';

const MAX_AVATARS = 3;

/**
 * Card details: one "2 subscriptions ›" row that opens a sheet with the card's subscriptions.
 * Renders nothing when the card has none.
 */
export function CardSubscriptions({ subscriptions, cardName }: { subscriptions: Subscription[]; cardName: string }) {
  const { colors } = useTheme();
  const home = useSettingsStore((s) => s.currency);
  const fx = useFx();
  const [open, setOpen] = useState(false);
  const totalText = useMonthlyTotalText();

  if (subscriptions.length === 0) return null;

  const active = subscriptions.filter((s) => s.status === 'active');
  const perMonth = totalMonthlyCost(active, home, fx);
  const next = active.map(nextChargeDate).sort((a, b) => a.getTime() - b.getTime())[0];
  // A monthly total is always an estimate (yearly plans spread over months, exchange rates).
  const approx = '≈ ';
  const summary =
    active.length > 0
      ? `${approx}${totalText(perMonth)}/mo${next ? ` · next ${format(next, 'MMM d')}` : ''}`
      : 'None active';
  const count = `${subscriptions.length} subscription${subscriptions.length === 1 ? '' : 's'}`;

  const openSub = (s: Subscription) => {
    setOpen(false);
    router.push({ pathname: '/subscription/[id]', params: { id: s.id } });
  };

  return (
    <>
      <PressableScale
        onPress={() => setOpen(true)}
        scaleTo={0.98}
        hapticFeedback="selection"
        accessibilityRole="button"
        accessibilityLabel={`${count}, ${summary}`}
        accessibilityHint="Shows the subscriptions charged to this card"
        style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
      >
        <View style={styles.avatars}>
          {subscriptions.slice(0, MAX_AVATARS).map((s, i) => (
            <View key={s.id} style={[styles.avatar, i > 0 && styles.overlap, { borderColor: colors.surface }]}>
              <SubscriptionAvatar name={s.name} size={28} muted={s.status !== 'active'} />
            </View>
          ))}
        </View>
        <View style={styles.flex}>
          <AppText variant="bodyStrong">{count}</AppText>
          <AppText variant="caption" tone="subtle" tabular numberOfLines={1}>
            {summary}
          </AppText>
        </View>
        <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
      </PressableScale>

      <BottomSheet
        visible={open}
        title={`Subscriptions on ${cardName}`}
        message={active.length > 0 ? `${approx}${totalText(perMonth)}/mo charged to this card` : undefined}
        onClose={() => setOpen(false)}
      >
        <ScrollView style={styles.list}>
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {subscriptions.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                <SubscriptionRow hideAccount hideEstimate sub={s} onPress={openSub} />
              </Fragment>
            ))}
          </View>
        </ScrollView>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatars: { flexDirection: 'row' },
  avatar: { borderWidth: 2, borderRadius: 16 },
  overlap: { marginLeft: -10 },
  list: { maxHeight: 420 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
