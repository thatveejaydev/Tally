import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from './AppText';
import { Icon } from './Icon';

export interface SheetOption<T> {
  value: T;
  label: string;
  description?: string;
  left?: ReactNode;
}

interface Props<T> {
  visible: boolean;
  title: string;
  message?: string;
  options: SheetOption<T>[];
  selected?: T;
  onSelect: (value: T) => void;
  onClose: () => void;
}

/** Bottom sheet picker for a single choice. */
export function OptionSheet<T>({ visible, title, message, options, selected, onSelect, onClose }: Props<T>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel="Dismiss" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <AppText variant="heading" style={styles.title} accessibilityRole="header">
          {title}
        </AppText>
        {message ? (
          <AppText variant="body" tone="muted" style={styles.message}>
            {message}
          </AppText>
        ) : null}
        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: spacing.sm }}>
          {options.map((o, i) => {
            const isSel = selected !== undefined && o.value === selected;
            return (
              <Pressable
                key={`${String(o.value)}-${i}`}
                onPress={() => {
                  haptic.selection();
                  onSelect(o.value);
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={o.label}
                style={({ pressed }) => [
                  styles.option,
                  { backgroundColor: pressed ? colors.surfacePressed : isSel ? colors.accentSoft : colors.transparent },
                ]}
              >
                {o.left}
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyStrong">{o.label}</AppText>
                  {o.description ? (
                    <AppText variant="caption" tone="muted">
                      {o.description}
                    </AppText>
                  ) : null}
                </View>
                {isSel ? <Icon name="checkmark-circle" size={22} color={colors.accent} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '75%',
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.md },
  title: { marginBottom: spacing.xs, paddingHorizontal: spacing.xs },
  message: { marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  list: { marginTop: spacing.sm },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: HIT_TARGET + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
});
