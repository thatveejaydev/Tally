import { useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { radius, spacing } from '../constants/theme';
import { useMoney } from '../hooks/useMoney';
import { useAccountLabeler, useBalances } from '../hooks/useBalances';
import { useTheme } from '../hooks/useTheme';
import { isSpendable } from '../lib/pockets';
import type { Account } from '../types/models';
import { AccountCard, cardCornerRadius, MINI_CARD_WIDTH } from './cards/AccountCard';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { PressableScale } from './ui/PressableScale';

interface Props {
  accounts: Account[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  /** Accent for the selection ring (matches the transaction type color). */
  color?: string;
  label: string;
}

const ITEM_GAP = spacing.md;
const RING_WIDTH = 2.5;
const RING_GAP = 2;
/** Concentric with the card: card radius + gap + ring width. */
const RING_RADIUS = cardCornerRadius('mini', MINI_CARD_WIDTH) + RING_GAP + RING_WIDTH;
/** Room above the cards so the check badge (which overhangs the corner) isn't clipped. */
const BADGE_OVERHANG = 8;

/** Horizontal scroll of mini cards. */
export function AccountPicker({ accounts, selectedId, onSelect, color, label }: Props) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const nameOf = useAccountLabeler();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const ring = color ?? colors.accent;
  const selectedIndex = accounts.findIndex((a) => a.id === selectedId);

  const offsetX = useRef(0);
  const viewWidth = useRef(0);
  const itemLayout = useRef<Record<string, { x: number; width: number }>>({});
  const mounted = useRef(false);

  // Bring the selected card into view: jump on mount, swipe to it when it changes and is off-screen.
  useEffect(() => {
    if (selectedIndex < 0) return undefined;
    const first = !mounted.current;
    mounted.current = true;
    const t = setTimeout(() => {
      const item = selectedId ? itemLayout.current[selectedId] : undefined;
      const x = item ? item.x : selectedIndex * (MINI_CARD_WIDTH + ITEM_GAP + 1);
      const width = item?.width ?? MINI_CARD_WIDTH;
      const left = offsetX.current;
      const right = left + viewWidth.current;
      const visible = viewWidth.current > 0 && x - spacing.sm >= left && x + width + spacing.sm <= right;
      if (first ? selectedIndex === 0 : visible) return;
      const target = Math.max(0, x - spacing.xl);
      offsetX.current = target;
      scrollRef.current?.scrollTo({ x: target, animated: !first });
    }, first ? 50 : 0);
    return () => clearTimeout(t);
  }, [selectedId, selectedIndex]);

  if (accounts.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <AppText variant="body" tone="muted" style={styles.flex}>
          {label === 'To' ? 'You need another card to transfer to.' : 'Add a card to record transactions.'}
        </AppText>
        <Button label="Add card" size="sm" onPress={() => router.push('/card/new')} />
      </View>
    );
  }

  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      keyboardShouldPersistTaps="handled"
      // Only where scrolling stops: no JS events while the row is moving.
      onScrollEndDrag={(e) => { offsetX.current = e.nativeEvent.contentOffset.x; }}
      onMomentumScrollEnd={(e) => { offsetX.current = e.nativeEvent.contentOffset.x; }}
      onLayout={(e) => { viewWidth.current = e.nativeEvent.layout.width; }}
    >
      {accounts.map((a) => {
        const selected = a.id === selectedId;
        return (
          <PressableScale
            key={a.id}
            onLayout={(e) => { itemLayout.current[a.id] = { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width }; }}
            onPress={() => onSelect(a.id)}
            hapticFeedback="selection"
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={`${nameOf(a)}, ${money(balances[a.id] ?? 0)}${isSpendable(a) ? '' : ', set aside'}`}
            style={styles.item}
          >
            <View style={[styles.ring, { borderColor: selected ? ring : colors.transparent }]}>
              {/* Own balance, not the card total: picking a card picks its main pocket. */}
              <AccountCard account={a} size="mini" width={MINI_CARD_WIDTH} balance={balances[a.id] ?? 0} style={!selected ? styles.dim : undefined} />
              {selected ? (
                <View style={[styles.check, { backgroundColor: ring, borderColor: colors.background }]}>
                  <Icon name="checkmark" size={14} color={colors.white} />
                </View>
              ) : null}
            </View>
            <View style={styles.nameRow}>
              {/* Set-aside pockets (savings) get a small dot. */}
              {isSpendable(a) ? null : <View style={[styles.setAside, { backgroundColor: colors.income }]} />}
              <AppText
                variant="caption"
                weight={selected ? '700' : '500'}
                color={selected ? colors.text : colors.textMuted}
                numberOfLines={1}
                style={styles.flex}
              >
                {nameOf(a)}
              </AppText>
            </View>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.xl - 4, paddingTop: BADGE_OVERHANG, paddingRight: spacing.xl, gap: ITEM_GAP - 8 },
  item: { gap: spacing.xs, alignItems: 'flex-start' },
  ring: { borderWidth: RING_WIDTH, borderRadius: RING_RADIUS, padding: RING_GAP },
  dim: { opacity: 0.75 },
  check: {
    position: 'absolute',
    top: -(BADGE_OVERHANG - 2),
    right: -(BADGE_OVERHANG - 2),
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: {
    marginHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
  nameRow: { width: MINI_CARD_WIDTH, paddingHorizontal: 4, flexDirection: 'row', alignItems: 'center', gap: 5 },
  setAside: { width: 6, height: 6, borderRadius: 3 },
});
