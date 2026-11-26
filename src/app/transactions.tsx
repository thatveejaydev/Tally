import { useMemo, useState } from 'react';
import { ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { openTransaction, SectionHeader } from '../components/transactions/GroupedTransactions';
import { SwipeableTransactionRow } from '../components/transactions/SwipeableTransactionRow';
import { AppText } from '../components/ui/AppText';
import { Chip } from '../components/ui/Chip';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { IconButton } from '../components/ui/IconButton';
import { ModalHeader } from '../components/ui/ModalHeader';
import { TextField } from '../components/ui/TextField';
import { radius, spacing } from '../constants/theme';
import { useSortedAccounts } from '../hooks/useBalances';
import { useFilteredTransactions } from '../hooks/useFilteredTransactions';
import { useTheme } from '../hooks/useTheme';
import { dayLabel } from '../lib/dates';
import { groupByDay } from '../lib/selectors';
import type { TransactionType } from '../types/models';

type TypeFilter = 'all' | TransactionType;

/** Full, searchable transaction list. */
export default function AllTransactionsScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { all } = useSortedAccounts();
  const [query, setQuery] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [type, setType] = useState<TypeFilter>('all');
  const list = useFilteredTransactions({ accountId, query });
  const filtered = useMemo(() => (type === 'all' ? list : list.filter((t) => t.type === type)), [list, type]);
  const sections = useMemo(() => groupByDay(filtered, dayLabel), [filtered]);

  return (
    <View style={styles.flex}>
      <ModalHeader
        title="All transactions"
        leading="back"
        right={<IconButton icon="add" onPress={() => router.push('/transaction/new')} pressOnTouch accessibilityLabel="Add transaction" background={colors.accentSoft} color={colors.accent} />}
      />
      <View style={styles.filters}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Search notes, categories, amounts"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Search transactions"
          left={<Icon name="search" size={18} color={colors.textSubtle} />}
          right={query ? <IconButton icon="close-circle" size={18} onPress={() => setQuery('')} accessibilityLabel="Clear search" background={colors.transparent} color={colors.textSubtle} /> : undefined}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow} keyboardShouldPersistTaps="handled">
          {(['all', 'expense', 'income', 'transfer'] as const).map((t) => (
            <Chip key={t} label={t === 'all' ? 'All types' : t[0]!.toUpperCase() + t.slice(1)} selected={type === t} onPress={() => setType(t)} />
          ))}
          <View style={[styles.divider, { backgroundColor: colors.border }]} />
          <Chip label="All cards" selected={accountId === null} onPress={() => setAccountId(null)} />
          {all.map((a) => (
            <Chip key={a.id} label={a.name} selected={accountId === a.id} onPress={() => setAccountId(a.id)} />
          ))}
        </ScrollView>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(t) => t.id}
        stickySectionHeadersEnabled={false}
        keyboardDismissMode="on-drag"
        contentContainerStyle={[styles.listContent, { paddingBottom: insets.bottom + 40 }]}
        renderSectionHeader={({ section }) => <SectionHeader section={section} perspectiveAccountId={accountId ?? undefined} />}
        renderItem={({ item, index, section }) => (
          <View
            style={[
              { backgroundColor: colors.surface, borderColor: colors.border },
              styles.itemWrap,
              index === 0 && styles.first,
              index === section.data.length - 1 && styles.last,
            ]}
          >
            {index > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
            <SwipeableTransactionRow tx={item} onPress={openTransaction} perspectiveAccountId={accountId ?? undefined} />
          </View>
        )}
        ListHeaderComponent={
          filtered.length > 0 ? (
            <AppText variant="caption" tone="subtle" style={styles.count}>
              {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
            </AppText>
          ) : undefined
        }
        ListEmptyComponent={
          <EmptyState
            icon={query ? 'search' : 'receipt-outline'}
            title={query ? 'No matches' : 'No transactions'}
            message={query ? 'Try a different search or filter.' : 'Tap + to record your first transaction.'}
            actionLabel={query ? undefined : 'Add transaction'}
            onAction={() => router.push('/transaction/new')}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  filters: { paddingHorizontal: spacing.xl, gap: spacing.xs },
  chipRow: { gap: spacing.sm, paddingVertical: spacing.xs, alignItems: 'center' },
  divider: { width: StyleSheet.hairlineWidth, height: 24, marginHorizontal: spacing.xs },
  listContent: { paddingHorizontal: spacing.xl },
  count: { marginTop: spacing.sm, marginLeft: spacing.xs },
  itemWrap: { borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  first: { borderTopWidth: StyleSheet.hairlineWidth, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
  last: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 70 },
});
