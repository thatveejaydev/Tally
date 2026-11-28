import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../constants/theme';
import { useAccountLabeler, useSortedAccounts, useSpendableSplit } from '../hooks/useBalances';
import { useMoney } from '../hooks/useMoney';
import { useTheme } from '../hooks/useTheme';
import { isSpendable } from '../lib/pockets';
import { AppText } from './ui/AppText';
import { BottomSheet } from './ui/BottomSheet';

interface Props {
  visible: boolean;
  total: number;
  onClose: () => void;
}

/** Overview: what the total balance is made of (spendable vs. set aside). */
export function BalanceBreakdownSheet({ visible, total, onClose }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const split = useSpendableSplit();
  const label = useAccountLabeler();
  const { active, cards } = useSortedAccounts();
  const setAside = useMemo(() => active.filter((a) => !isSpendable(a)).map((a) => label(a)), [active, label]);

  // Bar shares; negative parts (e.g. card debt) don't take up room.
  const s = Math.max(0, split.spendable);
  const a = Math.max(0, split.saved);
  const hasBar = s + a > 0;

  return (
    <BottomSheet
      visible={visible}
      title="Balance breakdown"
      message={`Total ${money(total)} across ${cards.length} card${cards.length === 1 ? '' : 's'}`}
      onClose={onClose}
    >
      {hasBar ? (
        <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {s > 0 ? <View style={{ flex: s, backgroundColor: colors.transfer }} /> : null}
          {a > 0 ? <View style={{ flex: a, backgroundColor: colors.income }} /> : null}
        </View>
      ) : null}

      <View>
        <Row color={colors.transfer} title="Spendable" hint="Wallets, banks and cash" value={money(split.spendable)} />
        <View style={[styles.sep, { backgroundColor: colors.separator }]} />
        <Row
          color={colors.income}
          title="Set aside"
          hint={setAside.length > 0 ? setAside.join(', ') : 'Nothing set aside yet'}
          value={money(split.saved)}
        />
      </View>

      <AppText variant="caption" tone="subtle">
        Pockets with &quot;Count as spendable&quot; turned off are set aside.
      </AppText>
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
  bar: { flexDirection: 'row', height: 10, borderRadius: radius.pill, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  dot: { width: 10, height: 10, borderRadius: 3 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 22 },
});
