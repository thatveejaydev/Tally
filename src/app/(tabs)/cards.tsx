import { useCallback, useRef, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, useWindowDimensions, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard, MINI_CARD_WIDTH } from '../../components/cards/AccountCard';
import { CardDeck, type CardDeckHandle } from '../../components/cards/CardDeck';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { IconButton } from '../../components/ui/IconButton';
import { PressableScale } from '../../components/ui/PressableScale';
import { Screen, ScreenTitle, TAB_BAR_CLEARANCE } from '../../components/ui/Screen';
import { FADE_IN, LAYOUT } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useSortedAccounts } from '../../hooks/useBalances';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { useAccountsStore } from '../../store/accountsStore';
import type { Account } from '../../types/models';

/** How far the tab bar's raised "+" button reaches up into the screen. */
const TAB_BUTTON_OVERLAP = 40;

function openCardScreen(a: Account) {
  router.push({ pathname: '/card/[id]', params: { id: a.id } });
}

export default function CardsScreen() {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { active, archived } = useSortedAccounts();
  const [reorder, setReorder] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const cardWidth = Math.min(width - spacing.xl * 2, 440);

  // ── Deck state ──
  const [openIdState, setOpenId] = useState<string | null>(null);
  // Treat a card that was archived or deleted elsewhere as closed.
  const openId = openIdState && active.some((a) => a.id === openIdState) ? openIdState : null;
  const deckRef = useRef<CardDeckHandle>(null);
  const [viewport, setViewport] = useState(0);
  const [deckY, setDeckY] = useState(0);
  const scrollY = useRef(0);
  const [anchor, setAnchor] = useState(0);

  const addCard = () => router.push('/card/new');

  const open = useCallback(
    (id: string) => {
      // Open relative to what's on screen now, so the card rises to the top of the viewport.
      setAnchor(scrollY.current - deckY);
      setOpenId(id);
    },
    [deckY],
  );
  const requestClose = useCallback(() => deckRef.current?.close(), []);
  const onClosed = useCallback(() => setOpenId(null), []);

  // Android back closes the open card first.
  useFocusEffect(
    useCallback(() => {
      if (!openId) return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        requestClose();
        return true;
      });
      return () => sub.remove();
    }, [openId, requestClose]),
  );

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollY.current = e.nativeEvent.contentOffset.y;
  };

  if (reorder) {
    return (
      <Screen>
        <ScreenTitle
          title="Reorder"
          right={
            <IconButton icon="checkmark" onPress={() => setReorder(false)} accessibilityLabel="Done reordering" background={colors.accent} color={colors.accentContrast} />
          }
        />
        <Animated.FlatList
          data={active}
          keyExtractor={(a) => a.id}
          contentContainerStyle={[styles.content, { paddingBottom: TAB_BAR_CLEARANCE }]}
          ItemSeparatorComponent={ReorderSeparator}
          itemLayoutAnimation={LAYOUT}
          ListHeaderComponent={
            <AppText variant="caption" tone="subtle" style={styles.hint}>
              Use the arrows to set the order of your cards.
            </AppText>
          }
          renderItem={({ item: a, index: i }) => <ReorderRow account={a} isFirst={i === 0} isLast={i === active.length - 1} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScreenTitle
        title="Cards"
        right={
          openId ? (
            <IconButton icon="close" onPress={requestClose} accessibilityLabel="Close card" />
          ) : (
            <>
              {active.length > 1 ? (
                <IconButton icon="swap-vertical" onPress={() => setReorder(true)} accessibilityLabel="Reorder cards" />
              ) : null}
              <IconButton icon="add" onPress={addCard} pressOnTouch accessibilityLabel="Add card" background={colors.accentSoft} color={colors.accent} />
            </>
          )
        }
      />

      <ScrollView
        onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height)}
        onScroll={onScroll}
        scrollEventThrottle={32}
        scrollEnabled={!openId}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: openId ? 0 : TAB_BAR_CLEARANCE }]}
      >
        {active.length === 0 && archived.length === 0 ? (
          <EmptyState
            icon="card"
            title="No cards yet"
            message="Add your bank accounts, e-wallets and cash to start tracking your balances."
            actionLabel="Add your first card"
            onAction={addCard}
          />
        ) : null}

        {active.length > 0 && viewport > 0 ? (
          <View onLayout={(e) => setDeckY(e.nativeEvent.layout.y)} style={styles.deck}>
            <CardDeck
              accounts={active}
              width={cardWidth}
              layout={{
                viewport,
                fitHeight: viewport - deckY - TAB_BUTTON_OVERLAP - spacing.lg,
                tabBar: TAB_BUTTON_OVERLAP,
                anchor,
              }}
              openId={openId}
              onOpen={open}
              onClosed={onClosed}
              ref={deckRef}
              onLongPressCard={
                active.length > 1
                  ? () => {
                      haptic.medium();
                      setReorder(true);
                    }
                  : undefined
              }
            />
          </View>
        ) : null}

        {!openId ? (
          <>
            {active.length > 0 ? (
              <AppText variant="caption" tone="subtle" align="center" style={styles.tapHint}>
                Tap a card to open it
              </AppText>
            ) : null}
            {active.length > 0 ? <Button label="Add card" icon="add" variant="secondary" onPress={addCard} style={styles.addBtn} /> : null}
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
                      <PressableScale key={a.id} onPress={() => openCardScreen(a)} style={styles.archivedItem}>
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
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function ReorderSeparator() {
  return <View style={styles.reorderGap} />;
}

function ReorderRow({ account, isFirst, isLast }: { account: Account; isFirst: boolean; isLast: boolean }) {
  const { colors } = useTheme();
  const move = useAccountsStore((s) => s.moveAccount);
  return (
    <View style={[styles.reorderRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <AccountCard account={account} size="mini" width={96} showBalance={false} />
      <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
        {account.name}
      </AppText>
      <IconButton icon="chevron-up" disabled={isFirst} onPress={() => move(account.id, -1)} accessibilityLabel={`Move ${account.name} up`} />
      <IconButton icon="chevron-down" disabled={isLast} onPress={() => move(account.id, 1)} accessibilityLabel={`Move ${account.name} down`} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.xl },
  deck: { alignItems: 'center' },
  tapHint: { marginTop: spacing.md },
  reorderGap: { height: spacing.sm },
  addBtn: { marginTop: spacing.lg },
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
