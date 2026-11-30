import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { radius, spacing } from '../../constants/theme';
import { useBalances } from '../../hooks/useBalances';
import { useMoney } from '../../hooks/useMoney';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { isSpendable, mainPocketName, pocketsOf } from '../../lib/pockets';
import { useAccountsStore } from '../../store/accountsStore';
import type { Account } from '../../types/models';
import { AppText } from '../ui/AppText';
import { BottomSheet } from '../ui/BottomSheet';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';
import { TextField } from '../ui/TextField';

/** Card details: the card's own balance and each pocket, with an "Add pocket" link in the header. */
export function PocketsSection({ account }: { account: Account }) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const accounts = useAccountsStore((s) => s.accounts);
  const pockets = useMemo(() => pocketsOf(accounts, account.id), [accounts, account.id]);
  const [renaming, setRenaming] = useState(false);
  const [mainName, setMainName] = useState('');

  const addPocket = () => router.push({ pathname: '/card/pocket', params: { parentId: account.id } });

  const header = (
    <View style={styles.header}>
      <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
        Pockets
      </AppText>
      {account.archived ? null : (
        <PressableScale
          onPress={addPocket}
          hapticFeedback="selection"
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Add pocket"
          style={styles.addLink}
        >
          <Icon name="add" size={18} color={colors.accent} />
          <AppText variant="bodyStrong" tone="accent">
            Add pocket
          </AppText>
        </PressableScale>
      )}
    </View>
  );

  if (pockets.length === 0) {
    if (account.archived) return null;
    return (
      <View style={styles.wrap}>
        {header}
        <AppText variant="caption" tone="subtle" style={styles.emptyHint}>
          No pockets yet. Add one for separate balances in this account, like savings.
        </AppText>
      </View>
    );
  }

  const openRename = () => {
    setMainName(mainPocketName(account));
    setRenaming(true);
  };

  const saveRename = () => {
    if (mainName.trim() === '') return;
    useAccountsStore.getState().updateAccount(account.id, { mainPocketName: mainName });
    haptic.success();
    setRenaming(false);
  };

  const rows: { key: string; name: string; hint: string; balance: number; archived?: boolean; onPress: () => void; a11y: string }[] = [
    {
      key: account.id,
      name: mainPocketName(account),
      hint: 'Main · spendable',
      balance: balances[account.id] ?? 0,
      onPress: openRename,
      a11y: `Rename ${mainPocketName(account)}`,
    },
    ...pockets.map((p) => ({
      key: p.id,
      name: p.name,
      hint: [
        p.archived ? 'Archived' : isSpendable(p) ? 'Spendable' : 'Set aside',
        p.interest ? `${p.interest.rate}%/yr` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      balance: balances[p.id] ?? 0,
      archived: p.archived,
      onPress: () => router.push({ pathname: '/card/[id]', params: { id: p.id } }),
      a11y: `Open ${p.name}`,
    })),
  ];

  return (
    <View style={styles.wrap}>
      {header}
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {rows.map((r, i) => {
          const balanceText = money(r.balance, { mask: true });
          return (
            <View key={r.key}>
              {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
              <PressableScale
                onPress={r.onPress}
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityLabel={`${r.name}, ${balanceText}. ${r.a11y}`}
                style={[styles.row, r.archived && styles.dim]}
              >
                <View style={[styles.badge, { backgroundColor: colors.surfaceAlt }]}>
                  <AppText variant="bodyStrong">
                    {r.name.charAt(0).toUpperCase()}
                  </AppText>
                </View>
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {r.name}
                  </AppText>
                  <AppText variant="caption" tone="subtle" numberOfLines={1}>
                    {r.hint}
                  </AppText>
                </View>
                <AppText variant="bodyStrong" tabular numberOfLines={1}>
                  {balanceText}
                </AppText>
                <Icon name={i === 0 ? 'create-outline' : 'chevron-forward'} size={16} color={colors.textSubtle} />
              </PressableScale>
            </View>
          );
        })}
      </View>
      <BottomSheet visible={renaming} title="Rename balance" message={`The name of ${account.name}'s own balance, next to its pockets.`} onClose={() => setRenaming(false)}>
        <TextField value={mainName} onChangeText={setMainName} placeholder="e.g. Wallet" maxLength={20} autoCapitalize="words" autoFocus />
        <Button label="Save" icon="checkmark" onPress={saveRename} disabled={mainName.trim() === ''} />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { marginTop: spacing.lg, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs },
  addLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36 },
  emptyHint: { marginLeft: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  dim: { opacity: 0.5 },
  badge: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
