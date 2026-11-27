import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../../hooks/useTheme';
import type { Account } from '../../types/models';
import { PressableScale } from '../ui/PressableScale';
import { AccountCard, CARD_RATIO } from './AccountCard';

/** Visible strip of each stacked card (enough for the logo and the balance). */
const STRIP_MIN = 64;
const STRIP_MAX = 84;

interface Props {
  accounts: Account[];
  width: number;
  /** Space the deck should fit into without scrolling. */
  fitHeight: number;
  onPressCard: (account: Account) => void;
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
 * Cards tab deck (Wallet style): cards overlap so each one's top strip (logo and balance)
 * shows and the last card shows in full. Tapping a card opens its details screen.
 */
export function CardDeck({ accounts, width, fitHeight, onPressCard, onLongPressCard }: Props) {
  const n = accounts.length;
  const strip = deckStrip(n, width / CARD_RATIO, fitHeight);
  return (
    <View style={{ width, height: deckHeight(n, width, fitHeight) }}>
      {accounts.map((a, i) => (
        <DeckCard
          key={a.id}
          account={a}
          width={width}
          top={i * strip}
          zIndex={i}
          headerBalance={i < n - 1}
          onPress={onPressCard}
          onLongPress={onLongPressCard}
        />
      ))}
    </View>
  );
}

interface DeckCardProps {
  account: Account;
  width: number;
  top: number;
  zIndex: number;
  headerBalance: boolean;
  onPress: (account: Account) => void;
  onLongPress?: () => void;
}

const DeckCard = memo(function DeckCard({ account, width, top, zIndex, headerBalance, onPress, onLongPress }: DeckCardProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { top, zIndex }]}>
      <PressableScale
        onPress={() => onPress(account)}
        onLongPress={onLongPress}
        delayLongPress={350}
        scaleTo={0.98}
        hapticFeedback="light"
        accessibilityHint={onLongPress ? 'Opens the card. Long-press to reorder.' : 'Opens the card'}
        style={[styles.cardShadow, { shadowColor: colors.shadow }]}
      >
        <AccountCard account={account} width={width} headerBalance={headerBalance} />
      </PressableScale>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0 },
  // Cast upward: in a stack the visible edge is each card's top, over the card behind it.
  cardShadow: { borderRadius: 20, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 8 },
});
