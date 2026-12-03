import { Fragment, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from './AppText';
import { Chip } from './Chip';
import { Icon, type IconName } from './Icon';
import { SheetModal } from './SheetModal';

export interface SheetOption<T> {
  value: T;
  label: string;
  description?: string;
  left?: ReactNode;
  /** Heading shown above the first option of each run of options sharing a group. */
  group?: string;
}

interface Props<T> {
  visible: boolean;
  title: string;
  message?: string;
  options: SheetOption<T>[];
  selected?: T;
  onSelect: (value: T) => void;
  onClose: () => void;
  /** Button beside the title, e.g. "Add new". */
  action?: { label: string; icon?: IconName; onPress: () => void };
}

/** Bottom sheet picker for a single choice. */
export function OptionSheet<T>({ visible, title, message, options, selected, onSelect, onClose, action }: Props<T>) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <SheetModal visible={visible} onClose={onClose} maxHeight="75%">
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <View style={styles.titleRow}>
          <AppText variant="heading" style={[styles.title, styles.flex]} accessibilityRole="header">
            {title}
          </AppText>
          {action ? <Chip label={action.label} icon={action.icon} onPress={action.onPress} /> : null}
        </View>
        {message ? (
          <AppText variant="body" tone="muted" style={styles.message}>
            {message}
          </AppText>
        ) : null}
        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: spacing.sm }}>
          {options.map((o, i) => {
            const isSel = selected !== undefined && o.value === selected;
            const heading = o.group && o.group !== options[i - 1]?.group ? o.group : null;
            return (
              <Fragment key={`${String(o.value)}-${i}`}>
              {heading ? (
                <AppText variant="micro" tone="muted" accessibilityRole="header" style={[styles.group, i === 0 && styles.firstGroup]}>
                  {heading.toUpperCase()}
                </AppText>
              ) : null}
              <Pressable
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
                <View style={styles.flex}>
                  <AppText variant="bodyStrong">{o.label}</AppText>
                  {o.description ? (
                    <AppText variant="caption" tone="muted">
                      {o.description}
                    </AppText>
                  ) : null}
                </View>
                {isSel ? <Icon name="checkmark-circle" size={22} color={colors.accent} /> : null}
              </Pressable>
              </Fragment>
            );
          })}
        </ScrollView>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.md },
  title: { marginBottom: spacing.xs, paddingHorizontal: spacing.xs },
  message: { marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  list: { marginTop: spacing.sm, flexShrink: 1 },
  group: { paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  firstGroup: { paddingTop: spacing.xs },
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
