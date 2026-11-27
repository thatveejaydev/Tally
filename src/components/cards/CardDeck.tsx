import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useState, type Ref } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { SNAP_SPRING } from '../../constants/motion';
import { radius, spacing } from '../../constants/theme';
import { useBalances } from '../../hooks/useBalances';
import { useFilteredTransactions } from '../../hooks/useFilteredTransactions';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { transactionEffectOnAccount } from '../../lib/balance';
import { haptic } from '../../lib/haptics';
import { inRange, monthRange } from '../../lib/selectors';
import { useTransactionsStore } from '../../store/transactionsStore';
import type { Account } from '../../types/models';
import { openTransaction } from '../transactions/GroupedTransactions';
import { TransactionRow } from '../transactions/TransactionRow';
import { AppText } from '../ui/AppText';
import { Icon, type IconName } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { AccountCard, CARD_RATIO } from './AccountCard';

/** Visible strip of each stacked card (enough for the logo and the balance). */
const STRIP_MIN = 64;
const STRIP_MAX = 84;
/** Open state: how far each card in the bottom pile peeks out above the next. */
const PILE_STEP = 8;
/** Open state: how much of the front pile card shows above the tab bar. */
const PILE_PEEK = 14;
const DETAIL_GAP = spacing.md;
const ROW_HEIGHT = 64;
/** Stats card + actions row + "Recent" header, including gaps. */
const DETAILS_FIXED = 176;

interface Layout {
  /** Height of the scroll viewport. */
  viewport: number;
  /** Space the closed deck should fit into without scrolling. */
  fitHeight: number;
  /** Height the tab bar covers at the bottom of the viewport. */
  tabBar: number;
  /** Deck-space y of the top of the visible viewport (scroll offset when the card opened). */
  anchor: number;
}

export interface CardDeckHandle {
  close: () => void;
}

interface Props {
  accounts: Account[];
  width: number;
  layout: Layout;
  openId: string | null;
  onOpen: (id: string) => void;
  /** Called after the closing animation finishes. */
  onClosed: () => void;
  /** Lets the parent close the open card (header ✕, Android back). */
  ref?: Ref<CardDeckHandle>;
  onLongPressCard?: () => void;
}

/** Strip height so the whole deck fits in the viewport when possible. */
export function deckStrip(n: number, cardHeight: number, viewport: number): number {
  if (n <= 1) return 0;
  return Math.max(STRIP_MIN, Math.min(STRIP_MAX, (viewport - cardHeight) / (n - 1)));
}

export function deckHeight(n: number, width: number, fitHeight: number): number {
  const h = width / CARD_RATIO;
  return n === 0 ? 0 : (n - 1) * deckStrip(n, h, fitHeight) + h;
}

/**
 * Cards tab deck (Wallet style). Closed: cards overlap so each one's top strip (logo and
 * balance) shows and the last card shows in full. Tapping a card slides it to the top of the
 * screen, drops the others into a pile above the tab bar and fades in its details.
 */
