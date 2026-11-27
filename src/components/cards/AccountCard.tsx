import { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CASH_PROVIDER_ID, CUSTOM_PROVIDER_ID, getProvider, KIND_LABELS, type Provider } from '../../constants/providers';
import { useAccountBalance } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import type { Account } from '../../types/models';
import { CardArt, CARD_H, CARD_RATIO, CARD_W, Contactless, EmvChip } from './CardArt';
import { ProviderLogo } from './ProviderLogo';
import { WalletArt, WALLET_BODY_TOP, WALLET_FLAP_BOTTOM } from './WalletArt';

/** The subset of an account needed to draw its card (lets the Add Card flow render a live preview). */
export type CardDisplayData = Pick<Account, 'providerId' | 'name' | 'kind'> &
  Partial<Pick<Account, 'id' | 'last4' | 'customProviderName' | 'customGradient' | 'archived'>>;

interface Props {
  account: CardDisplayData;
  size?: 'full' | 'mini';
  /** Rendered width; height follows the card ratio. */
  width: number;
  /** Override the derived balance (e.g. starting balance in a preview). */
  balance?: number;
  /** Ignore the global "hide balances" setting. */
  revealBalance?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Hide the balance entirely (e.g. provider picker tiles). */
  showBalance?: boolean;
  /**
   * Stacked deck (Cards tab): show the balance in the top row, which is the only part of the
   * card visible when another card sits on top of it.
   */
  headerBalance?: boolean;
}

interface ResolvedLook {
  provider: Provider;
  gradient: [string, string, ...string[]];
  ink: string;
  accent: string;
  wordmark?: string;
}

export function resolveLook(account: CardDisplayData): ResolvedLook {
  const provider = getProvider(account.providerId);
  if (provider.id === CUSTOM_PROVIDER_ID) {
    const [a, b] = account.customGradient ?? [provider.gradient[0], provider.gradient[provider.gradient.length - 1]!];
    return {
      provider,
      gradient: [a, b],
      ink: provider.colors.text,
      accent: a,
      wordmark: account.customProviderName?.trim() || 'My Bank',
    };
  }
  return { provider, gradient: provider.gradient, ink: provider.colors.text, accent: provider.colors.secondary };
}

