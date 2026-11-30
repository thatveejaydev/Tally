import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SettingsPage, SettingsSection } from '../../components/settings/SettingsList';
import { formatRate, RateSheet } from '../../components/subscriptions/RateSheet';
import { AppText } from '../../components/ui/AppText';
import { Icon } from '../../components/ui/Icon';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { CURRENCIES, currencySymbol, type CurrencyInfo } from '../../lib/money';
import { isForeign, legacyManualRate, manualRate, subscriptionCurrency } from '../../lib/subscriptions';
import { useFxStore } from '../../store/fxStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useSubscriptionsStore } from '../../store/subscriptionsStore';

/** Exchange rates for foreign subscriptions: listed on the page, tap one to edit it. */
export default function ExchangeRatesScreen() {
  const home = useSettingsStore((s) => s.currency);
  const fxBase = useFxStore((s) => s.base);
  const fxMarket = useFxStore((s) => s.market);
  const fxManual = useFxStore((s) => s.manual);
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const [editing, setEditing] = useState<string | null>(null);

  // Currencies billed by active subscriptions come first; they're the rates that matter.
  const { inUse, others } = useMemo(() => {
    const used = new Set(subs.filter((s) => s.status === 'active' && isForeign(s, home)).map((s) => subscriptionCurrency(s, home)));
    const foreign = CURRENCIES.filter((c) => c.code !== home);
    return { inUse: foreign.filter((c) => used.has(c.code)), others: foreign.filter((c) => !used.has(c.code)) };
  }, [subs, home]);

  const describe = (code: string) => {
    const manual = manualRate({ manual: fxManual }, code, home);
    const rate = manual ?? (fxBase === home ? fxMarket[code] : undefined);
    const legacy = manual === undefined ? legacyManualRate({ manual: fxManual }, code) : undefined;
    if (legacy !== undefined) return `Your older rate ${formatRate(legacy)} · tap to confirm${rate !== undefined ? ` (market ${currencySymbol(home)}${formatRate(rate)})` : ''}`;
    if (rate === undefined) return 'No rate yet';
    return `1 ${code} = ${currencySymbol(home)}${formatRate(rate)} · ${manual !== undefined ? 'your rate' : 'market'}`;
  };

  const row = (c: CurrencyInfo) => <RateRow key={c.code} currency={c} detail={describe(c.code)} onPress={() => setEditing(c.code)} />;

  return (
    <SettingsPage title="Exchange rates" overlay={<RateSheet currency={editing} onClose={() => setEditing(null)} />}>
      <AppText variant="body" tone="muted" style={styles.intro}>
        {`Used to estimate foreign subscriptions in ${home}. Market rates update daily; a rate you set always wins.`}
      </AppText>
      {inUse.length > 0 ? <SettingsSection title="In use">{inUse.map(row)}</SettingsSection> : null}
      <SettingsSection title={inUse.length > 0 ? 'Other currencies' : undefined}>{others.map(row)}</SettingsSection>
    </SettingsPage>
  );
}

function RateRow({ currency, detail, onPress }: { currency: CurrencyInfo; detail: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={() => {
        haptic.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={`${currency.name}, ${detail}`}
      accessibilityHint="Edit the rate"
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
    >
      <View style={[styles.symbol, { backgroundColor: colors.surfaceAlt }]}>
        <AppText variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit>
          {currency.symbol}
        </AppText>
      </View>
      <View style={styles.flex}>
        <AppText variant="subheading" style={styles.label} numberOfLines={1}>
          {currency.name}
        </AppText>
        <AppText variant="body" tone="muted" numberOfLines={1}>
          {detail}
        </AppText>
      </View>
      <Icon name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  intro: { paddingHorizontal: spacing.xl, paddingTop: spacing.xs },
  // Matches SettingsRow's spacing.
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, minHeight: 64 },
  symbol: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  label: { fontWeight: '500' },
});
