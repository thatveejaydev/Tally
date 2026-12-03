import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HIT_TARGET, radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { haptic } from '../lib/haptics';
import { treeOrder } from '../lib/categoryTree';
import type { Category } from '../types/models';
import { CategoryIcon } from './CategoryIcon';
import { AppText } from './ui/AppText';
import { Chip } from './ui/Chip';
import { Icon, type IconName } from './ui/Icon';
import { SheetModal } from './ui/SheetModal';

interface Props {
  visible: boolean;
  title: string;
  /** Categories offered (one type). Sub-categories are grouped under their parent. */
  categories: readonly Category[];
  selected: string | null | undefined;
  onSelect: (id: string | null) => void;
  onClose: () => void;
  /** Button beside the title, e.g. "Add new". */
  action?: { label: string; icon?: IconName; onPress: () => void };
  /**
   * Filter mode: every group is open, tapping a parent picks the whole group, and an
   * "All categories" row (value null) comes first.
   */
  filter?: boolean;
}

const CHILD_INDENT = 54;

/**
 * Category picker. Parents with sub-categories expand in place to show them plus
 * "Just <Parent>", so tagging the parent itself stays one tap away.
 */
export function CategorySheet({ visible, title, categories, selected, onSelect, onClose, action, filter }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const ordered = treeOrder(categories);
  const ids = new Set(categories.map((c) => c.id));
  const parents = ordered.filter((c) => !c.parentId || !ids.has(c.parentId));
  const kidsOf = (id: string) => ordered.filter((c) => c.parentId === id);
  const selectedCat = categories.find((c) => c.id === selected);
  const openFor = selectedCat?.parentId ?? (selectedCat && kidsOf(selectedCat.id).length > 0 ? selectedCat.id : null);
  const [expanded, setExpanded] = useState<string | null>(openFor);
  // Re-open on the current selection each time the sheet is shown (state adjusted during render).
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setExpanded(openFor);
  }

  const pick = (id: string | null) => {
    haptic.selection();
    onSelect(id);
  };

  const check = (on: boolean) => (on ? <Icon name="checkmark-circle" size={22} color={colors.accent} /> : null);

  const childRow = (key: string, sel: boolean, onPress: () => void, left: ReactNode, label: string, muted?: boolean) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: sel }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.child,
        { backgroundColor: pressed ? colors.surfacePressed : sel ? colors.accentSoft : colors.transparent },
      ]}
    >
      {left}
      <AppText variant="bodyStrong" tone={muted && !sel ? 'muted' : 'default'} numberOfLines={1} style={styles.flex}>
        {label}
      </AppText>
      {check(sel)}
    </Pressable>
  );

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
        <ScrollView style={styles.list} contentContainerStyle={{ paddingBottom: spacing.sm }}>
          {filter ? (
            <Pressable
              onPress={() => pick(null)}
              accessibilityRole="button"
              accessibilityState={{ selected: selected == null }}
              style={({ pressed }) => [
                styles.option,
                { backgroundColor: pressed ? colors.surfacePressed : selected == null ? colors.accentSoft : colors.transparent },
              ]}
            >
              <View style={[styles.allIcon, { backgroundColor: colors.surfaceAlt }]}>
                <Icon name="layers-outline" size={20} color={colors.text} />
              </View>
              <AppText variant="bodyStrong" style={styles.flex}>
                All categories
              </AppText>
              {check(selected == null)}
            </Pressable>
          ) : null}
          {parents.map((p) => {
            const kids = kidsOf(p.id);
            const hasKids = kids.length > 0;
            const open = hasKids && (filter || expanded === p.id);
            const direct = selected === p.id;
            const selKid = kids.find((k) => k.id === selected);
            // A group's own row only shows as selected when it can't hide the choice (filter mode or no children).
            const rowSel = direct && (filter || !hasKids);
            return (
              <View key={p.id}>
                <Pressable
                  onPress={() => {
                    if (filter || !hasKids) pick(p.id);
                    else {
                      haptic.selection();
                      setExpanded(open ? null : p.id);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityState={hasKids && !filter ? { expanded: open } : { selected: rowSel }}
                  accessibilityLabel={hasKids ? `${p.name}, ${kids.length} sub-categories` : p.name}
                  style={({ pressed }) => [
                    styles.option,
                    { backgroundColor: pressed ? colors.surfacePressed : rowSel ? colors.accentSoft : colors.transparent },
                  ]}
                >
                  <CategoryIcon icon={p.icon} color={p.color} size={40} solid={!filter && (direct || !!selKid)} />
                  <View style={styles.flex}>
                    <View style={styles.nameLine}>
                      <AppText variant="bodyStrong" numberOfLines={1} style={styles.shrink}>
                        {p.name}
                      </AppText>
                      {hasKids && !filter ? (
                        <View style={[styles.pill, { backgroundColor: colors.surfaceAlt }]}>
                          <AppText variant="micro" tone="muted" weight="700">
                            {kids.length}
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                    {filter && hasKids ? (
                      <AppText variant="caption" tone="subtle">
                        Includes {kids.length} sub-categor{kids.length === 1 ? 'y' : 'ies'}
                      </AppText>
                    ) : !open && selKid ? (
                      <AppText variant="caption" weight="600" color={p.color} numberOfLines={1}>
                        {selKid.name}
                      </AppText>
                    ) : !open && direct && hasKids ? (
                      <AppText variant="caption" tone="muted">
                        Selected directly
                      </AppText>
                    ) : null}
                  </View>
                  {hasKids && !filter ? (
                    <View style={[styles.chevron, open && { backgroundColor: colors.surfaceAlt, transform: [{ rotate: '180deg' }] }]}>
                      <Icon name="chevron-down" size={18} color={open ? colors.text : colors.textMuted} />
                    </View>
                  ) : (
                    check(rowSel)
                  )}
                </Pressable>
                {open ? (
                  <View style={styles.kids}>
                    {kids.map((k) =>
                      childRow(
                        k.id,
                        selected === k.id,
                        () => pick(k.id),
                        <CategoryIcon icon={k.icon} color={k.color} size={30} solid={!filter && selected === k.id} />,
                        k.name,
                      ),
                    )}
                    {filter
                      ? null
                      : childRow(
                          `${p.id}-just`,
                          direct,
                          () => pick(p.id),
                          <View
                            style={[
                              styles.justIcon,
                              direct ? { backgroundColor: p.color, borderColor: p.color, borderStyle: 'solid' } : { borderColor: colors.border },
                            ]}
                          >
                            <Icon name={p.icon} size={15} color={direct ? colors.white : p.color} />
                          </View>,
                          `Just ${p.name}`,
                          true,
                        )}
                  </View>
                ) : null}
              </View>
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
  shrink: { flexShrink: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.md },
  title: { marginBottom: spacing.xs, paddingHorizontal: spacing.xs },
  list: { marginTop: spacing.sm, flexShrink: 1 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: HIT_TARGET + 8,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
  },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill },
  chevron: { width: 28, height: 28, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  kids: { marginTop: 2, marginBottom: 6 },
  child: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: HIT_TARGET,
    paddingLeft: CHILD_INDENT,
    paddingRight: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  justIcon: { width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  allIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
