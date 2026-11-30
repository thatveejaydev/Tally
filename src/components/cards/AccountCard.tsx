import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CASH_PROVIDER_ID,
  CUSTOM_PROVIDER_ID,
  getProvider,
  isCardPattern,
  KIND_LABELS,
  type CardPattern,
  type Provider,
} from '../../constants/providers';
import { useBalances } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { haptic } from '../../lib/haptics';
import { groupBalance, mainPocketName, pocketsOf } from '../../lib/pockets';
import { useAccountsStore } from '../../store/accountsStore';
import { Icon, type IconName } from '../ui/Icon';
import type { Account } from '../../types/models';
import { CardArt, CARD_H, CARD_RATIO, CARD_W, Contactless, EmvChip } from './CardArt';
import { ProviderLogo } from './ProviderLogo';
import { WalletArt } from './WalletArt';

/** The subset of an account needed to draw its card (lets the Add Card flow render a live preview). */
export type CardDisplayData = Pick<Account, 'providerId' | 'name' | 'kind'> &
  Partial<
    Pick<Account, 'id' | 'last4' | 'customProviderName' | 'customGradient' | 'customPattern' | 'archived' | 'parentId' | 'mainPocketName'>
  >;

/** Most pocket chips drawn on a full card; the rest collapse into "+N". */
const MAX_POCKET_CHIPS = 3;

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
  /**
   * Cards with pockets: 'chips' shows each pocket's balance above the total; 'label' just says
   * "Total balance" (card details, where the pockets are listed right below).
   */
  pocketSummary?: 'chips' | 'label';
  /** Small frosted button in the chip row (beside the balance on the cash wallet), full size only. */
  footerAction?: CardFooterAction;
}

export interface CardFooterAction {
  label: string;
  icon: IconName;
  onPress: () => void;
  accessibilityLabel?: string;
}

interface ResolvedLook {
  provider: Provider;
  gradient: [string, string, ...string[]];
  ink: string;
  accent: string;
  pattern: CardPattern;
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
      pattern: isCardPattern(account.customPattern) ? account.customPattern : provider.pattern,
    };
  }
  return {
    provider,
    gradient: provider.gradient,
    ink: provider.colors.text,
    accent: provider.colors.secondary,
    pattern: provider.pattern,
  };
}

/** Brand-styled card face. `size="mini"` is used in pickers and lists. */
export const AccountCard = memo(function AccountCard(props: Props) {
  const showBalance = props.showBalance ?? true;
  if (showBalance && props.balance === undefined) {
    return <LiveAccountCard {...props} showBalance />;
  }
  if (showBalance) {
    return <FormattedAccountCard {...props} showBalance balance={props.balance!} />;
  }
  if (props.account.parentId) {
    return <StaticPocketCard {...props} showBalance={false} />;
  }
  return <AccountCardFace {...props} showBalance={false} />;
});

/** Subscribes to live balances, accounts, and currency only when no explicit balance prop is passed. */
function LiveAccountCard(props: Props & { showBalance: true }) {
  const { account, size = 'full', revealBalance, headerBalance = false, pocketSummary = 'chips' } = props;
  const accounts = useAccountsStore((st) => st.accounts);
  const balances = useBalances();
  const money = useMoney();
  const mini = size === 'mini';
  const parent = account.parentId ? accounts.find((a) => a.id === account.parentId) : undefined;
  const pockets = useMemo(
    () => (account.id && !account.parentId ? pocketsOf(accounts, account.id).filter((p) => !p.archived) : []),
    [accounts, account.id, account.parentId],
  );
  const value = account.id ? (pockets.length > 0 ? groupBalance(account.id, accounts, balances) : (balances[account.id] ?? 0)) : 0;
  const balanceText = money(value, { mask: !revealBalance, compact: mini });
  const pocketChips =
    !mini && !headerBalance && pocketSummary === 'chips' && pockets.length > 0 && account.id
      ? [
          { label: mainPocketName(account), value: balances[account.id] ?? 0 },
          ...pockets.map((p) => ({ label: p.name, value: balances[p.id] ?? 0 })),
        ]
      : [];
  const chipText = pocketChips.slice(0, MAX_POCKET_CHIPS).map((c) => ({ label: c.label, value: money(c.value, { mask: !revealBalance, compact: true }) }));
  const moreChips = pocketChips.length - chipText.length;
  const pocketA11y = pocketChips.map((c) => `, ${c.label} ${money(c.value, { mask: !revealBalance })}`).join('');

  return (
    <AccountCardFace
      {...props}
      parent={parent}
      hasPockets={pockets.length > 0}
      balanceText={balanceText}
      chipText={chipText}
      moreChips={moreChips}
      pocketA11y={pocketA11y}
    />
  );
}

