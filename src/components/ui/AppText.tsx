import { Text, type TextProps, type TextStyle } from 'react-native';
import { typography } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';

export type TextVariant = keyof typeof typography;
export type TextTone = 'default' | 'muted' | 'subtle' | 'accent' | 'income' | 'expense' | 'transfer' | 'danger' | 'warning' | 'inverse';

interface Props extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  color?: string;
  /** Use tabular (fixed-width) figures — for money. */
  tabular?: boolean;
  align?: TextStyle['textAlign'];
  weight?: TextStyle['fontWeight'];
}

export function AppText({
  variant = 'body',
  tone = 'default',
  color,
  tabular,
  align,
  weight,
  style,
  maxFontSizeMultiplier = 1.6,
  ...rest
}: Props) {
  const { colors } = useTheme();
  const toneColor: Record<TextTone, string> = {
    default: colors.text,
    muted: colors.textMuted,
    subtle: colors.textSubtle,
    accent: colors.accent,
    income: colors.income,
    expense: colors.expense,
    transfer: colors.transfer,
    danger: colors.danger,
    warning: colors.warning,
    inverse: colors.accentContrast,
  };
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier}
      style={[
        typography[variant],
        { color: color ?? toneColor[tone] },
        tabular ? { fontVariant: ['tabular-nums'] } : null,
        align ? { textAlign: align } : null,
        weight ? { fontWeight: weight } : null,
        style,
      ]}
      {...rest}
    />
  );
}
