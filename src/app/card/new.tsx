import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import Animated, { FadeInRight, FadeOutLeft, LayoutAnimationConfig } from 'react-native-reanimated';
import { AccountCard } from '../../components/cards/AccountCard';
import { CardDetailsForm, draftErrors, draftInterest, type CardDraft } from '../../components/cards/CardDetailsForm';
import { StickyFooter } from '../../components/StickyFooter';
import { AppText } from '../../components/ui/AppText';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Icon } from '../../components/ui/Icon';
import { ModalHeader } from '../../components/ui/ModalHeader';
import { PressableScale } from '../../components/ui/PressableScale';
import { TextField } from '../../components/ui/TextField';
import { CUSTOM_GRADIENTS, PROVIDER_GROUPS, PROVIDERS, type Provider } from '../../constants/providers';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { parseToCentavos } from '../../lib/money';
import { ensureReminderPermission } from '../../lib/reminders';
import { useAccountsStore } from '../../store/accountsStore';
import { useUIStore } from '../../store/uiStore';
import { DURATION, EASE_OUT, FADE_IN } from '../../constants/motion';
import { useDeferredMount } from '../../hooks/useDeferredMount';

function draftFor(p: Provider): CardDraft {
  return {
    providerId: p.id,
    name: p.group === 'custom' ? '' : p.displayName,
    startingBalance: '',
    kind: p.kind,
    last4: '',
    customGradient: CUSTOM_GRADIENTS[1]!,
    customPattern: p.pattern,
    interestOn: false,
    interestRate: '',
    pocketsOn: false,
  };
}

export default function NewCardScreen() {
  const [draft, setDraft] = useState<CardDraft | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const addAccount = useAccountsStore((s) => s.addAccount);

  const save = () => {
    if (!draft) return;
    const errors = draftErrors(draft);
    if (Object.keys(errors).length > 0) {
      setShowErrors(true);
      haptic.error();
      return;
    }
    const isCustom = draft.providerId === 'custom';
    const account = addAccount({
      providerId: draft.providerId,
      name: draft.name,
      kind: draft.kind,
      startingBalance: parseToCentavos(draft.startingBalance) ?? 0,
      last4: draft.last4,
      ...(isCustom ? { customGradient: draft.customGradient, customPattern: draft.customPattern } : null),
      interest: draftInterest(draft),
      pocketsEnabled: draft.pocketsOn && draft.kind !== 'cash',
    });
    if (account.interest) void ensureReminderPermission();
    haptic.success();
    useUIStore.getState().showToast({ message: `${account.name} added`, tone: 'success' });
    router.back();
  };

  if (!draft) {
    return (
      <View style={styles.flex}>
        <ModalHeader title="Choose provider" />
        <ProviderPicker
          onPick={(p) => {
            haptic.selection();
            setDraft(draftFor(p));
            setShowErrors(false);
          }}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <ModalHeader title="Card details" leading="back" onClose={() => setDraft(null)} />
      <Animated.View key={draft.providerId} entering={FadeInRight.duration(DURATION.base).easing(EASE_OUT)} exiting={FadeOutLeft.duration(DURATION.fast)} style={styles.flex}>
        <CardDetailsForm draft={draft} onChange={(patch) => setDraft((d) => (d ? { ...d, ...patch } : d))} showErrors={showErrors} />
      </Animated.View>
      <StickyFooter>
        <Button label="Save card" icon="checkmark" size="lg" onPress={save} />
      </StickyFooter>
    </KeyboardAvoidingView>
  );
}

function ProviderPicker({ onPick }: { onPick: (p: Provider) => void }) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [query, setQuery] = useState('');
  /** The provider card grid mounts one frame after the modal opens. */
  const ready = useDeferredMount();
  const cols = width > 600 ? 3 : 2;
  const gap = spacing.md;
  const tileWidth = Math.floor((Math.min(width, 720) - spacing.xl * 2 - gap * (cols - 1)) / cols);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PROVIDER_GROUPS.map((g) => ({
      ...g,
      items: PROVIDERS.filter(
        (p) =>
          p.group === g.key &&
          (q === '' ||
            p.displayName.toLowerCase().includes(q) ||
            p.id.includes(q) ||
            (p.keywords ?? []).some((k) => k.includes(q))),
      ),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  return (
    <ScrollView contentContainerStyle={styles.pickerContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <TextField
        value={query}
        onChangeText={setQuery}
        placeholder="Search banks & e-wallets"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel="Search providers"
        left={<Icon name="search" size={18} color={colors.textSubtle} />}
      />
      {groups.length === 0 ? (
        <EmptyState
          compact
          icon="search"
          title="No matches"
          message={`Can't find "${query.trim()}"? Use Custom to design your own card.`}
          actionLabel="Create custom card"
          onAction={() => onPick(PROVIDERS.find((p) => p.group === 'custom')!)}
        />
      ) : null}
      {ready ? (
        <LayoutAnimationConfig skipEntering>
          {groups.map((g) => (
            <Animated.View key={g.key} entering={FADE_IN} style={styles.group}>
              <AppText variant="micro" tone="subtle" style={styles.groupTitle} accessibilityRole="header">
                {g.title.toUpperCase()}
              </AppText>
              <View style={[styles.grid, { gap }]}>
                {g.items.map((p) => (
                  <PressableScale
                    key={p.id}
                    onPress={() => onPick(p)}
                    accessibilityRole="button"
                    accessibilityLabel={`Add ${p.displayName}`}
                    style={[styles.tile, { width: tileWidth }]}
                  >
                    <AccountCard
                      account={{ providerId: p.id, name: p.displayName, kind: p.kind }}
                      size="mini"
                      width={tileWidth}
                      showBalance={false}
                    />
                    <AppText variant="caption" weight="600" numberOfLines={1}>
                      {p.group === 'custom' ? 'Custom bank…' : p.displayName}
                    </AppText>
                  </PressableScale>
                ))}
              </View>
            </Animated.View>
          ))}
        </LayoutAnimationConfig>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pickerContent: { paddingHorizontal: spacing.xl, paddingBottom: 60, gap: spacing.sm },
  group: { marginTop: spacing.md },
  groupTitle: { marginBottom: spacing.sm, marginLeft: spacing.xs },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  tile: { gap: spacing.xs + 2 },
});
