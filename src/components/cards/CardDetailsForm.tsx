import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { CUSTOM_GRADIENTS, CUSTOM_PROVIDER_ID, getProvider, KIND_OPTIONS } from '../../constants/providers';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { canEarnInterest } from '../../lib/interest';
import { parseToCentavos } from '../../lib/money';
import type { AccountKind } from '../../types/models';
import { AmountInput } from '../AmountInput';
import { AppText } from '../ui/AppText';
import { Chip } from '../ui/Chip';
import { ListRow } from '../ui/ListGroup';
import { PressableScale } from '../ui/PressableScale';
import { TextField } from '../ui/TextField';
import { AccountCard } from './AccountCard';
import { Icon } from '../ui/Icon';
import { FADE_IN } from '../../constants/motion';

export interface CardDraft {
  providerId: string;
  name: string;
  /** Raw amount input string. */
  startingBalance: string;
  kind: AccountKind;
  last4: string;
  customProviderName: string;
  customGradient: [string, string];
  /** Interest tracking (not offered for cash or credit cards). */
  interestOn: boolean;
  /** Raw rate input, percent per year. */
  interestRate: string;
  interestTaxed: boolean;
}

/** Parses "3.5" / "3.5%" to 3.5; null when it isn't a usable rate. */
export function parseRate(v: string): number | null {
  const n = Number(v.replace('%', '').replace(',', '.').trim());
  return v.trim() !== '' && Number.isFinite(n) && n > 0 && n <= 100 ? n : null;
}

/** The interest settings to save for a draft (null = off). */
export function draftInterest(d: CardDraft): { rate: number; taxWithheld: boolean } | null {
  const rate = parseRate(d.interestRate);
  return d.interestOn && canEarnInterest(d.kind) && rate !== null ? { rate, taxWithheld: d.interestTaxed } : null;
}

export function draftErrors(d: CardDraft): {
  name?: string;
  startingBalance?: string;
  last4?: string;
  customProviderName?: string;
  interestRate?: string;
} {
  const e: ReturnType<typeof draftErrors> = {};
  if (d.name.trim() === '') e.name = 'Give this card a nickname.';
  if (d.startingBalance !== '' && parseToCentavos(d.startingBalance) === null) e.startingBalance = 'Enter a valid amount.';
  if (d.last4 !== '' && !/^\d{4}$/.test(d.last4)) e.last4 = 'Use exactly 4 digits, or leave it blank.';
  if (d.providerId === CUSTOM_PROVIDER_ID && d.customProviderName.trim() === '') e.customProviderName = 'Enter the bank or brand name.';
  if (d.interestOn && canEarnInterest(d.kind) && parseRate(d.interestRate) === null) e.interestRate = 'Enter the yearly rate, e.g. 3.5.';
  return e;
}

interface Props {
  draft: CardDraft;
  onChange: (patch: Partial<CardDraft>) => void;
  showErrors: boolean;
  /** Label for the balance field. */
  balanceLabel?: string;
}

