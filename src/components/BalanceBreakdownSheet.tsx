import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../constants/theme';
import { useAccountLabeler, useSortedAccounts, useSpendableSplit } from '../hooks/useBalances';
import { useMoney } from '../hooks/useMoney';
import { useTheme } from '../hooks/useTheme';
import { isSpendable } from '../lib/pockets';
import { useUIStore } from '../store/uiStore';
import { AppText } from './ui/AppText';
import { Icon } from './ui/Icon';
import { PressableScale } from './ui/PressableScale';
import { BottomSheet } from './ui/BottomSheet';

interface Props {
  visible: boolean;
  total: number;
  onClose: () => void;
}

/** Overview (tap the greeting): the total balance, the hide-balances toggle, and what the total is made of. */
export function BalanceBreakdownSheet({ visible, total, onClose }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const balancesHidden = useUIStore((s) => s.balancesHidden);
  const toggleHidden = useUIStore((s) => s.toggleBalancesHidden);
  const split = useSpendableSplit();
  const label = useAccountLabeler();
  const { active, cards } = useSortedAccounts();
  const setAside = useMemo(() => active.filter((a) => !isSpendable(a)).map((a) => label(a)), [active, label]);

  // Bar shares; negative parts (e.g. card debt) don't take up room.
  // Hide the bar while balances are masked so relative shares and zero sides aren't leaked.
  const s = Math.max(0, split.spendable);
  const a = Math.max(0, split.saved);
  const hasBar = !balancesHidden && s + a > 0;

  const totalText = money(total, { mask: true });
  const spendableText = money(split.spendable, { mask: true });
  const savedText = money(split.saved, { mask: true });

  return (
    <BottomSheet visible={visible} title="Balance breakdown" onClose={onClose}>
      <View>
        <View style={styles.totalLabelRow}>
          <AppText variant="caption" tone="subtle">
            Total balance
          </AppText>
          <PressableScale
            onPress={toggleHidden}
            hapticFeedback="selection"
            scaleTo={0.9}
            hitSlop={14}
            accessibilityRole="button"
            accessibilityLabel={balancesHidden ? 'Show balances' : 'Hide balances'}
            style={styles.eye}
          >
            <Icon name={balancesHidden ? 'eye-off-outline' : 'eye-outline'} size={16} color={colors.textSubtle} />
          </PressableScale>
        </View>
        <AppText variant="hero" tabular numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} accessibilityLabel={`Total balance ${totalText}`}>
          {totalText}
        </AppText>
        <AppText variant="caption" tone="muted">
          Across {cards.length} card{cards.length === 1 ? '' : 's'}
        </AppText>
      </View>

      {hasBar ? (
        <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {s > 0 ? <View style={{ flex: s, backgroundColor: colors.transfer }} /> : null}
          {a > 0 ? <View style={{ flex: a, backgroundColor: colors.income }} /> : null}
        </View>
      ) : null}

      <View>
        <Row color={colors.transfer} title="Spendable" hint="Wallets, banks and cash" value={spendableText} />
        <View style={[styles.sep, { backgroundColor: colors.separator }]} />
        <Row
          color={colors.income}
          title="Set aside"
          hint={setAside.length > 0 ? setAside.join(', ') : 'Nothing set aside yet'}
          value={savedText}
        />
      </View>
    </BottomSheet>
  );
}

function Row({ color, title, hint, value }: { color: string; title: string; hint: string; value: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`${title}, ${value}. ${hint}`}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText variant="caption" tone="subtle" numberOfLines={2}>
          {hint}
        </AppText>
      </View>
      <AppText variant="bodyStrong" tabular numberOfLines={1}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  totalLabelRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  eye: { padding: 2 },
  bar: { flexDirection: 'row', height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  dot: { width: 10, height: 10, borderRadius: 3 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 22 },
});
