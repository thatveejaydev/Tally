import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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

interface Props {
  sub: Subscription;
  onPress: (sub: Subscription) => void;
  now?: Date;
  /** Show the billing cycle instead of the card name (when the card is already obvious from context). */
  hideAccount?: boolean;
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

export const SubscriptionRow = memo(function SubscriptionRow({ sub, onPress, now, hideAccount }: Props) {
  const { colors } = useTheme();
  const price = useSubscriptionMoney();
  const money = useMoney();
  const estimateOf = useHomeEstimate();
  const foreign = useSettingsStore((s) => (sub.currency ?? s.currency) !== s.currency);
  const estimate = foreign && sub.status === 'active' ? estimateOf(sub) : null;
  const account = useAccountsStore((s) => s.accounts.find((a) => a.id === sub.accountId));
  const accountLabel = useAccountLabeler();
  const today = now ?? new Date();
  const inactive = sub.status !== 'active';
  const trial = !inactive && isInTrial(sub, today);
  const when = sub.status === 'active' ? relativeDay(nextChargeDate(sub), today) : sub.status === 'paused' ? 'Paused' : 'Cancelled';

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
      <View style={styles.right}>
        <AppText variant="bodyStrong" tabular numberOfLines={1} color={inactive ? colors.textMuted : colors.text}>
          {price(sub)}
          <AppText variant="caption" tone="subtle">
            {cycleSuffix(sub.cycle, sub.interval)}
          </AppText>
        </AppText>
        <AppText variant="caption" tone="subtle" numberOfLines={1}>
          {estimate !== null ? `≈ ${money(estimate)} · ` : ''}
          {when}
        </AppText>
      </View>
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
