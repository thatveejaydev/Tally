import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { CUSTOM_GRADIENTS, CUSTOM_PROVIDER_ID, getProvider, KIND_OPTIONS } from '../../constants/providers';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { parseToCentavos } from '../../lib/money';
import type { AccountKind } from '../../types/models';
import { AmountInput } from '../AmountInput';
import { AppText } from '../ui/AppText';
import { Chip } from '../ui/Chip';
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
}

export function draftErrors(d: CardDraft): { name?: string; startingBalance?: string; last4?: string; customProviderName?: string } {
  const e: ReturnType<typeof draftErrors> = {};
  if (d.name.trim() === '') e.name = 'Give this card a nickname.';
  if (d.startingBalance !== '' && parseToCentavos(d.startingBalance) === null) e.startingBalance = 'Enter a valid amount.';
  if (d.last4 !== '' && !/^\d{4}$/.test(d.last4)) e.last4 = 'Use exactly 4 digits, or leave it blank.';
  if (d.providerId === CUSTOM_PROVIDER_ID && d.customProviderName.trim() === '') e.customProviderName = 'Enter the bank or brand name.';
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
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 48, height: 48, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  swatchInner: { flex: 1, borderRadius: radius.pill, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  swatchHalf: { position: 'absolute', right: 0, bottom: 0, width: '50%', height: '100%' },
});
