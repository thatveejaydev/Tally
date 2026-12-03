import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from '../ui/AppText';
import { Icon, type IconName } from '../ui/Icon';
import { IconButton } from '../ui/IconButton';
import { Screen } from '../ui/Screen';

/** A Settings sub-page: back button, large left-aligned title, scrolling content. */
export function SettingsPage({
  title,
  children,
  overlay,
  backTo = '/settings',
}: {
  title: string;
  children: ReactNode;
  /** Sheets etc., rendered outside the scroll view. */
  overlay?: ReactNode;
  /** Where back goes when there's no history (e.g. opened from a deep link). */
  backTo?: '/settings' | '/';
}) {
  const insets = useSafeAreaInsets();
  return (
    <Screen topInset={false}>
      <View style={[styles.header, { paddingTop: insets.top + spacing.xs }]}>
        <IconButton
          icon="chevron-back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace(backTo))}
          accessibilityLabel="Go back"
        />
        <AppText variant="title" style={styles.pageTitle} numberOfLines={1} accessibilityRole="header">
          {title}
        </AppText>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxxl }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {overlay}
    </Screen>
  );
}

export function SettingsSection({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <AppText variant="body" tone="muted" style={styles.sectionTitle} accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
      {children}
      {footer ? (
        <AppText variant="caption" tone="muted" style={styles.footer}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

export function SettingsDivider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.separator }]} />;
}

interface RowProps {
  icon: IconName;
  label: string;
  hint?: string;
  /** Overrides the muted hint color, e.g. to flag something overdue. */
  hintColor?: string;
  value?: string;
  onPress?: () => void;
  destructive?: boolean;
  switchValue?: boolean;
  onSwitchChange?: (v: boolean) => void;
  /** Control on the right, e.g. a compact segmented control. */
  right?: ReactNode;
  /** Control under the label, aligned with it, e.g. a full-width segmented control. */
  below?: ReactNode;
  disabled?: boolean;
}

/** Flat settings row: plain outline icon, label with an optional hint, chevron or switch. */
export function SettingsRow({ icon, label, hint, hintColor, value, onPress, destructive, switchValue, onSwitchChange, right, below, disabled }: RowProps) {
  const { colors } = useTheme();
  const tint = destructive ? colors.danger : colors.text;
  const isSwitch = switchValue !== undefined && onSwitchChange !== undefined;

  const content = (
    <View style={[styles.row, disabled && styles.disabled]}>
      <Icon name={icon} size={24} color={tint} style={styles.icon} />
      <View style={styles.labelCol}>
        <AppText variant="subheading" color={tint} style={styles.label} numberOfLines={1}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant="body" tone="muted" color={hintColor} numberOfLines={3}>
            {hint}
          </AppText>
        ) : null}
        {below ? <View style={styles.below}>{below}</View> : null}
      </View>
      {value !== undefined ? (
        <AppText variant="body" tone="muted" numberOfLines={1} style={styles.value}>
          {value}
        </AppText>
      ) : null}
      {right}
      {isSwitch ? (
        <Switch
          value={switchValue}
          disabled={disabled}
          onValueChange={(v) => {
            haptic.selection();
            onSwitchChange(v);
          }}
          trackColor={{ true: colors.accent, false: colors.surfaceAlt }}
          thumbColor={colors.white}
          ios_backgroundColor={colors.surfaceAlt}
          accessibilityLabel={label}
        />
      ) : onPress ? (
        <Icon name="chevron-forward" size={20} color={colors.textMuted} />
      ) : null}
    </View>
  );

  if (onPress && !isSwitch) {
    return (
      <Pressable
        onPress={() => {
          haptic.selection();
          onPress();
        }}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={[label, value, hint].filter(Boolean).join(', ')}
        style={({ pressed }) => (pressed ? { backgroundColor: colors.surfacePressed } : null)}
      >
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md, paddingBottom: spacing.sm, minHeight: 56 },
  pageTitle: { flex: 1, fontSize: 24, letterSpacing: -0.4 },
  section: { marginTop: spacing.lg },
  sectionTitle: { paddingHorizontal: spacing.xl, marginBottom: spacing.xs },
  footer: { paddingHorizontal: spacing.xl, marginTop: spacing.xs, lineHeight: 19 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: spacing.xl, marginVertical: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingHorizontal: spacing.xl, paddingVertical: spacing.md, minHeight: 64 },
  disabled: { opacity: 0.45 },
  icon: { width: 26 },
  labelCol: { flex: 1, gap: 2 },
  label: { fontWeight: '500' },
  below: { marginTop: spacing.sm },
  value: { maxWidth: '40%' },
});
