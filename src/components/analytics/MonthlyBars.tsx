import { Pressable, StyleSheet, View } from 'react-native';
import { spacing, withAlpha } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { AppText } from '../ui/AppText';

export interface BarDatum {
  key: string;
  /** Axis label, e.g. "Nov". */
  label: string;
  /** Full label for screen readers, e.g. "November 2026". */
  a11yLabel: string;
  value: number;
}

interface Props {
  data: BarDatum[];
  selectedIndex: number;
  /** Single series color (magnitude): selected bar solid, the rest a lighter step of it. */
  color: string;
  formatValue: (value: number) => string;
  onSelect: (index: number) => void;
  height?: number;
}

const LABEL_SPACE = 22;
const MIN_BAR = 3;

/**
 * Single-series month bars. Tap a column to select that month; only the selected
 * bar carries a value label (selective direct labeling). Each column is its whole
 * height as a hit target, larger than the bar itself.
 */
export function MonthlyBars({ data, selectedIndex, color, formatValue, onSelect, height = 150 }: Props) {
  const { colors } = useTheme();
  const max = Math.max(1, ...data.map((d) => d.value));
  const plot = height - LABEL_SPACE;

  return (
    <View style={[styles.wrap, { height: height + LABEL_SPACE }]} accessibilityRole="adjustable" accessibilityLabel="Monthly totals">
      {data.map((d, i) => {
        const selected = i === selectedIndex;
        const barH = d.value > 0 ? Math.max(MIN_BAR, (d.value / max) * (plot - LABEL_SPACE)) : 0;
        return (
          <Pressable
            key={d.key}
            style={styles.col}
            onPress={() => {
              if (!selected) haptic.selection();
              onSelect(i);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${d.a11yLabel}, ${formatValue(d.value)}`}
          >
            <View style={[styles.plot, { height: plot }]}>
              {selected ? (
                <AppText variant="micro" tabular numberOfLines={1} style={styles.value}>
                  {formatValue(d.value)}
                </AppText>
              ) : null}
              <View
                style={[
                  styles.bar,
                  { height: barH, backgroundColor: selected ? color : withAlpha(color, 0.32) },
                ]}
              />
            </View>
            <View style={[styles.baseline, { backgroundColor: colors.border }]} />
            <AppText variant="micro" tone={selected ? 'default' : 'subtle'} style={styles.label}>
              {d.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end' },
  col: { flex: 1, alignItems: 'center', paddingHorizontal: 1 },
  plot: { width: '100%', alignItems: 'center', justifyContent: 'flex-end' },
  value: { marginBottom: spacing.xs, minWidth: 64, textAlign: 'center' },
  // Thin bar, 4px rounded data-end, anchored square to the baseline.
  bar: { width: '56%', maxWidth: 28, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  baseline: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth },
  label: { marginTop: spacing.xs },
});