/** Formats an explicit balance prop without subscribing to live balances or transactions. */
function FormattedAccountCard(props: Props & { showBalance: true; balance: number }) {
  const { account, size = 'full', balance, revealBalance } = props;
  const money = useMoney();
  const balanceText = money(balance, { mask: !revealBalance, compact: size === 'mini' });
  if (account.parentId) {
    return <StaticPocketCard {...props} balanceText={balanceText} />;
  }
  return <AccountCardFace {...props} balanceText={balanceText} />;
}

/** Looks up only the parent card when rendering a pocket without live balances. */
function StaticPocketCard(props: Props & { balanceText?: string }) {
  const parentId = props.account.parentId;
  const parent = useAccountsStore((st) => (parentId ? st.accounts.find((a) => a.id === parentId) : undefined));
  return <AccountCardFace {...props} parent={parent} />;
}

interface FaceProps extends Props {
  parent?: Account;
  hasPockets?: boolean;
  balanceText?: string;
  chipText?: { label: string; value: string }[];
  moreChips?: number;
  pocketA11y?: string;
}

function AccountCardFace({
  account,
  parent,
  size = 'full',
  width,
  style,
  showBalance = true,
  headerBalance = false,
  footerAction,
  pocketSummary = 'chips',
  hasPockets = false,
  balanceText,
  chipText = [],
  moreChips = 0,
  pocketA11y = '',
}: FaceProps) {
  // A pocket is drawn with its card's look and name; its own balance stays its own.
  const face: CardDisplayData = parent
    ? { ...parent, id: account.id, kind: account.kind, last4: undefined, archived: account.archived }
    : account;
  const height = width / CARD_RATIO;
  const s = width / CARD_W; // scale factor from design space
  const look = resolveLook(face);
  const isCash = look.provider.id === CASH_PROVIDER_ID;
  const mini = size === 'mini';
  const radius = cardCornerRadius(size, width);
  const brand = look.provider.id === CUSTOM_PROVIDER_ID ? '' : `${look.provider.displayName} `;
  const title = parent ? `${parent.name} ${account.name}` : account.name;
  const a11y = `${title}, ${brand}${KIND_LABELS[account.kind]}${
    showBalance && balanceText !== undefined ? `, ${hasPockets ? 'total ' : ''}balance ${balanceText}` : ''
  }${pocketA11y}${account.archived ? ', archived' : ''}`;

  if (isCash && headerBalance && !mini) {
    // Only the wallet's top edge shows in a stack: put the name and balance right there.
    return (
      <View style={[{ width, height }, style]} accessible accessibilityLabel={a11y}>
        <WalletArt />
        <View style={[styles.row, styles.walletHeader, { top: 18 * s, paddingHorizontal: 20 * s }]}>
          <Text numberOfLines={1} maxFontSizeMultiplier={1} style={[styles.embossed, styles.flex, { color: look.ink, fontSize: 18 * s, fontWeight: '800' }]}>
            {account.name}
          </Text>
          {showBalance && balanceText !== undefined ? <HeaderBalance text={balanceText} ink={look.ink} s={s} /> : null}
        </View>
      </View>
    );
  }

  if (isCash) {
    return (
      <View
        style={[{ width, height }, style]}
        accessible={!footerAction}
        accessibilityLabel={a11y}
      >
        <WalletArt lite={mini} />
        <View
          style={[
            StyleSheet.absoluteFill,
            { padding: (mini ? 16 : 20) * s, justifyContent: 'space-between' },
          ]}
        >
          <View style={styles.row}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1}
              // Keep the name clear of the corner flap and snap.
              style={[styles.embossed, { maxWidth: width * 0.55, color: look.ink, fontSize: (mini ? 26 : 24) * s, fontWeight: '800' }]}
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
            action={mini ? undefined : footerAction}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={[{ width, height, borderRadius: radius }, styles.card, style]} accessible={!footerAction} accessibilityLabel={a11y}>
      <LinearGradient
        colors={look.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
      <CardArt pattern={look.pattern} accent={look.accent} ink={look.ink} lite={mini} />
      <View style={[StyleSheet.absoluteFill, { padding: (mini ? 16 : 20) * s, justifyContent: 'space-between' }]}>
        <View style={styles.row}>
          <ProviderLogo
            provider={look.provider}
            text={face.name}
            color={look.ink}
            height={(mini ? 34 : 26) * s}
            maxWidth={width * (mini ? 0.8 : 0.55)}
          />
          {!mini && headerBalance && showBalance && balanceText !== undefined ? (
            <HeaderBalance text={balanceText} ink={look.ink} s={s} />
          ) : !mini ? (
            <View style={[styles.kindPill, { borderColor: hexA(look.ink, 0.35), paddingHorizontal: 9 * s, height: 22 * s }]}>
              <Text maxFontSizeMultiplier={1} style={[styles.kindText, { color: look.ink, fontSize: 10.5 * s }]}>
                {KIND_LABELS[account.kind].toUpperCase()}
              </Text>
            </View>
          ) : null}
        </View>

        {!mini && (look.provider.chip || footerAction) ? (
          // Chip row; its empty right side hosts the action (e.g. "Match bank") on every card design.
          <View style={[styles.row, { justifyContent: 'flex-start', gap: 10 * s }]}>
            {look.provider.chip ? (
              <>
                <EmvChip width={40 * s} />
                <Contactless size={22 * s} color={hexA(look.ink, 0.85)} />
              </>
            ) : null}
            {footerAction ? (
              <View style={styles.pushRight}>
                <ActionPill action={footerAction} ink={look.ink} s={s} />
              </View>
            ) : null}
          </View>
        ) : null}

        <CardFooter
          mini={mini}
          s={s}
          ink={look.ink}
          name={showBalance && !mini && pocketSummary === 'label' && hasPockets ? 'Total balance' : undefined}
          balance={showBalance ? balanceText : undefined}
          last4={face.last4}
          pockets={chipText}
          morePockets={moreChips}
        />
      </View>
      {account.archived ? <View style={[StyleSheet.absoluteFill, styles.archivedVeil, { borderRadius: radius }]} /> : null}
    </View>
  );
}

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
  action,
  pockets,
  morePockets = 0,
}: {
  mini: boolean;
  s: number;
  ink: string;
  name: string | undefined;
  balance: string | undefined;
  last4: string | undefined;
  action?: CardFooterAction;
  /** Pocket chips above the balance (full cards with pockets). */
  pockets?: { label: string; value: string }[];
  morePockets?: number;
}) {
  const showLast4 = !!last4 && !mini;
  return (
    <View style={[styles.row, { alignItems: 'flex-end' }]}>
      <View style={styles.flex}>
        {name ? (
          <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: hexA(ink, 0.8), fontSize: 13 * s, fontWeight: '600' }}>
            {name}
          </Text>
        ) : null}
        {pockets && pockets.length > 0 ? (
          <View style={[styles.pocketRow, { gap: 5 * s, marginBottom: 4 * s }]}>
            {pockets.map((p, i) => (
              <View key={i} style={[styles.pocketChip, { backgroundColor: hexA(ink, 0.16), paddingHorizontal: 8 * s, height: 20 * s }]}>
                <Text numberOfLines={1} maxFontSizeMultiplier={1} style={{ color: ink, fontSize: 10.5 * s, fontWeight: '700' }}>
                  <Text style={{ color: hexA(ink, 0.7), fontWeight: '600' }}>{p.label} </Text>
                  {p.value}
                </Text>
              </View>
            ))}
            {morePockets > 0 ? (
              <View style={[styles.pocketChip, { backgroundColor: hexA(ink, 0.16), paddingHorizontal: 7 * s, height: 20 * s }]}>
                <Text maxFontSizeMultiplier={1} style={{ color: ink, fontSize: 10.5 * s, fontWeight: '700' }}>
                  +{morePockets}
                </Text>
              </View>
            ) : null}
          </View>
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
      {action || showLast4 ? (
        <View style={{ alignItems: 'flex-end', gap: 8 * s }}>
          {action ? <ActionPill action={action} ink={ink} s={s} /> : null}
          {showLast4 ? (
            <Text maxFontSizeMultiplier={1} style={{ color: hexA(ink, 0.85), fontSize: 14 * s, fontWeight: '600', letterSpacing: 1.5 * s, fontVariant: ['tabular-nums'] }}>
              •••• {last4}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ActionPill({ action, ink, s }: { action: CardFooterAction; ink: string; s: number }) {
  return (
    <Pressable
      onPress={() => {
        haptic.light();
        action.onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={action.accessibilityLabel ?? action.label}
      style={({ pressed }) => [
        styles.actionPill,
        {
          backgroundColor: hexA(ink, pressed ? 0.3 : 0.18),
          borderColor: hexA(ink, 0.3),
          paddingHorizontal: 11 * s,
          height: 30 * s,
          gap: 5 * s,
        },
      ]}
    >
      <Icon name={action.icon} size={14 * s} color={ink} />
      <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={{ color: ink, fontSize: 12.5 * s, fontWeight: '700' }}>
        {action.label}
      </Text>
    </Pressable>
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
  pushRight: { marginLeft: 'auto' },
  actionPill: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 999 },
  kindPill: { borderWidth: 1, borderRadius: 999, justifyContent: 'center' },
  kindText: { fontWeight: '700', letterSpacing: 0.8 },
  embossed: {
    letterSpacing: 0.3,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 1,
  },
  archivedVeil: { backgroundColor: 'rgba(0,0,0,0.35)' },
  pocketRow: { flexDirection: 'row', flexWrap: 'nowrap', overflow: 'hidden' },
  pocketChip: { borderRadius: 999, justifyContent: 'center', flexShrink: 1 },
  walletHeader: { position: 'absolute', left: 0, right: 0, gap: 8 },
});
