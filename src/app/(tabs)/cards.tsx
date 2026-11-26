import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard, MINI_CARD_WIDTH } from '../../components/cards/AccountCard';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { radius, shadow, spacing } from '../../constants/theme';
import { useBalances, useSortedAccounts } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { useAccountsStore } from '../../store/accountsStore';
import type { Account } from '../../types/models';
import { FADE_IN, LAYOUT, enterUp } from '../../constants/motion';

function openCard(a: Account) {
  router.push({ pathname: '/card/[id]', params: { id: a.id } });
}

export default function CardsScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { active, archived } = useSortedAccounts();
  const balances = useBalances();
  const money = useMoney();
  const [reorder, setReorder] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const cardWidth = Math.min(width - spacing.xl * 2, 440);

  const addCard = () => router.push('/card/new');
  const total = active.reduce((sum, a) => sum + (balances[a.id] ?? 0), 0);

  return (
    <Screen>
      <ScreenTitle
        title="Cards"
        right={
          <>
            {active.length > 1 ? (
              <IconButton
                icon={reorder ? 'checkmark' : 'swap-vertical'}
                onPress={() => setReorder((r) => !r)}
                accessibilityLabel={reorder ? 'Done reordering' : 'Reorder cards'}
                background={reorder ? colors.accent : undefined}
                color={reorder ? colors.accentContrast : undefined}
              />
            ) : null}
            <IconButton icon="add" onPress={addCard} pressOnTouch accessibilityLabel="Add card" background={colors.accentSoft} color={colors.accent} />
          </>
        }
      />

      {/* Virtualized: only cards near the viewport are mounted, so 20+ cards stay light. */}
      <Animated.FlatList
        data={active}
        keyExtractor={(a) => a.id}
        extraData={reorder}
        contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]}
        ItemSeparatorComponent={reorder ? ReorderSeparator : CardSeparator}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
        itemLayoutAnimation={LAYOUT}
        ListHeaderComponent={
          <>
            {active.length === 0 && archived.length === 0 ? (
              <EmptyState
                icon="card"
                title="No cards yet"
                message="Add your bank accounts, e-wallets and cash to start tracking your balances."
                actionLabel="Add your first card"
                onAction={addCard}
              />
            ) : null}
            {active.length > 0 ? (
              <AppText variant="caption" tone="muted" style={styles.summary}>
                {active.length} {active.length === 1 ? 'card' : 'cards'} · {money(total)} total
              </AppText>
            ) : null}
            {reorder ? (
              <AppText variant="caption" tone="subtle" style={styles.hint}>
                Use the arrows to set the order of your card stack.
              </AppText>
            ) : null}
          </>
        }
        renderItem={({ item: a, index: i }) =>
          reorder ? (
            <ReorderRow account={a} isFirst={i === 0} isLast={i === active.length - 1} />
          ) : (
            <Animated.View entering={enterUp(Math.min(i, 6) * 30)} style={styles.cardItem}>
              <PressableScale
                onPress={() => openCard(a)}
                onLongPress={() => {
                  if (active.length > 1) {
                    haptic.medium();
                    setReorder(true);
                  }
                }}
                delayLongPress={350}
                accessibilityHint="Opens card details. Long-press to reorder."
                style={[shadow(colors, 2), { borderRadius: 20 }]}
              >
                <AccountCard account={a} width={cardWidth} />
              </PressableScale>
            </Animated.View>
          )
        }
        ListFooterComponent={
          <>
            {active.length > 0 && !reorder ? (
              <Button label="Add card" icon="add" variant="secondary" onPress={addCard} style={styles.addBtn} />
            ) : null}
            {archived.length > 0 ? (
          <View style={styles.archived}>
            <PressableScale
              onPress={() => setShowArchived((v) => !v)}
              hapticFeedback="selection"
              accessibilityRole="button"
              accessibilityState={{ expanded: showArchived }}
              accessibilityLabel={`Archived cards, ${archived.length}`}
              style={[styles.archivedHeader, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Icon name="archive-outline" size={20} color={colors.textMuted} />
              <AppText variant="bodyStrong" style={styles.flex}>
                Archived ({archived.length})
              </AppText>
              <Icon name={showArchived ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSubtle} />
            </PressableScale>
            {showArchived ? (
              <Animated.View entering={FADE_IN} style={styles.archivedGrid}>
                {archived.map((a) => (
                  <PressableScale key={a.id} onPress={() => openCard(a)} style={styles.archivedItem}>
                    <AccountCard account={a} size="mini" width={MINI_CARD_WIDTH} />
                    <AppText variant="caption" tone="muted" numberOfLines={1} style={{ width: MINI_CARD_WIDTH }}>
                      {a.name}
                    </AppText>
                  </PressableScale>
                ))}
              </Animated.View>
            ) : null}
          </View>
            ) : null}
          </>
        }
      />
    </Screen>
  );
}

function CardSeparator() {
  return <View style={styles.cardGap} />;
}

function ReorderSeparator() {
  return <View style={styles.reorderGap} />;
}

function ReorderRow({ account, isFirst, isLast }: { account: Account; isFirst: boolean; isLast: boolean }) {
  const { colors } = useTheme();
  const move = useAccountsStore((s) => s.moveAccount);
  return (
    <View
      style={[styles.reorderRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <AccountCard account={account} size="mini" width={96} showBalance={false} />
      <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
        {account.name}
      </AppText>
      <IconButton
        icon="chevron-up"
        disabled={isFirst}
        onPress={() => move(account.id, -1)}
        accessibilityLabel={`Move ${account.name} up`}
      />
      <IconButton
        icon="chevron-down"
        disabled={isLast}
        onPress={() => move(account.id, 1)}
        accessibilityLabel={`Move ${account.name} down`}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl },
  summary: { marginBottom: spacing.md, marginLeft: spacing.xs },
  cardItem: { alignItems: 'center' },
  cardGap: { height: spacing.lg },
  reorderGap: { height: spacing.sm },
  addBtn: { marginTop: spacing.xl },
  hint: { marginBottom: spacing.sm, marginLeft: spacing.xs },
  reorderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    paddingRight: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  flex: { flex: 1 },
  archived: { marginTop: spacing.xxl, gap: spacing.md },
  archivedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  archivedGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  archivedItem: { gap: spacing.xs },
});
