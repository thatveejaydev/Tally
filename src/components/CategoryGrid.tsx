import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import type { Category } from '../types/models';
import { CategoryIcon } from './CategoryIcon';
import { AppText } from './ui/AppText';
import { PressableScale } from './ui/PressableScale';
import { Icon } from './ui/Icon';

interface Props {
  categories: Category[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onManage?: () => void;
  /** Adds a "More" tile (e.g. opens the full grid when only the top categories are shown). */
  onMore?: () => void;
}

/** Grid of category chips (icon + label). */
export function CategoryGrid({ categories, selectedId, onSelect, onManage, onMore }: Props) {
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const cols = width >= 600 ? 6 : 4;
  const gap = spacing.sm;
  const itemWidth = Math.floor((Math.min(width, 720) - spacing.xl * 2 - gap * (cols - 1)) / cols);

  return (
    <View style={[styles.grid, { gap }]} accessibilityRole="radiogroup">
      {categories.map((c) => {
        const selected = c.id === selectedId;
        return (
          <PressableScale
            key={c.id}
            onPress={() => onSelect(c.id)}
            hapticFeedback="selection"
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={c.name}
            style={[
              styles.item,
              {
                width: itemWidth,
                backgroundColor: selected ? colors.surface : colors.transparent,
                borderColor: selected ? c.color : colors.transparent,
              },
            ]}
          >
            <CategoryIcon icon={c.icon} color={c.color} size={44} solid={selected} />
            <AppText
              variant="micro"
              align="center"
              numberOfLines={2}
              color={selected ? colors.text : colors.textMuted}
              weight={selected ? '700' : '500'}
              maxFontSizeMultiplier={1.2}
            >
              {c.name}
            </AppText>
          </PressableScale>
        );
      })}
      {onMore ? (
        <PressableScale
          onPress={onMore}
          hapticFeedback="selection"
          accessibilityRole="button"
          accessibilityLabel="More categories"
          style={[styles.item, { width: itemWidth, borderColor: colors.transparent }]}
        >
          <View style={[styles.more, { backgroundColor: colors.surfaceAlt }]}>
            <Icon name="ellipsis-horizontal" size={22} color={colors.textMuted} />
          </View>
          <AppText variant="micro" align="center" tone="muted" maxFontSizeMultiplier={1.2}>
            More
          </AppText>
        </PressableScale>
      ) : null}
      {onManage ? (
        <PressableScale
          onPress={onManage}
          hapticFeedback="selection"
          accessibilityRole="button"
          accessibilityLabel="Manage categories"
          style={[styles.item, { width: itemWidth, borderColor: colors.transparent }]}
        >
          <View style={[styles.manage, { borderColor: colors.border }]}>
            <Icon name="add" size={22} color={colors.textMuted} />
          </View>
          <AppText variant="micro" align="center" tone="muted" maxFontSizeMultiplier={1.2}>
            Manage
          </AppText>
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  item: {
    alignItems: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.sm,
    paddingHorizontal: 2,
    borderRadius: radius.md,
    borderWidth: 1.5,
    minHeight: 92,
  },
  more: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  manage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
