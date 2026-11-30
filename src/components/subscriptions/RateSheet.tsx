import { useState } from 'react';
import { KeyboardAvoidingView, Linking, Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatDistanceToNow } from 'date-fns';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { currencySymbol } from '../../lib/money';
import { legacyManualRate, manualRate } from '../../lib/subscriptions';
import { FX_ATTRIBUTION, useFxStore } from '../../store/fxStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useUIStore } from '../../store/uiStore';
import { AppText } from '../ui/AppText';
import { Button } from '../ui/Button';

/** Rates can need more precision than money (1 PHP = 0.0157 USD). */
function sanitizeRate(raw: string): string {
  let s = raw.replace(/,/g, '.').replace(/[^0-9.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) s = s.slice(0, dot + 1) + s.slice(dot + 1).replace(/\./g, '').slice(0, 4);
  if (s.startsWith('.')) s = `0${s}`;
  return s.slice(0, 12);
}

/** Shows a rate with enough digits to be useful: 63.72, 0.0157. */
export function formatRate(rate: number): string {
  return rate >= 1 ? rate.toFixed(2) : rate.toPrecision(3);
}

interface Props {
  /** Foreign currency to edit; null hides the sheet. */
  currency: string | null;
  onClose: () => void;
}

/** "1 USD = ₱ [58.40]": set your own rate, or go back to the market rate. */
export function RateSheet({ currency, onClose }: Props) {
  if (!currency) return null;
  // Keyed so the input starts from the right rate each time the sheet opens.
  return <RateSheetBody key={currency} currency={currency} onClose={onClose} />;
}

function RateSheetBody({ currency, onClose }: { currency: string; onClose: () => void }) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const home = useSettingsStore((s) => s.currency);
  const manual = useFxStore((s) => manualRate(s, currency, home));
  const market = useFxStore((s) => (s.base === home ? s.market[currency] : undefined));
  const fetchedAt = useFxStore((s) => s.fetchedAt);
  const refreshing = useFxStore((s) => s.refreshing);
  // A rate set in an older version, whose app currency isn't known: offered for confirmation.
  const legacy = useFxStore((s) => (manual === undefined ? legacyManualRate(s, currency) : undefined));
  const [value, setValue] = useState(() =>
    manual ? formatRate(manual) : legacy ? formatRate(legacy) : market ? formatRate(market) : '',
  );
  const parsed = Number(value);
  const valid = value !== '' && Number.isFinite(parsed) && parsed > 0;

  const save = () => {
    if (!valid) {
      haptic.error();
      return;
    }
    useFxStore.getState().setManual(currency, home, parsed);
    haptic.success();
    useUIStore.getState().showToast({ message: `${currency} rate saved`, tone: 'success' });
    onClose();
  };

  const useMarket = () => {
    useFxStore.getState().setManual(currency, home, null);
    haptic.success();
    useUIStore.getState().showToast({ message: `Using the market ${currency} rate`, tone: 'success' });
    onClose();
  };

  const retry = async () => {
    const r = await useFxStore.getState().refresh(home, { force: true });
    if (r === 'error') useUIStore.getState().showToast({ message: "Couldn't get rates. Check your connection.", tone: 'danger' });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Dismiss" />
      <KeyboardAvoidingView behavior="padding" style={styles.anchor} pointerEvents="box-none">
        <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
          <AppText variant="heading" accessibilityRole="header">
            {currency} exchange rate
          </AppText>
          <AppText variant="caption" tone="muted">
            Roughly what your bank charges per {currency === 'USD' ? 'dollar' : currency}, fees included. Used only for estimates.
          </AppText>

          <View style={[styles.field, { backgroundColor: colors.inputBackground }]}>
            <AppText variant="subheading">1 {currency} =</AppText>
            <View style={styles.flex} />
            <AppText variant="subheading" tone="muted">
              {currencySymbol(home)}
            </AppText>
            <TextInput
              value={value}
              onChangeText={(t) => setValue(sanitizeRate(t))}
              keyboardType="decimal-pad"
              inputMode="decimal"
              autoFocus
              placeholder="0.00"
              placeholderTextColor={colors.textSubtle}
              selectionColor={colors.accent}
              keyboardAppearance={isDark ? 'dark' : 'light'}
              accessibilityLabel={`${home} per 1 ${currency}`}
              style={[styles.input, { color: colors.text }]}
            />
          </View>

          {legacy !== undefined ? (
            <AppText variant="caption" tone="warning">
              {`This is a rate you set in an older version of Tally. Check that it's in ${home}, then save it to use it.`}
            </AppText>
          ) : null}
          <AppText variant="caption" tone="subtle">
            {market
              ? `Market rate ${currencySymbol(home)}${formatRate(market)}${fetchedAt ? `, updated ${formatDistanceToNow(new Date(fetchedAt), { addSuffix: true })}` : ''}. Tally adds what your card usually charges on top once you've confirmed a payment.`
              : refreshing
                ? 'Getting the market rate…'
                : 'No market rate yet. It downloads automatically when you’re online.'}
          </AppText>

          <View style={styles.actions}>
            {(manual !== undefined || legacy !== undefined) && market ? (
              <Button label="Use market rate" variant="secondary" onPress={useMarket} style={styles.flex} />
            ) : legacy !== undefined ? (
              <Button label="Discard older rate" variant="secondary" onPress={useMarket} style={styles.flex} />
            ) : !market ? (
              <Button label="Retry" variant="secondary" onPress={() => void retry()} loading={refreshing} style={styles.flex} />
            ) : null}
            <Button label="Save rate" icon="checkmark" onPress={save} disabled={!valid} style={styles.flex} />
          </View>

          <Pressable onPress={() => Linking.openURL(FX_ATTRIBUTION.url).catch(() => undefined)} accessibilityRole="link" hitSlop={8}>
            <AppText variant="micro" tone="subtle" align="center">
              {FX_ATTRIBUTION.label}
            </AppText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  anchor: { flex: 1, justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.sm },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    minHeight: 56,
    marginTop: spacing.sm,
  },
  input: { minWidth: 80, fontSize: 22, fontWeight: '700', textAlign: 'right', paddingVertical: spacing.sm, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
});