/** Brand-styled card face. `size="mini"` is used in pickers and lists. */
export const AccountCard = memo(function AccountCard({
  account,
  size = 'full',
  width,
  balance,
  revealBalance,
  style,
  showBalance = true,
  headerBalance = false,
}: Props) {
  const derived = useAccountBalance(account.id);
  const money = useMoney();
  const value = balance ?? derived;
  const height = width / CARD_RATIO;
  const s = width / CARD_W; // scale factor from design space
  const look = resolveLook(account);
  const isCash = look.provider.id === CASH_PROVIDER_ID;
  const mini = size === 'mini';
  const radius = cardCornerRadius(size, width);
  const balanceText = money(value, { reveal: revealBalance, compact: mini });
  const a11y = `${account.name}, ${look.wordmark ?? look.provider.displayName} ${KIND_LABELS[account.kind]}${
    showBalance ? `, balance ${balanceText}` : ''
  }${account.archived ? ', archived' : ''}`;

  if (isCash && headerBalance && !mini) {
    // Only the wallet's top edge shows in a stack: put the name and balance right there.
    return (
      <View style={[{ width, height }, style]} accessible accessibilityLabel={a11y}>
        <WalletArt />
        <View style={[styles.row, styles.walletHeader, { top: (WALLET_BODY_TOP + 10) * s, paddingHorizontal: 20 * s }]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1} style={[styles.embossed, styles.flex, { color: look.ink, fontSize: 18 * s, fontWeight: '800' }]}>
            {account.name}
          </Text>
          {showBalance ? <HeaderBalance text={balanceText} ink={look.ink} s={s} /> : null}
        </View>
      </View>
    );
  }

  if (isCash) {
    return (
      <View
        style={[{ width, height }, style]}
        accessible
        accessibilityLabel={a11y}
      >
        <WalletArt lite={mini} />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              top: (WALLET_BODY_TOP + 12) * s,
              paddingHorizontal: 20 * s,
              paddingBottom: (mini ? 14 : 18) * s,
              justifyContent: 'space-between',
            },
          ]}
        >
          <View style={[styles.row, { height: (WALLET_FLAP_BOTTOM - WALLET_BODY_TOP - 24) * s }]}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1}
              style={[styles.embossed, { color: look.ink, fontSize: (mini ? 26 : 22) * s, fontWeight: '800' }]}
            >
              {mini ? 'Cash' : account.name}
            </Text>
          </View>
          <CardFooter
            mini={mini}
            s={s}
            ink={look.ink}
            name={mini ? undefined : 'Cash wallet'}
            balance={showBalance ? balanceText : undefined}
            last4={undefined}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[{ width, height, borderRadius: radius }, styles.card, style]} accessible accessibilityLabel={a11y}>
      <LinearGradient
        colors={look.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      <CardArt pattern={look.provider.pattern} accent={look.accent} ink={look.ink} lite={mini} />
      <View style={[StyleSheet.absoluteFill, { padding: (mini ? 16 : 20) * s, justifyContent: 'space-between' }]}>
        <View style={styles.row}>
          <ProviderLogo
            provider={look.provider}
            text={look.wordmark}
            color={look.ink}
            height={(mini ? 34 : 26) * s}
            maxWidth={width * (mini ? 0.8 : 0.55)}
          />
          {!mini && headerBalance && showBalance ? (
            <HeaderBalance text={balanceText} ink={look.ink} s={s} />
          ) : !mini ? (
            <View style={[styles.kindPill, { borderColor: hexA(look.ink, 0.35), paddingHorizontal: 9 * s, height: 22 * s }]}>
              <Text maxFontSizeMultiplier={1} style={[styles.kindText, { color: look.ink, fontSize: 10.5 * s }]}>
                {KIND_LABELS[account.kind].toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>

        {!mini && look.provider.chip ? (
          <View style={[styles.row, { justifyContent: 'flex-start', gap: 10 * s }]}>
            <EmvChip width={40 * s} />
            <Contactless size={22 * s} color={hexA(look.ink, 0.85)} />
          </View>
        ) : null}

        <CardFooter
          mini={mini}
          s={s}
          ink={look.ink}
          name={mini ? undefined : account.name}
          balance={showBalance ? balanceText : undefined}
          last4={account.last4}
        />
      </View>
      {account.archived ? <View style={[StyleSheet.absoluteFill, styles.archivedVeil, { borderRadius: radius }]} /> : null}
    </View>
  );
});

function HeaderBalance({ text, ink, s }: { text: string; ink: string; s: number }) {
  return (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={1.1}
      style={[styles.embossed, { color: ink, fontSize: 17 * s, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -0.2 * s }]}
    >
      {text}
    </Text>
  );
}

function CardFooter({
  mini,
  s,
  ink,
  name,
  balance,
  last4,
}: {
  mini: boolean;
  s: number;
  ink: string;
  name: string | undefined;
  balance: string | undefined;
  last4: string | undefined;
}) {
  return (
    <View style={[styles.row, { alignItems: 'flex-end' }]}>
      <View style={styles.flex}>
        {name ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: hexA(ink, 0.8), fontSize: 13 * s, fontWeight: '600' }}>
            {name}
          </Text>
        ) : null}
        {balance !== undefined ? (
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={1.1}
            style={{
              color: ink,
              fontSize: (mini ? 30 : 28) * s,
              fontWeight: '800',
              letterSpacing: -0.5 * s,
              fontVariant: ['tabular-nums'],
            }}
          >
            {balance}
          </Text>
        ) : null}
      </View>
      {last4 && !mini ? (
        <Text maxFontSizeMultiplier={1} style={{ color: hexA(ink, 0.85), fontSize: 14 * s, fontWeight: '600', letterSpacing: 1.5 * s, fontVariant: ['tabular-nums'] }}>
          •••• {last4}
        </Text>
      ) : null}
    </View>
  );
}

/** Local alpha helper for brand ink colors (#RRGGBB). */
function hexA(hex: string, alpha: number): string {
  const a = Math.round(alpha * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex.slice(0, 7)}${a}`;
}

export const MINI_CARD_WIDTH = 148;

/** Corner radius a card is drawn with, so selection rings can sit concentric around it. */
export function cardCornerRadius(size: 'full' | 'mini', width: number): number {
  return (size === 'mini' ? 14 : 20) * Math.max(0.6, width / CARD_W);
}
export { CARD_H, CARD_W, CARD_RATIO };

const styles = StyleSheet.create({
  card: { overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  flex: { flex: 1 },
  kindPill: { borderWidth: 1, borderRadius: 999, justifyContent: 'center' },
  kindText: { fontWeight: '700', letterSpacing: 0.8 },
  embossed: {
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },
  archivedVeil: { backgroundColor: 'rgba(0,0,0,0.35)' },
  walletHeader: { position: 'absolute', left: 0, right: 0, gap: 8 },
});