export function CardDeck({ accounts, width, layout, openId, onOpen, onClosed, ref, onLongPressCard }: Props) {
  const n = accounts.length;
  const cardHeight = width / CARD_RATIO;
  const strip = deckStrip(n, cardHeight, layout.fitHeight);
  const progress = useSharedValue(0);

  const openIndex = openId ? accounts.findIndex((a) => a.id === openId) : -1;
  const pileCount = Math.max(0, n - 1);
  // Deck-space positions for the open state, relative to where the viewport was when opened.
  const openTop = layout.anchor + spacing.xs;
  const pileFront = layout.anchor + layout.viewport - layout.tabBar - PILE_PEEK;
  const detailsTop = openTop + cardHeight + DETAIL_GAP;
  const detailsHeight = Math.max(0, pileFront - (pileCount - 1) * PILE_STEP - spacing.lg - detailsTop);

  // Animate once the open card is known (after render), so cards never head the wrong way.
  useEffect(() => {
    if (openId) progress.set(withSpring(1, SNAP_SPRING));
    else progress.set(0);
  }, [openId, progress]);

  /** True while the close animation runs: cards already wear their stacked look. */
  const [closing, setClosing] = useState(false);
  const finishClose = useCallback(() => {
    setClosing(false);
    onClosed();
  }, [onClosed]);

  const close = useCallback(() => {
    haptic.selection();
    setClosing(true);
    progress.set(
      withSpring(0, SNAP_SPRING, (finished) => {
        if (finished) scheduleOnRN(finishClose);
      }),
    );
  }, [progress, finishClose]);

  useImperativeHandle(ref, () => ({ close: () => (openId ? close() : undefined) }), [openId, close]);

  let pileSlot = 0;
  return (
    // While open, the deck must cover the whole viewport: Android ignores touches outside a view's bounds.
    <View
      style={{
        width,
        height: Math.max(deckHeight(n, width, layout.fitHeight), openIndex === -1 ? 0 : layout.anchor + layout.viewport),
      }}
    >
      {accounts.map((a, i) => {
        const selected = i === openIndex;
        const slot = selected ? -1 : pileSlot++;
        // Pile: back cards higher and narrower, the front one lowest and widest.
        const depth = pileCount - 1 - slot;
        const target = selected ? openTop : pileFront - depth * PILE_STEP;
        const targetScale = selected ? 1 : Math.max(0.82, 1 - depth * 0.04);
        return (
          <DeckCard
            key={a.id}
            account={a}
            width={width}
            closedY={i * strip}
            openY={openIndex === -1 ? i * strip : target}
            openScale={openIndex === -1 ? 1 : targetScale}
            // Stack order never changes: the open card and the pile don't overlap, so on the way
            // back the cards after it slide over it instead of it popping above them.
            zIndex={i}
            progress={progress}
            headerBalance={openIndex === -1 || closing ? i < n - 1 : !selected}
            onPress={() => {
              if (openIndex === -1) {
                haptic.light();
                onOpen(a.id);
              } else close();
            }}
            onLongPress={openIndex === -1 ? onLongPressCard : undefined}
            accessibilityHint={openIndex === -1 ? 'Opens the card. Long-press to reorder.' : selected ? 'Closes the card' : 'Back to all cards'}
          />
        );
      })}

      {openIndex !== -1 ? (
        <>
          <CardDetails
            account={accounts[openIndex]!}
            top={detailsTop}
            height={detailsHeight}
            progress={progress}
            zIndex={n + 2}
          />
        </>
      ) : null}
    </View>
  );
}

interface DeckCardProps {
  account: Account;
  width: number;
  closedY: number;
  openY: number;
  openScale: number;
  zIndex: number;
  progress: SharedValue<number>;
  headerBalance: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  accessibilityHint: string;
}

const DeckCard = memo(function DeckCard({
  account,
  width,
  closedY,
  openY,
  openScale,
  zIndex,
  progress,
  headerBalance,
  onPress,
  onLongPress,
  accessibilityHint,
}: DeckCardProps) {
  const { colors } = useTheme();
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      transform: [{ translateY: closedY + (openY - closedY) * p }, { scale: 1 + (openScale - 1) * p }],
    };
  });
  return (
    <Animated.View style={[styles.card, { zIndex }, style]}>
      <PressableScale
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        scaleTo={0.98}
        accessibilityHint={accessibilityHint}
        style={[styles.cardShadow, { shadowColor: colors.shadow }]}
      >
        <AccountCard account={account} width={width} headerBalance={headerBalance} />
      </PressableScale>
    </Animated.View>
  );
});

// ───────────────────────── Details under the open card ─────────────────────────

