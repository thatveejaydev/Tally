import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import type { CalcKey } from '../../lib/calculator';
import { AppText } from '../ui/AppText';
import { PressableScale } from '../ui/PressableScale';

const ROWS: CalcKey[][] = [
  ['7', '8', '9', '÷'],
  ['4', '5', '6', '×'],
  ['1', '2', '3', '-'],
  ['.', '0', '=', '+'],
];

const LABEL: Partial<Record<CalcKey, string>> = { '-': '−' };
const A11Y: Partial<Record<CalcKey, string>> = { '+': 'Plus', '-': 'Minus', '×': 'Times', '÷': 'Divided by', '.': 'Decimal point', '=': 'Equals' };

interface Props {
  onKey: (key: CalcKey) => void;
  /** Transaction type color: operators are tinted with it, "=" is filled with it. */
  color: string;
  soft: string;
  contrast: string;
}

/** Calculator keypad: digits on the left, all four operators down the right, "=" beside 0. */
export function CalcKeypad({ onKey, color, soft, contrast }: Props) {
  const { colors } = useTheme();
  return (
    <View style={styles.grid}>
      {ROWS.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((key) => {
            const isOp = key === '+' || key === '-' || key === '×' || key === '÷';
            const isEquals = key === '=';
            return (
              <PressableScale
                key={key}
                onPress={() => onKey(key)}
                pressOnTouch
                hapticFeedback="selection"
                scaleTo={0.94}
                accessibilityRole="button"
                accessibilityLabel={A11Y[key] ?? key}
                style={[
                  styles.key,
                  {
                    backgroundColor: isEquals ? color : isOp ? soft : colors.inputBackground,
                    borderColor: isEquals ? color : colors.border,
                  },
                ]}
              >
                <AppText
                  variant="heading"
                  weight="700"
                  maxFontSizeMultiplier={1.2}
                  color={isEquals ? contrast : isOp ? color : colors.text}
                  style={styles.label}
                >
                  {LABEL[key] ?? key}
                </AppText>
              </PressableScale>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm },
  key: {
    flex: 1,
    height: 54,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { fontSize: 24 },
});
