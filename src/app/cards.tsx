import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Animated from 'react-native-reanimated';
import { AccountCard } from '../components/cards/AccountCard';
import { AppText } from '../components/ui/AppText';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { IconButton } from '../components/ui/IconButton';
import { ModalHeader } from '../components/ui/ModalHeader';
import { PressableScale } from '../components/ui/PressableScale';
import { Screen } from '../components/ui/Screen';
import { SortableList } from '../components/ui/SortableList';
import { FADE_IN } from '../constants/motion';
import { KIND_LABELS } from '../constants/providers';
import { radius, spacing } from '../constants/theme';
import { useBalances, useSortedAccounts } from '../hooks/useBalances';
import { useMoney } from '../hooks/useMoney';
import { useTheme } from '../hooks/useTheme';
import { haptic } from '../lib/haptics';
import { groupBalance, pocketsOf } from '../lib/pockets';
import { useAccountsStore } from '../store/accountsStore';
import type { Account } from '../types/models';

const THUMB_WIDTH = 56;
/** Row padding + thumbnail + gap, so separators start at the text. */
const SEPARATOR_INSET = spacing.md + THUMB_WIDTH + spacing.md;

function openCard(a: Account) {
  router.push({ pathname: '/card/[id]', params: { id: a.id } });
}

const addCard = () => router.push('/card/new');

/** All cards as one list: tap to open, drag the handle to reorder, archived ones collapsed below. */
export default function CardsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { cards: active, archivedCards: archived } = useSortedAccounts();
  const [showArchived, setShowArchived] = useState(false);
  const [dragging, setDragging] = useState(false);
  const reorderAccounts = useAccountsStore((s) => s.reorderAccounts);

  return (
    <Screen topInset={false}>
      <ModalHeader
        title="Accounts"
        leading="back"
        right={<IconButton icon="add" onPress={addCard} pressOnTouch accessibilityLabel="Add account" background={colors.accentSoft} color={colors.accent} />}
      />

      {/* Scrolling pauses while a row is dragged so the two gestures don't fight. */}
      <ScrollView
        scrollEnabled={!dragging}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.xxl }]}
      >
        {active.length === 0 && archived.length === 0 ? (
          <EmptyState
            icon="card"
            title="No accounts yet"
            message="Add your bank accounts, e-wallets and cash to start tracking your balances."
            actionLabel="Add your first account"
            onAction={addCard}
          />
        ) : null}

        {active.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <AppText variant="micro" tone="subtle" style={styles.flex} accessibilityRole="header">
                {`ACTIVE · ${active.length}`}
              </AppText>
              {active.length > 1 ? (
                <AppText variant="micro" tone="subtle">
                  Drag ≡ to reorder
                </AppText>
              ) : null}
            </View>
            <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <SortableList
                items={active}
                itemLabel={(a) => a.name}
                separatorInset={SEPARATOR_INSET}
                onDragChange={setDragging}
                onReorder={(ids) => {
                  reorderAccounts(ids);
                  haptic.success();
                }}
                renderItem={(a) => <CardRow account={a} onPress={openCard} />}
              />
            </View>
          </View>
        ) : null}

        {archived.length > 0 ? (
          <View style={styles.section}>
            <PressableScale
              onPress={() => setShowArchived((v) => !v)}
              hapticFeedback="selection"
              accessibilityRole="button"
              accessibilityState={{ expanded: showArchived }}
              accessibilityLabel={`Archived accounts, ${archived.length}`}
              style={styles.sectionHead}
            >
              <AppText variant="micro" tone="subtle" style={styles.flex}>
                {`ARCHIVED · ${archived.length}`}
              </AppText>
              <Icon name={showArchived ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textSubtle} />
            </PressableScale>
            {showArchived ? (
              <Animated.View entering={FADE_IN} style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {archived.map((a, i) => (
                  <View key={a.id}>
                    {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                    <View style={styles.archivedRow}>
                      <CardRow account={a} onPress={openCard} dim />
                      <Icon name="chevron-forward" size={16} color={colors.textSubtle} />
                    </View>
                  </View>
                ))}
              </Animated.View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Thumbnail, name, a short detail line and the card's total (incl. pockets). */
function CardRow({ account, onPress, dim }: { account: Account; onPress: (a: Account) => void; dim?: boolean }) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const accounts = useAccountsStore((s) => s.accounts);
  const pockets = pocketsOf(accounts, account.id).filter((p) => !p.archived).length;
  const total = groupBalance(account.id, accounts, balances);
  const detail = [
    KIND_LABELS[account.kind],
    pockets > 0 ? `${pockets} pocket${pockets === 1 ? '' : 's'}` : null,
    account.interest ? `${account.interest.rate}% interest` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const amount = money(total, { mask: true });

  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress(account);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${account.name}, ${amount}. ${detail}`}
      accessibilityHint="Opens the card"
      style={({ pressed }) => [styles.row, dim && styles.dim, pressed && { backgroundColor: colors.surfacePressed }]}
    >
      <AccountCard account={account} size="mini" width={THUMB_WIDTH} showBalance={false} />
      <View style={styles.flex}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {account.name}
        </AppText>
        <AppText variant="caption" tone="subtle" numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <AppText variant="bodyStrong" tabular numberOfLines={1} style={styles.amount}>
        {amount}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { paddingHorizontal: spacing.xl },
  section: { marginTop: spacing.lg, gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32, paddingHorizontal: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  archivedRow: { flexDirection: 'row', alignItems: 'center', paddingRight: spacing.md },
  amount: { maxWidth: '40%' },
  dim: { opacity: 0.6 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: SEPARATOR_INSET },
});
