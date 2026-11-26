import type { ComponentRef, ReactNode, Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { HIT_TARGET, radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';

interface Props extends TextInputProps {
  label?: string;
  error?: string | null;
  helper?: string;
  left?: ReactNode;
  right?: ReactNode;
  counter?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

export function TextField({ label, error, helper, left, right, counter, style, multiline, maxLength, value, ref, ...rest }: Props) {
  const { colors, isDark } = useTheme();
  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="caption" tone="muted" style={styles.label}>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.box,
          {
            backgroundColor: colors.inputBackground,
            borderColor: error ? colors.danger : colors.transparent,
            minHeight: multiline ? 88 : HIT_TARGET + 8,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        {left}
        <TextInput
          ref={ref}
          value={value}
          multiline={multiline}
          maxLength={maxLength}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.accent}
          keyboardAppearance={isDark ? 'dark' : 'light'}
          accessibilityLabel={label}
          style={[
            styles.input,
            { color: colors.text, textAlignVertical: multiline ? 'top' : 'center' },
            multiline && styles.multiline,
            style,
          ]}
          {...rest}
        />
        {right}
      </View>
      <View style={styles.metaRow}>
        {error ? (
          <AppText variant="caption" tone="danger" style={styles.flex}>
            {error}
          </AppText>
        ) : helper ? (
          <AppText variant="caption" tone="subtle" style={styles.flex}>
            {helper}
          </AppText>
        ) : (
          <View style={styles.flex} />
        )}
        {counter && maxLength ? (
          <AppText variant="caption" tone="subtle">
            {(value ?? '').length}/{maxLength}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  label: { marginLeft: spacing.xs },
  box: {
    flexDirection: 'row',
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: spacing.md },
  multiline: { minHeight: 80 },
  metaRow: { flexDirection: 'row', minHeight: 4, paddingHorizontal: spacing.xs, gap: spacing.sm },
  flex: { flex: 1 },
});
