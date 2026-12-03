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
import { canDeleteCategory, useCategoriesStore } from '../store/categoriesStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Category, CategoryType } from '../types/models';

type Editing = { mode: 'new'; type: CategoryType } | { mode: 'edit'; category: Category } | null;

export default function CategoriesScreen() {
  const { colors } = useTheme();
  // `?add=expense|income` opens straight into a new category (e.g. "Add new" in the transaction form).
  const { add } = useLocalSearchParams<{ add?: string }>();
  const addType: CategoryType | undefined = add === 'expense' || add === 'income' ? add : undefined;
  const [type, setType] = useState<CategoryType>(addType ?? 'expense');
  const [editing, setEditing] = useState<Editing>(addType ? { mode: 'new', type: addType } : null);
  const [moving, setMoving] = useState<Category | null>(null);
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

  const requestDelete = (c: Category) => {
    const count = (usage.get(c.id) ?? 0) + (subUsage.get(c.id) ?? 0);
    haptic.warning();
    if (!canDeleteCategory(categories, c)) {
      Alert.alert('Keep at least one', `You need at least one ${c.type} category. Add another one before deleting "${c.name}".`);
      return;
    }
    if (count === 0) {
      Alert.alert('Delete category?', `"${c.name}" will be removed.`, [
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

  const moveTargets = moving ? categories.filter((c) => c.type === moving.type && c.id !== moving.id && !isSystemCategory(c.id)) : [];

  return (
    <View style={styles.flex}>
      <ModalHeader
        title="Categories"
        leading="back"
        right={<IconButton icon="add" onPress={() => setEditing({ mode: 'new', type })} accessibilityLabel="Add category" background={colors.accentSoft} color={colors.accent} />}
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
            <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <SortableList
                key={type}
                items={list}
                itemLabel={(c) => c.name}
                separatorInset={66}
                onDragChange={(d) => setDragging(d)}
                onReorder={(ids) => {
                  reorderCategories(ids);
                  haptic.success();
                }}
                renderItem={(c) => (
                  <Pressable
                    onPress={() => setEditing({ mode: 'edit', category: c })}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.name}, used ${usage.get(c.id) ?? 0} times`}
                    style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
                  >
                    <CategoryIcon icon={c.icon} color={c.color} size={38} />
                    <View style={styles.flex}>
                      <AppText variant="bodyStrong" numberOfLines={1}>
                        {c.name}
                      </AppText>
                      <AppText variant="caption" tone="subtle">
                        {usage.get(c.id) ?? 0} transactions
                      </AppText>
                    </View>
                  </Pressable>
                )}
              />
            </View>
            {list.length > 1 ? (
              <AppText variant="caption" tone="subtle" style={styles.hint}>
                Drag the handle to reorder. This order is used when picking a category.
              </AppText>
            ) : null}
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
        message={moving ? `"${moving.name}" is in use. Choose where its transactions and subscriptions should go, then it will be deleted.` : undefined}
        options={moveTargets.map((c) => ({ value: c.id, label: c.name, left: <CategoryIcon icon={c.icon} color={c.color} size={34} /> }))}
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
  const initial = editing.mode === 'edit' ? editing.category : null;
  const [name, setName] = useState(initial?.name ?? '');
  const [icon, setIcon] = useState<string>(initial?.icon ?? CATEGORY_ICONS[0]);
  const [color, setColor] = useState<string>(initial?.color ?? CATEGORY_COLORS[0]);
  const [showError, setShowError] = useState(false);
  const type = editing.mode === 'edit' ? editing.category.type : editing.type;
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
    if (initial) update(initial.id, { name, icon, color });
    else add({ name, icon, color, type });
    haptic.success();
    onClose();
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView style={[styles.flex, { backgroundColor: colors.background }]} behavior="padding">
        <ModalHeader
          title={initial ? 'Edit category' : `New ${type} category`}
          onClose={onClose}
          right={onDelete ? <IconButton icon="trash-outline" onPress={onDelete} accessibilityLabel="Delete category" color={colors.danger} background={colors.dangerSoft} /> : undefined}
        />
        <ScrollView contentContainerStyle={styles.editor} keyboardShouldPersistTaps="handled">
          <View style={styles.previewRow}>
            <CategoryIcon icon={icon} color={color} size={64} solid />
            <AppText variant="heading" numberOfLines={1} style={styles.flex}>
              {name.trim() || 'Category name'}
            </AppText>
          </View>
          <TextField label="Name" value={name} onChangeText={setName} maxLength={24} placeholder="e.g. Coffee" error={showError ? 'Name is required' : null} autoCapitalize="words" />
          {initial?.id === FEE_CATEGORY_ID ? (
            <AppText variant="caption" tone="muted">
              Built in: fees on expenses and transfers are counted here. You can rename it, but not delete it.
            </AppText>
          ) : null}
          <AppText variant="caption" tone="muted" style={styles.label}>
            Color
          </AppText>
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
  grid: { gap: spacing.sm },
  gridRow: { flexDirection: 'row', gap: spacing.sm },
  gridCell: { flex: 1, alignItems: 'center' },
  colorRing: { width: HIT_TARGET, height: HIT_TARGET, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  colorDot: { flex: 1, borderRadius: radius.pill },
  iconCell: { alignSelf: 'stretch', aspectRatio: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
