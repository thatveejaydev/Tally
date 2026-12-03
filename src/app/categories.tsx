import { useMemo, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { CategoryIcon } from '../components/CategoryIcon';
import { StickyFooter } from '../components/StickyFooter';
import { AppText } from '../components/ui/AppText';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Icon } from '../components/ui/Icon';
import { IconButton } from '../components/ui/IconButton';
import { ModalHeader } from '../components/ui/ModalHeader';
import { OptionSheet } from '../components/ui/OptionSheet';
import { PressableScale } from '../components/ui/PressableScale';
import { SegmentedControl } from '../components/ui/SegmentedControl';
import { SortableList } from '../components/ui/SortableList';
import { TextField } from '../components/ui/TextField';
import { CATEGORY_COLORS, CATEGORY_ICONS, FEE_CATEGORY_ID, isSystemCategory } from '../constants/categories';
import { HIT_TARGET, radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { categoryColorName } from '../lib/colorNames';
import { haptic } from '../lib/haptics';
import { canNest, categoryPathName, parentError, treeOrder } from '../lib/categoryTree';
import { canDeleteCategory, useCategoriesStore } from '../store/categoriesStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Category, CategoryType } from '../types/models';

type Editing = { mode: 'new'; type: CategoryType; parentId?: string } | { mode: 'edit'; category: Category } | null;

const CHILD_INDENT = 56;

export default function CategoriesScreen() {
  const { colors } = useTheme();
  // `?add=expense|income` opens straight into a new category (e.g. "Add new" in the transaction form).
  const { add } = useLocalSearchParams<{ add?: string }>();
  const addType: CategoryType | undefined = add === 'expense' || add === 'income' ? add : undefined;
  const [type, setType] = useState<CategoryType>(addType ?? 'expense');
  const [editing, setEditing] = useState<Editing>(addType ? { mode: 'new', type: addType } : null);
  const [moving, setMoving] = useState<Category | null>(null);
  /** Drag handles only show in reorder mode (rows in the tree have different heights). */
  const [reordering, setReordering] = useState(false);
  /** Scrolling is paused while a row is dragged so the two gestures don't fight. */
  const [dragging, setDragging] = useState(false);
  const categories = useCategoriesStore((s) => s.categories);
  const deleteCategory = useCategoriesStore((s) => s.deleteCategory);
  const reorderCategories = useCategoriesStore((s) => s.reorderCategories);
  const transactions = useTransactionsStore((s) => s.transactions);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of transactions) if (t.categoryId) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
    return m;
  }, [transactions]);
  /** Subscriptions also need a new home before their category can be deleted. */
  const subscriptions = useSubscriptionsStore((s) => s.subscriptions);
  const subUsage = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of subscriptions) m.set(s.categoryId, (m.get(s.categoryId) ?? 0) + 1);
    return m;
  }, [subscriptions]);

  const list = categories.filter((c) => c.type === type && !isSystemCategory(c.id));
  const tops = list.filter((c) => !c.parentId);
  const kidsOf = (id: string) => list.filter((c) => c.parentId === id);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const requestDelete = (c: Category) => {
    const count = (usage.get(c.id) ?? 0) + (subUsage.get(c.id) ?? 0);
    const kids = categories.filter((k) => k.parentId === c.id).length;
    const promoted = kids > 0 ? ` Its ${kids} sub-categor${kids === 1 ? 'y moves' : 'ies move'} to the top level.` : '';
    haptic.warning();
    if (!canDeleteCategory(categories, c)) {
      Alert.alert('Keep at least one', `You need at least one ${c.type} category. Add another one before deleting "${c.name}".`);
      return;
    }
    if (count === 0) {
      Alert.alert('Delete category?', `"${c.name}" will be removed.${promoted}`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteCategory(c.id);
            setEditing(null);
            useUIStore.getState().showToast({ message: `${c.name} deleted` });
          },
        },
      ]);
    } else {
      setEditing(null);
      // Let the editor sheet finish dismissing before presenting the next sheet (iOS).
      setTimeout(() => setMoving(c), 450);
    }
  };

  const moveTargets = moving
    ? treeOrder(categories.filter((c) => c.type === moving.type && c.id !== moving.id && !isSystemCategory(c.id)))
    : [];
  const movingKids = moving ? categories.filter((k) => k.parentId === moving.id).length : 0;

  const usageText = (c: Category, kids: Category[]) => {
    if (kids.length === 0) return `${usage.get(c.id) ?? 0} transactions`;
    const total = [c, ...kids].reduce((sum, k) => sum + (usage.get(k.id) ?? 0), 0);
    return `${kids.length} sub-categor${kids.length === 1 ? 'y' : 'ies'} · ${total} transactions`;
  };

  const tree = (
    <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {tops.map((p, i) => {
        const kids = kidsOf(p.id);
        return (
          <View key={p.id}>
            {i > 0 ? <View style={[styles.separator, { backgroundColor: colors.separator }]} /> : null}
            <Pressable
              onPress={() => setEditing({ mode: 'edit', category: p })}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}, ${usageText(p, kids)}`}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
            >
              <CategoryIcon icon={p.icon} color={p.color} size={38} />
              <View style={styles.flex}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {p.name}
                </AppText>
                <AppText variant="caption" tone="subtle">
                  {usageText(p, kids)}
                </AppText>
              </View>
              {kids.length === 0 && canNest(p.id) ? (
                <PressableScale
                  onPress={() => setEditing({ mode: 'new', type, parentId: p.id })}
                  hapticFeedback="selection"
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Add sub-category under ${p.name}`}
                  style={[styles.subPill, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Icon name="add" size={14} color={colors.textMuted} />
                  <AppText variant="micro" tone="muted" weight="600">
                    Sub
                  </AppText>
                </PressableScale>
              ) : null}
            </Pressable>
            {kids.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => setEditing({ mode: 'edit', category: k })}
                accessibilityRole="button"
                accessibilityLabel={`${k.name}, sub-category of ${p.name}, ${usage.get(k.id) ?? 0} transactions`}
                style={({ pressed }) => [styles.childRow, pressed && { backgroundColor: colors.surfacePressed }]}
              >
                <CategoryIcon icon={k.icon} color={k.color} size={30} />
                <View style={styles.flex}>
                  <AppText variant="bodyStrong" numberOfLines={1}>
                    {k.name}
                  </AppText>
                  <AppText variant="micro" tone="subtle">
                    {usage.get(k.id) ?? 0} transactions
                  </AppText>
                </View>
              </Pressable>
            ))}
            {kids.length > 0 ? (
              <Pressable
                onPress={() => setEditing({ mode: 'new', type, parentId: p.id })}
                accessibilityRole="button"
                accessibilityLabel={`Add sub-category under ${p.name}`}
                style={({ pressed }) => [styles.childRow, styles.addSubRow, pressed && { backgroundColor: colors.surfacePressed }]}
              >
                <View style={[styles.addSubDot, { borderColor: colors.border }]}>
                  <Icon name="add" size={14} color={colors.textMuted} />
                </View>
                <AppText variant="caption" tone="muted" weight="600">
                  Add sub-category
                </AppText>
              </Pressable>
            ) : null}
          </View>
        );
      })}
    </View>
  );

  const sortable = (items: Category[], key: string, size: number) => (
    <View key={key} style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <SortableList
        items={items}
        itemLabel={(c) => c.name}
        separatorInset={size + spacing.lg + spacing.md}
        onDragChange={(d) => setDragging(d)}
        onReorder={(ids) => {
          reorderCategories(ids);
          haptic.success();
        }}
        renderItem={(c) => (
          <View style={styles.row}>
            <CategoryIcon icon={c.icon} color={c.color} size={size} />
            <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
              {c.name}
            </AppText>
          </View>
        )}
      />
    </View>
  );

  const reorderView = (
    <View style={styles.reorder}>
      {sortable(tops, `top-${type}`, 38)}
      {tops
        .filter((p) => kidsOf(p.id).length > 1)
        .map((p) => (
          <View key={p.id} style={styles.reorderGroup}>
            <AppText variant="caption" tone="muted" weight="600" style={styles.groupLabel}>
              {p.name}
            </AppText>
            {sortable(kidsOf(p.id), `kids-${p.id}`, 30)}
          </View>
        ))}
    </View>
  );

  return (
    <View style={styles.flex}>
      <ModalHeader
        title={reordering ? 'Reorder' : 'Categories'}
        leading="back"
        right={
          <View style={styles.headerActions}>
            {list.length > 1 ? (
              <IconButton
                icon={reordering ? 'checkmark' : 'swap-vertical'}
                onPress={() => setReordering((r) => !r)}
                accessibilityLabel={reordering ? 'Done reordering' : 'Reorder categories'}
                background={reordering ? colors.accent : colors.surfaceAlt}
                color={reordering ? colors.accentContrast : colors.text}
              />
            ) : null}
            {reordering ? null : (
              <IconButton icon="add" onPress={() => setEditing({ mode: 'new', type })} accessibilityLabel="Add category" background={colors.accentSoft} color={colors.accent} />
            )}
          </View>
        }
      />
      <View style={styles.padded}>
        <SegmentedControl<CategoryType>
          accessibilityLabel="Category type"
          value={type}
          onChange={setType}
          segments={[
            { value: 'expense', label: 'Expense', color: colors.expense },
            { value: 'income', label: 'Income', color: colors.income },
          ]}
        />
      </View>
      <ScrollView contentContainerStyle={styles.content} scrollEnabled={!dragging}>
        {list.length === 0 ? (
          <EmptyState icon="pricetags-outline" title="No categories" message="Add one to start organizing." actionLabel="Add category" onAction={() => setEditing({ mode: 'new', type })} />
        ) : (
          <>
            {reordering ? reorderView : tree}
            <AppText variant="caption" tone="subtle" style={styles.hint}>
              {reordering
                ? 'Drag the handle to reorder. Sub-categories stay with their parent.'
                : 'Tap a category to edit it or move it under another one. This order is used when picking a category.'}
            </AppText>
          </>
        )}
      </ScrollView>

      {editing ? (
        <CategoryEditor
          editing={editing}
          onClose={() => setEditing(null)}
          onDelete={editing.mode === 'edit' && editing.category.id !== FEE_CATEGORY_ID ? () => requestDelete(editing.category) : undefined}
        />
      ) : null}

      <OptionSheet
        visible={moving !== null}
        title={
          (subUsage.get(moving?.id ?? '') ?? 0) > 0
            ? `Move ${usage.get(moving?.id ?? '') ?? 0} transactions and ${subUsage.get(moving?.id ?? '') ?? 0} subscriptions`
            : `Move ${usage.get(moving?.id ?? '') ?? 0} transactions`
        }
        message={
          moving
            ? `"${moving.name}" is in use. Choose where its transactions and subscriptions should go, then it will be deleted.${
                movingKids > 0 ? ` Its ${movingKids} sub-categor${movingKids === 1 ? 'y moves' : 'ies move'} to the top level.` : ''
              }`
            : undefined
        }
        options={moveTargets.map((c) => ({
          value: c.id,
          label: categoryPathName(byId, c.id),
          left: <CategoryIcon icon={c.icon} color={c.color} size={34} />,
        }))}
        onSelect={(targetId) => {
          if (!moving) return;
          const target = categories.find((c) => c.id === targetId);
          deleteCategory(moving.id, targetId);
          haptic.success();
          useUIStore.getState().showToast({ message: `Moved to ${target?.name ?? 'category'} and deleted ${moving.name}` });
          setMoving(null);
        }}
        onClose={() => setMoving(null)}
      />
    </View>
  );
}