function CardDetails({
  account,
  top,
  height,
  progress,
  zIndex,
}: {
  account: Account;
  top: number;
  height: number;
  progress: SharedValue<number>;
  zIndex: number;
}) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const transactions = useTransactionsStore((s) => s.transactions);
  const history = useFilteredTransactions({ accountId: account.id, limit: 3 });

  const month = useMemo(() => {
    const range = monthRange();
    let inflow = 0;
    let outflow = 0;
    for (const tx of transactions) {
      if (tx.accountId !== account.id && tx.toAccountId !== account.id) continue;
      if (!inRange(tx, range)) continue;
      const e = transactionEffectOnAccount(tx, account.id);
      if (e > 0) inflow += e;
      else outflow -= e;
    }
    return { inflow, outflow };
  }, [transactions, account.id]);

  // Fit as many recent rows as the space above the pile allows.
  const rows = Math.max(0, Math.min(3, Math.floor((height - DETAILS_FIXED) / ROW_HEIGHT)));
  const recent = history.slice(0, rows);

  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [0.45, 1], [0, 1], Extrapolation.CLAMP),
      transform: [{ translateY: interpolate(p, [0.45, 1], [16, 0], Extrapolation.CLAMP) }],
    };
  });

  const open = () => router.push({ pathname: '/card/[id]', params: { id: account.id } });

  return (
    <Animated.View style={[styles.details, { top, zIndex }, style]} accessibilityLabel={`${account.name} details`}>
      <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.stat}>
          <AppText variant="caption" tone="muted">
            In this month
          </AppText>
          <AppText variant="bodyStrong" tone="income" tabular numberOfLines={1}>
            +{money(month.inflow)}
          </AppText>
        </View>
        <View style={[styles.vDivider, { backgroundColor: colors.separator }]} />
        <View style={styles.stat}>
          <AppText variant="caption" tone="muted">
            Out this month
          </AppText>
          <AppText variant="bodyStrong" tone="expense" tabular numberOfLines={1}>
            −{money(month.outflow)}
          </AppText>
        </View>
      </View>

      <View style={styles.actions}>
        <Action
          icon="add"
          label="Add"
          disabled={account.archived}
          onPress={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id } })}
        />
        <Action icon="create-outline" label="Edit" onPress={() => router.push({ pathname: '/card/[id]', params: { id: account.id, edit: '1' } })} />
        <Action
          icon="swap-horizontal"
          label="Transfer"
          disabled={account.archived}
          onPress={() => router.push({ pathname: '/transaction/new', params: { accountId: account.id, type: 'transfer' } })}
        />
        <Action icon="ellipsis-horizontal" label="More" onPress={open} />
      </View>

      {rows > 0 ? (
        <>
          <View style={styles.recentHead}>
            <AppText variant="bodyStrong" accessibilityRole="header">
              Recent
            </AppText>
            <PressableScale onPress={open} hapticFeedback="selection" accessibilityRole="link" accessibilityLabel="See all transactions for this card" style={styles.seeAll}>
              <AppText variant="caption" weight="700" tone="muted">
                See all
              </AppText>
              <Icon name="chevron-forward" size={14} color={colors.textMuted} />
            </PressableScale>
          </View>
          {recent.length > 0 ? (
            <View style={[styles.list, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {recent.map((tx, i) => (
                <View key={tx.id}>
                  {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                  <TransactionRow tx={tx} onPress={openTransaction} perspectiveAccountId={account.id} />
                </View>
              ))}
            </View>
          ) : (
            <AppText variant="caption" tone="subtle" style={styles.empty}>
              No transactions yet. Balance {money(balances[account.id] ?? 0)}.
            </AppText>
          )}
        </>
      ) : null}
    </Animated.View>
  );
}

function Action({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      hapticFeedback="light"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.action, { backgroundColor: colors.surface, borderColor: colors.border }, disabled && styles.disabled]}
    >
      <Icon name={icon} size={20} color={colors.text} />
      <AppText variant="caption" weight="600">
        {label}
      </AppText>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0 },
  // Cast upward: in a stack the visible edge is each card's top, over the card behind it.
  cardShadow: { borderRadius: 20, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
  details: { position: 'absolute', left: 0, right: 0, gap: spacing.sm },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  stat: { flex: 1, gap: 2 },
  vDivider: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 56,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  disabled: { opacity: 0.4 },
  recentHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xs, paddingHorizontal: spacing.xs },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, paddingLeft: spacing.md },
  list: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
  empty: { marginLeft: spacing.xs },
});
