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
        const name = r.category?.name ?? 'Deleted category';
        return (
          <PressableScale
            key={r.categoryId}
            onPress={onPressRow ? () => onPressRow(r) : undefined}
            disabled={!onPressRow}
            hapticFeedback="selection"
            scaleTo={0.98}
            style={styles.row}
            accessibilityRole={onPressRow ? 'button' : undefined}
            accessibilityHint={onPressRow ? 'Shows these transactions' : undefined}
            accessibilityLabel={`${name}, ${formatValue(r.total)}, ${pct} percent, ${r.count} ${r.count === 1 ? 'transaction' : 'transactions'}`}
          >
            <CategoryIcon icon={r.category?.icon ?? 'help'} color={r.category?.color ?? colors.textSubtle} size={38} />
            <View style={styles.body}>
              <View style={styles.line}>
                <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                  {name}
                </AppText>
                <AppText variant="bodyStrong" tabular>
                  {formatValue(r.total)}
                </AppText>
              </View>
              <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
                <View style={[styles.fill, { width: `${(r.total / top) * 100}%`, backgroundColor: color }]} />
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
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
});