function CategoryEditor({ editing, onClose, onDelete }: { editing: NonNullable<Editing>; onClose: () => void; onDelete?: () => void }) {
  const { colors } = useTheme();
  const add = useCategoriesStore((s) => s.addCategory);
  const update = useCategoriesStore((s) => s.updateCategory);
  const categories = useCategoriesStore((s) => s.categories);
  const initial = editing.mode === 'edit' ? editing.category : null;
  const type = editing.mode === 'edit' ? editing.category.type : editing.type;
  const [parentId, setParentId] = useState<string | null>((initial ? initial.parentId : editing.mode === 'new' ? editing.parentId : undefined) ?? null);
  const parent = parentId ? categories.find((c) => c.id === parentId) : undefined;
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState<string>(initial?.icon ?? CATEGORY_ICONS[0]);
  // A new sub-category starts in its parent's color.
  const [color, setColor] = useState<string>(initial?.color ?? parent?.color ?? CATEGORY_COLORS[0]);
  const [showError, setShowError] = useState(false);
  const [parentMenu, setParentMenu] = useState(false);
  /** Why this category can't be nested at all (built in, or already has sub-categories). */
  const nestBlock = initial
    ? !canNest(initial.id)
      ? null
      : categories.some((c) => c.parentId === initial.id)
        ? `Only one level of nesting is supported. Move its sub-categories out first to put "${initial.name}" under another category.`
        : null
    : null;
  const nestable = !initial || canNest(initial.id);
  const parentChoices = categories.filter(
    (c) => c.type === type && c.id !== initial?.id && parentError(categories, { id: initial?.id, type }, c.id) === null,
  );
  const inherited = parent !== undefined && parent.color.toLowerCase() === color.toLowerCase();

  const chooseParent = (id: string | null) => {
    haptic.selection();
    const next = id ? categories.find((c) => c.id === id) : undefined;
    // Sub-categories take their parent's color unless the user picked a different one.
    if (next && (!parent || inherited)) setColor(next.color);
    setParentId(id);
    setParentMenu(false);
  };
  /** Picker width → how many swatches/icons fit per row (each cell then gets an equal share). */
  const [gridWidth, setGridWidth] = useState(0);
  const colorCols = columnsFor(gridWidth, HIT_TARGET, spacing.sm);
  const iconCols = columnsFor(gridWidth, ICON_CELL_MIN, spacing.sm);

  const save = () => {
    if (name.trim() === '') {
      setShowError(true);
      haptic.error();
      return;
    }
    if (initial) update(initial.id, { name, icon, color, ...(nestable && !nestBlock ? { parentId } : null) });
    else add({ name, icon, color, type, parentId: parentId ?? undefined });
    haptic.success();
    onClose();
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.flex, { backgroundColor: colors.background }]} behavior="padding">
        <ModalHeader
          title={initial ? 'Edit category' : parentId ? 'New sub-category' : `New ${type} category`}
          onClose={onClose}
          right={onDelete ? <IconButton icon="trash-outline" onPress={onDelete} accessibilityLabel="Delete category" color={colors.danger} background={colors.dangerSoft} /> : undefined}
        />
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <View style={styles.previewRow}>
            <CategoryIcon icon={icon} color={color} size={64} solid />
            <View style={styles.flex}>
              <AppText variant="heading" numberOfLines={1}>
                {name.trim() || 'Category name'}
              </AppText>
              {nestable ? (
                <AppText variant="caption" tone="muted">
                  {parent ? `Under ${parent.name}` : 'Top-level category'}
                </AppText>
              ) : null}
            </View>
          </View>
          <TextField label="Name" value={name} onChangeText={setName} maxLength={24} placeholder="e.g. Coffee" error={showError ? 'Name is required' : null} autoCapitalize="words" />
          {initial?.id === FEE_CATEGORY_ID ? (
            <AppText variant="caption" tone="muted">
              Built in: fees on expenses and transfers are counted here. You can rename it, but not delete it.
            </AppText>
          ) : null}
          {nestable ? (
            <View>
              <AppText variant="caption" tone="muted" style={styles.fieldLabel}>
                Parent
              </AppText>
              <PressableScale
                onPress={() => setParentMenu((m) => !m)}
                disabled={!!nestBlock}
                hapticFeedback="selection"
                scaleTo={0.98}
                accessibilityRole="button"
                accessibilityState={{ expanded: parentMenu, disabled: !!nestBlock }}
                accessibilityLabel={`Parent, ${parent ? parent.name : 'none, top-level'}`}
                style={[styles.parentField, { backgroundColor: colors.inputBackground, borderColor: colors.border }, nestBlock ? styles.disabled : null]}
              >
                {parent ? (
                  <CategoryIcon icon={parent.icon} color={parent.color} size={28} />
                ) : (
                  <View style={[styles.noneIcon, { backgroundColor: colors.surfaceAlt }]}>
                    <Icon name="layers-outline" size={14} color={colors.textMuted} />
                  </View>
                )}
                <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                  {parent ? parent.name : 'None (top-level)'}
                </AppText>
                <Icon name={parentMenu ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
              </PressableScale>
              {nestBlock ? (
                <AppText variant="caption" tone="subtle" style={styles.fieldNote}>
                  {nestBlock}
                </AppText>
              ) : null}
              {parentMenu && !nestBlock ? (
                <View style={[styles.parentMenu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {[null, ...parentChoices].map((c, i) => {
                    const sel = (c?.id ?? null) === parentId;
                    return (
                      <Pressable
                        key={c?.id ?? 'none'}
                        onPress={() => chooseParent(c?.id ?? null)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected: sel }}
                        style={({ pressed }) => [
                          styles.parentItem,
                          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
                          pressed && { backgroundColor: colors.surfacePressed },
                        ]}
                      >
                        {c ? (
                          <CategoryIcon icon={c.icon} color={c.color} size={26} />
                        ) : (
                          <View style={[styles.noneIcon, styles.noneSmall, { backgroundColor: colors.surfaceAlt }]}>
                            <Icon name="layers-outline" size={13} color={colors.textMuted} />
                          </View>
                        )}
                        <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                          {c ? c.name : 'None (top-level)'}
                        </AppText>
                        {sel ? <Icon name="checkmark" size={18} color={colors.accent} /> : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}
          <View style={styles.colorLabelRow}>
            <AppText variant="caption" tone="muted">
              Color
            </AppText>
            {parent ? (
              inherited ? (
                <AppText variant="micro" tone="subtle">
                  Inherited from {parent.name}
                </AppText>
              ) : (
                <Pressable onPress={() => setColor(parent.color)} hitSlop={8} accessibilityRole="button">
                  <AppText variant="micro" weight="700" color={parent.color}>
                    Reset to {parent.name}
                  </AppText>
                </Pressable>
              )
            ) : null}
          </View>
          <EvenGrid
            items={CATEGORY_COLORS}
            columns={colorCols}
            onWidth={setGridWidth}
            renderItem={(c) => (
              <PressableScale
                key={c}
                onPress={() => {
                  haptic.selection();
                  setColor(c);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: c === color }}
                accessibilityLabel={categoryColorName(c)}
                style={[styles.colorRing, { borderColor: c === color ? c : colors.transparent }]}
              >
                <View style={[styles.colorDot, { backgroundColor: c }]} />
              </PressableScale>
            )}
          />
          <AppText variant="caption" tone="muted" style={styles.label}>
            Icon
          </AppText>
          <EvenGrid
            items={CATEGORY_ICONS}
            columns={iconCols}
            renderItem={(ic) => {
              const sel = ic === icon;
              return (
                <PressableScale
                  key={ic}
                  onPress={() => {
                    haptic.selection();
                    setIcon(ic);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: sel }}
                  accessibilityLabel={`Icon ${ic}`}
                  style={[styles.iconCell, { backgroundColor: sel ? color : colors.surfaceAlt }]}
                >
                  <Icon name={ic} size={22} color={sel ? colors.white : colors.textMuted} />
                </PressableScale>
              );
            }}
          />
        </ScrollView>
        <StickyFooter>
          <Button label={initial ? 'Save changes' : 'Add category'} icon="checkmark" size="lg" onPress={save} />
        </StickyFooter>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const ICON_CELL_MIN = 48;

/** How many cells of at least `min` width fit in `width` with `gap` between them. */
function columnsFor(width: number, min: number, gap: number): number {
  if (width <= 0) return 1;
  return Math.max(1, Math.floor((width + gap) / (min + gap)));
}

/**
 * Grid whose rows always span the full width: every cell is an equal flex share of
 * its row, and the last row is padded with empty cells so it lines up with the rest.
 */
function EvenGrid<T extends string>({
  items,
  columns,
  renderItem,
  onWidth,
}: {
  items: readonly T[];
  columns: number;
  renderItem: (item: T) => ReactNode;
  onWidth?: (width: number) => void;
}) {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    const row: (T | null)[] = items.slice(i, i + columns);
    while (row.length < columns) row.push(null);
    rows.push(row);
  }
  return (
    <View style={styles.grid} onLayout={onWidth ? (e: LayoutChangeEvent) => onWidth(e.nativeEvent.layout.width) : undefined}>
      {rows.map((row, r) => (
        <View key={r} style={styles.gridRow}>
          {row.map((item, c) => (
            <View key={item ?? `empty-${c}`} style={styles.gridCell}>
              {item !== null ? renderItem(item) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingLeft: spacing.lg, paddingVertical: spacing.md, minHeight: HIT_TARGET + 12 },
  hint: { marginTop: spacing.sm, marginHorizontal: spacing.xs },
  editor: { padding: spacing.xl, gap: spacing.md, paddingBottom: 40 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.sm },
  label: { marginLeft: spacing.xs, marginTop: spacing.sm },
  fieldLabel: { marginLeft: spacing.xs, marginBottom: spacing.xs + 2 },
  fieldNote: { marginTop: spacing.xs + 2, marginHorizontal: spacing.xs },
  colorLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: spacing.xs, marginTop: spacing.sm },
  parentField: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: HIT_TARGET + 4,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  disabled: { opacity: 0.55 },
  noneIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  noneSmall: { width: 26, height: 26, borderRadius: 13 },
  parentMenu: { marginTop: spacing.xs + 2, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  parentItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: HIT_TARGET, paddingHorizontal: spacing.md },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: CHILD_INDENT,
    paddingRight: spacing.lg,
    paddingVertical: spacing.sm,
    minHeight: HIT_TARGET + 4,
  },
  addSubRow: { minHeight: HIT_TARGET },
  addSubDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  subPill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: spacing.sm + 1, paddingVertical: 5, borderRadius: radius.pill, marginRight: spacing.md },
  reorder: { gap: spacing.lg },
  reorderGroup: { gap: spacing.xs + 2 },
  groupLabel: { marginLeft: spacing.xs },
  grid: { gap: spacing.sm },
  gridRow: { flexDirection: 'row', gap: spacing.sm },
  gridCell: { flex: 1, alignItems: 'center' },
  colorRing: { width: HIT_TARGET, height: HIT_TARGET, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  colorDot: { flex: 1, borderRadius: radius.pill },
  iconCell: { alignSelf: 'stretch', aspectRatio: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
