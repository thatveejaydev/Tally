import { useRef, type ComponentRef, type Ref } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { CURRENCIES, currencySymbol, prettifyAmountInput, sanitizeAmountInput } from '../lib/money';
import { useSettingsStore } from '../store/settingsStore';
import { AppText } from './ui/AppText';
import { Icon } from './ui/Icon';

interface Props {
  /** Sanitised raw string, e.g. "1250.5". Parse with parseToCentavos(). */
  value: string;
  onChangeText: (raw: string) => void;
  variant?: 'hero' | 'field';
  autoFocus?: boolean;
  color?: string;
  label?: string;
  error?: string | null;
  helper?: string;
  placeholder?: string;
  accessibilityLabel?: string;
  ref?: Ref<ComponentRef<typeof TextInput>>;
  /** Currency of the amount (defaults to the app currency). */
  currency?: string;
  /** Makes the currency prefix a button (field variant), e.g. to open a currency picker. */
  onPressCurrency?: () => void;
}

/** Currency amount input: currency prefix, decimal keyboard, max 2 decimals, thousands separators. */
export function AmountInput({
  value,
  onChangeText,
  variant = 'field',
  autoFocus,
  color,
  label,
  error,
  helper,
  placeholder = '0',
  accessibilityLabel,
  ref,
  currency: currencyProp,
  onPressCurrency,
}: Props) {
  const { colors, isDark } = useTheme();
  const appCurrency = useSettingsStore((s) => s.currency);
  const currency = currencyProp ?? appCurrency;
  const localRef = useRef<ComponentRef<typeof TextInput>>(null);
  const symbol = currencySymbol(currency);
  const hero = variant === 'hero';
  const tint = color ?? colors.text;

  const setRefs = (node: ComponentRef<typeof TextInput> | null) => {
    localRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref && typeof ref === 'object') (ref as { current: typeof node }).current = node;
  };

  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="caption" tone="muted" style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <Pressable
        onPress={() => localRef.current?.focus()}
        accessible={false}
        style={[
          hero ? styles.heroBox : styles.fieldBox,
          !hero && { backgroundColor: colors.inputBackground, borderColor: error ? colors.danger : colors.transparent },
        ]}
      >
        <AppText
          style={hero ? styles.heroSymbol : styles.fieldSymbol}
          color={value === '' ? colors.textSubtle : tint}
          maxFontSizeMultiplier={1.2}
        >
          {symbol}
        </AppText>
        <TextInput
          ref={setRefs}
          value={prettifyAmountInput(value)}
          onChangeText={(t) => onChangeText(sanitizeAmountInput(t))}
          keyboardType="decimal-pad"
          inputMode="decimal"
          autoFocus={autoFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.textSubtle}
          selectionColor={tint}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          maxFontSizeMultiplier={1.2}
          accessibilityLabel={accessibilityLabel ?? label ?? 'Amount'}
          style={[
            hero ? styles.heroInput : styles.fieldInput,
            { color: tint, fontVariant: ['tabular-nums'] },
          ]}
        />
        {onPressCurrency && !hero ? (
          <Pressable
            onPress={onPressCurrency}
            accessibilityRole="button"
            accessibilityLabel={`Currency, ${CURRENCIES.find((c) => c.code === currency)?.name ?? currency}`}
            accessibilityHint="Changes the currency"
            hitSlop={6}
            style={[styles.currencyButton, { borderLeftColor: colors.border }]}
          >
            <AppText variant="bodyStrong" color={colors.text} maxFontSizeMultiplier={1.2}>
              {currency}
            </AppText>
            <Icon name="chevron-down" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="danger" align={hero ? 'center' : 'left'} style={styles.meta}>
          {error}
        </AppText>
      ) : helper ? (
        <AppText variant="caption" tone="subtle" align={hero ? 'center' : 'left'} style={styles.meta}>
          {helper}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { marginLeft: spacing.xs },
  heroBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    minHeight: 76,
  },
  heroSymbol: { fontSize: 34, fontWeight: '700', marginRight: spacing.xs },
  heroInput: { fontSize: 52, fontWeight: '800', letterSpacing: -1.5, minWidth: 60, padding: 0 },
  fieldBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.md,
    minHeight: 52,
  },
  fieldSymbol: { fontSize: 17, fontWeight: '600', marginRight: spacing.xs },
  currencyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'stretch',
    paddingLeft: spacing.md,
    marginLeft: spacing.sm,
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  fieldInput: { flex: 1, fontSize: 17, fontWeight: '600', paddingVertical: spacing.md },
  meta: { paddingHorizontal: spacing.xs },
});
