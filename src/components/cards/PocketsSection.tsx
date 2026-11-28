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

/** Card details: the card's own balance and each pocket, plus add / move-between actions. */
export function PocketsSection({ account }: { account: Account }) {
  const { colors } = useTheme();
  const money = useMoney();
  const balances = useBalances();
  const accounts = useAccountsStore((s) => s.accounts);
  const pockets = useMemo(() => pocketsOf(accounts, account.id), [accounts, account.id]);
  const activePockets = pockets.filter((p) => !p.archived);
  const [renaming, setRenaming] = useState(false);
  const [mainName, setMainName] = useState('');

  const addPocket = () => router.push({ pathname: '/card/pocket', params: { parentId: account.id } });

  if (pockets.length === 0) {
    if (account.archived) return null;
    return (
      <PressableScale
        onPress={addPocket}
        accessibilityRole="button"
        accessibilityLabel="Add pocket"
        style={[styles.addEmpty, { borderColor: colors.border }]}
      >
        <Icon name="add-circle-outline" size={20} color={colors.accent} />
        <View style={styles.flex}>
          <AppText variant="bodyStrong">Add pocket</AppText>
          <AppText variant="caption" tone="subtle">
            Separate balances in this account, like savings.
          </AppText>
        </View>
      </PressableScale>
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
      <AppText variant="micro" tone="subtle" style={styles.title} accessibilityRole="header">
        POCKETS
      </AppText>
      <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {rows.map((r, i) => (
          <View key={r.key}>
            {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
            <PressableScale
              onPress={r.onPress}
              scaleTo={0.98}
              accessibilityRole="button"
              accessibilityLabel={`${r.name}, ${money(r.balance)}. ${r.a11y}`}
              style={[styles.row, r.archived && styles.dim]}
            >
              <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                <AppText variant="bodyStrong" tone="accent">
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
                {money(r.balance)}
              </AppText>
              <Icon name={i === 0 ? 'create-outline' : 'chevron-forward'} size={16} color={colors.textSubtle} />
            </PressableScale>
          </View>
        ))}
      </View>
      {account.archived ? null : (
        <View style={styles.actions}>
          <Button label="Add pocket" icon="add" variant="secondary" size="sm" onPress={addPocket} style={styles.flex} />
          {activePockets.length > 0 ? (
            <Button
              label="Move money"
              icon="swap-horizontal"
              variant="secondary"
              size="sm"
              style={styles.flex}
              onPress={() =>
                router.push({
                  pathname: '/transaction/new',
                  params: { type: 'transfer', accountId: account.id, toAccountId: activePockets[0]!.id },
                })
              }
            />
          ) : null}
        </View>
      )}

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
  title: { marginLeft: spacing.xs },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  dim: { opacity: 0.5 },
  badge: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  addEmpty: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderStyle: 'dashed',
  },
});
