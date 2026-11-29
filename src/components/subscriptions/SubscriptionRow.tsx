import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { differenceInCalendarDays } from 'date-fns';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useAccountLabeler } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useHomeEstimate, useSubscriptionMoney } from '../../hooks/useSubscriptions';
import { useTheme } from '../../hooks/useTheme';
import { cycleLabel, cycleSuffix, isInTrial, nextChargeDate, relativeDay, subscriptionTitle } from '../../lib/subscriptions';
import { useAccountsStore } from '../../store/accountsStore';
import { useSettingsStore } from '../../store/settingsStore';
import type { Subscription } from '../../types/models';
import { AppText } from '../ui/AppText';
import { SubscriptionAvatar } from './SubscriptionAvatar';

/** Next charges this many days away (or fewer) are highlighted. */
const SOON_DAYS = 3;

interface Props {
  sub: Subscription;
  onPress: (sub: Subscription) => void;
  now?: Date;
  /** Show the billing cycle instead of the card name (when the card is already obvious from context). */
  hideAccount?: boolean;
  /** Leave out the "≈ ₱…" home-currency estimate for foreign prices. */
  hideEstimate?: boolean;
  /** Show only a countdown to the next charge ("in 19 days") instead of the price and date. */
  countdown?: boolean;
}

/** "Today", "Tomorrow", "in 19 days" (falls back to relativeDay for past dates). */
function countdownLabel(next: Date, today: Date): string {
  const d = differenceInCalendarDays(next, today);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  return d > 1 ? `in ${d} days` : relativeDay(next, today);
}

export function StatusBadge({ label, tone }: { label: string; tone: 'warning' | 'muted' | 'transfer' }) {
  const { colors } = useTheme();
  const fg = tone === 'warning' ? colors.warning : tone === 'transfer' ? colors.transfer : colors.textMuted;
  const bg = tone === 'warning' ? colors.warningSoft : tone === 'transfer' ? colors.transferSoft : colors.surfaceAlt;
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <AppText variant="micro" color={fg} maxFontSizeMultiplier={1.2}>
        {label.toUpperCase()}
      </AppText>
    </View>
  );
}

export const SubscriptionRow = memo(function SubscriptionRow({ sub, onPress, now, hideAccount, hideEstimate, countdown }: Props) {
  const { colors } = useTheme();
  const price = useSubscriptionMoney();
  const money = useMoney();
  const estimateOf = useHomeEstimate();
  const foreign = useSettingsStore((s) => (sub.currency ?? s.currency) !== s.currency);
  const estimate = foreign && !hideEstimate && sub.status === 'active' ? estimateOf(sub) : null;
  const account = useAccountsStore((s) => s.accounts.find((a) => a.id === sub.accountId));
  const accountLabel = useAccountLabeler();
  const today = now ?? new Date();
  const inactive = sub.status !== 'active';
  const trial = !inactive && isInTrial(sub, today);
  const next = sub.status === 'active' ? nextChargeDate(sub) : null;
  const when = next ? relativeDay(next, today) : sub.status === 'paused' ? 'Paused' : 'Cancelled';
  // Charges in the next few days stand out (this replaced the separate "Upcoming" section).
  const soon = next !== null && differenceInCalendarDays(next, today) <= SOON_DAYS;

  return (
    <Pressable
      onPress={() => onPress(sub)}
      accessibilityRole="button"
      accessibilityLabel={`${subscriptionTitle(sub)}, ${price(sub)} ${cycleLabel(sub.cycle, sub.interval)}, ${
        sub.status === 'active' ? `next charge ${when}` : when
      }${trial ? ', free trial' : ''}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfacePressed : colors.surface }]}
    >
      <SubscriptionAvatar name={sub.name} muted={inactive} />
      <View style={styles.middle}>
        <View style={styles.titleRow}>
          <AppText variant="bodyStrong" numberOfLines={1} style={styles.shrink} color={inactive ? colors.textMuted : colors.text}>
            {sub.name}
            {sub.plan ? (
              <AppText variant="caption" tone="subtle">
                {` ${sub.plan}`}
              </AppText>
            ) : null}
          </AppText>
          {trial ? <StatusBadge label="Trial" tone="transfer" /> : null}
        </View>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {/* The billing cycle is already in the price suffix (/mo, /yr). */}
          {hideAccount ? cycleLabel(sub.cycle, sub.interval) : accountLabel(account, 'No card')}
        </AppText>
      </View>
      {countdown && next ? (
        <AppText variant="caption" tone={soon ? 'accent' : 'subtle'} weight={soon ? '700' : '600'} numberOfLines={1}>
          {countdownLabel(next, today)}
        </AppText>
      ) : (
        <View style={styles.right}>
          <AppText variant="bodyStrong" tabular numberOfLines={1} color={inactive ? colors.textMuted : colors.text}>
            {price(sub)}
            <AppText variant="caption" tone="subtle">
              {cycleSuffix(sub.cycle, sub.interval)}
            </AppText>
          </AppText>
          <AppText variant="caption" tone="subtle" numberOfLines={1}>
            {estimate !== null ? `≈ ${money(estimate)} · ` : ''}
            <AppText variant="caption" tone={soon ? 'accent' : 'subtle'} weight={soon ? '700' : undefined}>
              {when}
            </AppText>
          </AppText>
        </View>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: HIT_TARGET + 20,
  },
  middle: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '45%' },
  badge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.sm },
});