/** Card details form with a live preview at the top. */
export function CardDetailsForm({ draft, onChange, showErrors, balanceLabel = 'Starting balance' }: Props) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const previewWidth = Math.min(width - spacing.xl * 2, 420);
  const errors = showErrors ? draftErrors(draft) : {};
  const provider = getProvider(draft.providerId);
  const isCustom = provider.id === CUSTOM_PROVIDER_ID;
  const isCash = provider.group === 'cash';

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      automaticallyAdjustKeyboardInsets
    >
      <Animated.View entering={FADE_IN} style={styles.preview}>
        <AccountCard
          account={{
            providerId: draft.providerId,
            name: draft.name || provider.displayName,
            kind: draft.kind,
            ...(draft.last4.length === 4 ? { last4: draft.last4 } : null),
            customProviderName: draft.customProviderName,
            customGradient: draft.customGradient,
          }}
          balance={parseToCentavos(draft.startingBalance) ?? 0}
          revealBalance
          width={previewWidth}
        />
        <AppText variant="caption" tone="subtle" align="center">
          Live preview
        </AppText>
      </Animated.View>

      <View style={styles.fields}>
        {isCustom ? (
          <>
            <TextField
              label="Bank / brand name"
              value={draft.customProviderName}
              onChangeText={(t) => onChange({ customProviderName: t })}
              placeholder="e.g. AUB, EastWest, Komo"
              maxLength={24}
              error={errors.customProviderName}
              autoCapitalize="words"
            />
            <View style={styles.block}>
              <AppText variant="caption" tone="muted" style={styles.label}>
                Card color
              </AppText>
              <View style={styles.swatches}>
                {CUSTOM_GRADIENTS.map((g) => {
                  const selected = g[0] === draft.customGradient[0] && g[1] === draft.customGradient[1];
                  return (
                    <PressableScale
                      key={g.join('-')}
                      onPress={() => {
                        haptic.selection();
                        onChange({ customGradient: g });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Color ${g[0]}`}
                      accessibilityState={{ selected }}
                      style={[styles.swatch, { borderColor: selected ? colors.text : colors.transparent }]}
                    >
                      <View style={[styles.swatchInner, { backgroundColor: g[0] }]}>
                        <View style={[styles.swatchHalf, { backgroundColor: g[1] }]} />
                        {selected ? <Icon name="checkmark" size={16} color={colors.white} /> : null}
                      </View>
                    </PressableScale>
                  );
                })}
              </View>
            </View>
          </>
        ) : null}

        <TextField
          label="Nickname"
          value={draft.name}
          onChangeText={(t) => onChange({ name: t })}
          placeholder={provider.displayName}
          maxLength={28}
          error={errors.name}
          autoCapitalize="words"
        />

        <AmountInput
          label={balanceLabel}
          value={draft.startingBalance}
          onChangeText={(t) => onChange({ startingBalance: t })}
          error={errors.startingBalance}
          helper="The amount in this account before you started tracking. 0 is fine."
        />

        {!isCash ? (
          <View style={styles.block}>
            <AppText variant="caption" tone="muted" style={styles.label}>
              Type
            </AppText>
            <View style={styles.chips}>
              {KIND_OPTIONS.filter((k) => k.value !== 'cash').map((k) => (
                <Chip key={k.value} label={k.label} selected={draft.kind === k.value} onPress={() => onChange({ kind: k.value })} />
              ))}
            </View>
          </View>
        ) : null}

        {!isCash ? (
          <TextField
            label="Last 4 digits (optional)"
            value={draft.last4}
            onChangeText={(t) => onChange({ last4: t.replace(/\D/g, '').slice(0, 4) })}
            placeholder="e.g. 4821"
            keyboardType="number-pad"
            maxLength={4}
            error={errors.last4}
            helper="Display only. Never enter your full card number."
          />
        ) : null}

        {canEarnInterest(draft.kind) ? (
          <View style={styles.block}>
            <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <ListRow
                icon="trending-up"
                label="Earns interest"
                hint="Tally adds an estimate at the end of each month and reminds you to check it."
                switchValue={draft.interestOn}
                onSwitchChange={(v) => onChange({ interestOn: v })}
              />
              {draft.interestOn ? (
                <>
                  <View style={[styles.sep, { backgroundColor: colors.separator }]} />
                  <View style={styles.inner}>
                    <TextField
                      label="Interest rate (% per year)"
                      value={draft.interestRate}
                      onChangeText={(t) => onChange({ interestRate: t.replace(/[^0-9.,]/g, '').slice(0, 6) })}
                      placeholder="e.g. 3.5"
                      keyboardType="decimal-pad"
                      inputMode="decimal"
                      error={errors.interestRate}
                      helper="Only used for the estimate. Your bank app has the real amount."
                    />
                  </View>
                  <View style={[styles.sep, { backgroundColor: colors.separator }]} />
                  <ListRow
                    icon="receipt-outline"
                    label="20% tax withheld"
                    hint="Banks in the Philippines deduct this before crediting interest."
                    switchValue={draft.interestTaxed}
                    onSwitchChange={(v) => onChange({ interestTaxed: v })}
                  />
                </>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 140 },
  preview: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  fields: { paddingHorizontal: spacing.xl, gap: spacing.lg },
  block: { gap: spacing.sm },
  label: { marginLeft: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  inner: { padding: spacing.lg },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 48, height: 48, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  swatchInner: { flex: 1, borderRadius: radius.pill, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  swatchHalf: { position: 'absolute', right: 0, bottom: 0, width: '50%', height: '100%' },
});
