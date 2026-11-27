import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

/** iOS-style grouped section. */
export function ListGroup({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const { colors } = useTheme();
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={styles.group}>
      {title ? (
        <AppText variant="micro" tone="subtle" style={styles.groupTitle}>
          {title.toUpperCase()}
        </AppText>
      ) : null}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        {items.map((child, i) => (
          <Fragment key={child.key ?? i}>
            {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
            {child}
          </Fragment>
        ))}
      </View>
      {footer ? (
        <AppText variant="caption" tone="subtle" style={styles.footer}>
          {footer}
        </AppText>
      ) : null}
    </View>
  );
}

interface RowProps {
  icon?: IconName;
  /** Custom leading element; replaces the icon box. */
  left?: ReactNode;
  iconColor?: string;
  label: string;
  value?: string;
  onPress?: () => void;
  destructive?: boolean;
  /** Renders a switch on the right. */
  switchValue?: boolean;
  onSwitchChange?: (v: boolean) => void;
  right?: ReactNode;
  hint?: string;
  disabled?: boolean;
}

export function ListRow({
  icon,
  left,
  iconColor,
  label,
  value,
  onPress,
  destructive,
  switchValue,
  onSwitchChange,
  right,
  hint,
  disabled,
}: RowProps) {
  const { colors } = useTheme();
  const tint = destructive ? colors.danger : (iconColor ?? colors.accent);
  const isSwitch = switchValue !== undefined && onSwitchChange !== undefined;

  const content = (
    <View style={[styles.row, disabled && { opacity: 0.45 }]}>
      {left ?? (icon ? (
        <View style={[styles.iconBox, { backgroundColor: destructive ? colors.dangerSoft : colors.accentSoft }]}>
          <Icon name={icon} size={18} color={tint} />
        </View>
      ) : null)}
      <View style={styles.labelCol}>
        <AppText variant="body" color={destructive ? colors.danger : colors.text} numberOfLines={1}>
          {label}
        </AppText>
        {hint ? (
          <AppText variant="caption" tone="subtle" numberOfLines={2}>
            {hint}
          </AppText>
        ) : null}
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
        <Icon name="chevron-forward" size={18} color={colors.textSubtle} />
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
        accessibilityLabel={value ? `${label}, ${value}` : label}
        style={({ pressed }) => (pressed ? { backgroundColor: colors.surfacePressed } : null)}
      >
        {content}
      </Pressable>
    );
  }
  return content;
}

const styles = StyleSheet.create({
  group: { marginBottom: spacing.xxl, paddingHorizontal: spacing.lg },
  groupTitle: { marginLeft: spacing.md, marginBottom: spacing.sm },
  card: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  footer: { marginHorizontal: spacing.md, marginTop: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: HIT_TARGET + 12,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.md,
  },
  iconBox: { width: 30, height: 30, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  labelCol: { flex: 1, gap: 2 },
  value: { maxWidth: '45%' },
});
