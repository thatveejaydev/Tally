import { StyleSheet, View } from 'react-native';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import type { Category } from '../../types/models';
import { CategoryIcon } from '../CategoryIcon';
import { AppText } from '../ui/AppText';
import { Icon } from '../ui/Icon';
import { PressableScale } from '../ui/PressableScale';

export interface BreakdownRow {
  category: Category | undefined;
  categoryId: string;
  total: number;
  count: number;
  /** Overrides the category name (e.g. "Food (general)"). */
  label?: string;
  /** Number of sub-categories folded into this row; shown as a tag, and the row drills in. */
  subCount?: number;
  /** Bar and icon-ring color for this row (drill-down shades); defaults to the list color. */
  shade?: string;
}

interface Props {
  rows: BreakdownRow[];
  /** Sum of all rows, for percentages. */
  total: number;
  /** Single magnitude hue for the bars; the category's own color stays on its icon. */
  color: string;
  formatValue: (value: number) => string;
  /** Makes each row tappable (e.g. to open its transactions). */
  onPressRow?: (row: BreakdownRow) => void;
}

/**
 * Ranked category list: icon + name carry identity, a thin bar shows share of the total,
 * and amount + percentage are printed, so it doubles as the chart's table view.
 */
export function CategoryBreakdown({ rows, total, color, formatValue, onPressRow }: Props) {
  const { colors } = useTheme();
  const top = Math.max(1, rows[0]?.total ?? 1);

  return (
    <View style={styles.list}>
      {rows.map((r) => {
        const pct = total > 0 ? Math.round((r.total / total) * 100) : 0;
        const name = r.label ?? r.category?.name ?? 'Deleted category';
        const sub = r.subCount ?? 0;
        return (
          <PressableScale
            key={r.categoryId}
            onPress={onPressRow ? () => onPressRow(r) : undefined}
            disabled={!onPressRow}
            hapticFeedback="selection"
            scaleTo={0.98}
            style={styles.row}
            accessibilityRole={onPressRow ? 'button' : undefined}
            accessibilityHint={onPressRow ? (sub > 0 ? 'Shows its sub-categories' : 'Shows these transactions') : undefined}
            accessibilityLabel={`${name}, ${formatValue(r.total)}, ${pct} percent, ${r.count} ${r.count === 1 ? 'transaction' : 'transactions'}`}
          >
            {r.shade ? (
              <View style={[styles.ring, { borderColor: r.shade, backgroundColor: colors.surfaceAlt }]}>
                <Icon name={r.category?.icon ?? 'help'} size={17} color={r.shade} />
              </View>
            ) : (
              <CategoryIcon icon={r.category?.icon ?? 'help'} color={r.category?.color ?? colors.textSubtle} size={38} />
            )}
            <View style={styles.body}>
              <View style={styles.line}>
                <View style={[styles.flex, styles.nameWrap]}>
                  <AppText variant="bodyStrong" tone={r.label ? 'muted' : 'default'} numberOfLines={1} style={styles.shrink}>
                    {name}
                  </AppText>
                  {sub > 0 ? (
                    <View style={[styles.tag, { backgroundColor: colors.surfaceAlt }]}>
                      <AppText variant="micro" tone="muted" weight="600">
                        {sub} sub
                      </AppText>
                    </View>
                  ) : null}
                </View>
                <AppText variant="bodyStrong" tabular>
                  {formatValue(r.total)}
                </AppText>
              </View>
              <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                <View style={[styles.fill, { width: `${(r.total / top) * 100}%`, backgroundColor: r.shade ?? color }]} />
              </View>
              <AppText variant="caption" tone="subtle" tabular>
                {pct}% · {r.count} {r.count === 1 ? 'transaction' : 'transactions'}
              </AppText>
            </View>
            {onPressRow ? <Icon name="chevron-forward" size={16} color={colors.textSubtle} /> : null}
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  body: { flex: 1, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  nameWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill },
  ring: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});

/** `count` distinct shades of a category color for its sub-categories (darkest first in light mode). */
export function shadesOf(hex: string, count: number, isDark: boolean): string[] {
  const n = parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  const L = l * 100;
  const S = s * 100;
  const lights = isDark ? [L + 4, L + 13, L - 8, L + 22, L - 16] : [L - 13, L, L + 11, L + 21, L + 28];
  const sats = isDark ? [S + 4, S - 6, S - 12, S - 20, S - 28] : [S + 4, S, S - 10, S - 18, S - 28];
  const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)));
  return Array.from({ length: count }, (_, i) => {
    const k = Math.min(i, lights.length - 1);
    return `hsl(${Math.round(h)}, ${clamp(sats[k]!, 35, 95)}%, ${clamp(lights[k]!, 30, 84)}%)`;
  });
}
