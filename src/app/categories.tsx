import { useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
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
import { TextField } from '../components/ui/TextField';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../constants/categories';
import { HIT_TARGET, radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { haptic } from '../lib/haptics';
import { useCategoriesStore } from '../store/categoriesStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Category, CategoryType } from '../types/models';
import { FADE_IN, LAYOUT } from '../constants/motion';

type Editing = { mode: 'new'; type: CategoryType } | { mode: 'edit'; category: Category } | null;

export default function CategoriesScreen() {
  const { colors } = useTheme();
  const [type, setType] = useState<CategoryType>('expense');
  const [editing, setEditing] = useState<Editing>(null);
  const [moving, setMoving] = useState<Category | null>(null);
  const categories = useCategoriesStore((s) => s.categories);
  const deleteCategory = useCategoriesStore((s) => s.deleteCategory);
  const transactions = useTransactionsStore((s) => s.transactions);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of transactions) if (t.categoryId) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
    return m;
  }, [transactions]);

  const list = categories.filter((c) => c.type === type);

  const requestDelete = (c: Category) => {
    const count = usage.get(c.id) ?? 0;
    haptic.warning();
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

  const moveTargets = moving ? categories.filter((c) => c.type === moving.type && c.id !== moving.id) : [];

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
      <ScrollView contentContainerStyle={styles.content}>
        {list.length === 0 ? (
          <EmptyState icon="pricetags-outline" title="No categories" message="Add one to start organizing." actionLabel="Add category" onAction={() => setEditing({ mode: 'new', type })} />
        ) : (
          <View style={[styles.group, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            {list.map((c, i) => (
              <Animated.View key={c.id} entering={FADE_IN} layout={LAYOUT}>
                {i > 0 ? <View style={[styles.sep, { backgroundColor: colors.separator }]} /> : null}
                <Pressable
                  onPress={() => setEditing({ mode: 'edit', category: c })}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.name}${c.isDefault ? ', default' : ''}, used ${usage.get(c.id) ?? 0} times`}
                  style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}
                >
                  <CategoryIcon icon={c.icon} color={c.color} size={38} />
                  <View style={styles.flex}>
                    <AppText variant="bodyStrong" numberOfLines={1}>
                      {c.name}
                    </AppText>
                    <AppText variant="caption" tone="subtle">
                      {usage.get(c.id) ?? 0} transactions{c.isDefault ? ' · Default' : ''}
                    </AppText>
                  </View>
                  <Icon name="chevron-forward" size={18} color={colors.textSubtle} />
                </Pressable>
              </Animated.View>
            ))}
          </View>
        )}
        <AppText variant="caption" tone="subtle" style={styles.note}>
          Default categories can be renamed and restyled but not deleted.
        </AppText>
      </ScrollView>

      {editing ? (
        <CategoryEditor
          editing={editing}
          onClose={() => setEditing(null)}
          onDelete={editing.mode === 'edit' && !editing.category.isDefault ? () => requestDelete(editing.category) : undefined}
        />
      ) : null}

      <OptionSheet
        visible={moving !== null}
        title={`Move ${usage.get(moving?.id ?? '') ?? 0} transactions`}
        message={moving ? `"${moving.name}" is in use. Choose where its transactions should go, then it will be deleted.` : undefined}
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
          <AppText variant="caption" tone="muted" style={styles.label}>
            Color
          </AppText>
          <View style={styles.wrapRow}>
            {CATEGORY_COLORS.map((c) => (
              <PressableScale
                key={c}
                onPress={() => {
                  haptic.selection();
                  setColor(c);
                }}
                accessibilityRole="radio"
                accessibilityState={{ selected: c === color }}
                accessibilityLabel={`Color ${c}`}
                style={[styles.colorRing, { borderColor: c === color ? c : colors.transparent }]}
              >
                <View style={[styles.colorDot, { backgroundColor: c }]} />
              </PressableScale>
            ))}
          </View>
          <AppText variant="caption" tone="muted" style={styles.label}>
            Icon
          </AppText>
          <View style={styles.wrapRow}>
            {CATEGORY_ICONS.map((ic) => {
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
            })}
          </View>
        </ScrollView>
        <StickyFooter>
          <Button label={initial ? 'Save changes' : 'Add category'} icon="checkmark" size="lg" onPress={save} />
        </StickyFooter>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  content: { paddingHorizontal: spacing.xl, paddingBottom: 60 },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 66 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: HIT_TARGET + 12 },
  note: { marginTop: spacing.md, marginLeft: spacing.xs },
  editor: { padding: spacing.xl, gap: spacing.md, paddingBottom: 40 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.sm },
  label: { marginLeft: spacing.xs, marginTop: spacing.sm },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  colorRing: { width: HIT_TARGET, height: HIT_TARGET, borderRadius: radius.pill, borderWidth: 2.5, padding: 3 },
  colorDot: { flex: 1, borderRadius: radius.pill },
  iconCell: { width: 48, height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
