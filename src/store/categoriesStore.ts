import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Category, CategoryType } from '../types/models';
import { DEFAULT_CATEGORIES, FEE_CATEGORY_ID, withSystemCategories } from '../constants/categories';
import { newId } from '../lib/id';
import { isAdjustmentCategory } from '../lib/interest';
import { reorderSubset } from '../lib/reorder';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { useTransactionsStore } from './transactionsStore';
import { useSubscriptionsStore } from './subscriptionsStore';

export interface CategoryInput {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

interface CategoriesState {
  /** Seeded with the default categories on first launch (initial persisted state). */
  categories: Category[];
  addCategory: (input: CategoryInput) => Category;
  updateCategory: (id: string, patch: Partial<Omit<CategoryInput, 'type'>>) => void;
  /**
   * Deletes a category. If `reassignTo` is given, transactions and subscriptions using it are moved there first.
   * The hidden "Balance adjustment" categories and the last category of a type can't be deleted.
   */
  deleteCategory: (id: string, reassignTo?: string) => void;
  /** Puts these categories in this order; all others keep their place. List order is display order everywhere. */
  reorderCategories: (orderedIds: string[]) => void;
  replaceAll: (categories: Category[]) => void;
}

/** False for the built-in Fees category, the hidden adjustment categories, and the only remaining category of its type. */
export function canDeleteCategory(categories: readonly Category[], cat: Category): boolean {
  if (isAdjustmentCategory(cat.id) || cat.id === FEE_CATEGORY_ID) return false;
  return categories.some((c) => c.id !== cat.id && c.type === cat.type && !isAdjustmentCategory(c.id));
}

export const useCategoriesStore = create<CategoriesState>()(
  persist(
    (set, get) => ({
      categories: DEFAULT_CATEGORIES,

      addCategory: (input) => {
        const category: Category = {
          id: newId(),
          name: input.name.trim() || 'Untitled',
          type: input.type,
          icon: input.icon,
          color: input.color,
        };
        set((s) => ({ categories: [...s.categories, category] }));
        return category;
      },

      updateCategory: (id, patch) =>
        set((s) => ({
          categories: s.categories.map((c) =>
            c.id === id
              ? { ...c, ...patch, name: patch.name !== undefined ? patch.name.trim() || c.name : c.name }
              : c,
          ),
        })),

      deleteCategory: (id, reassignTo) => {
        const cat = get().categories.find((c) => c.id === id);
        if (!cat || !canDeleteCategory(get().categories, cat)) return;
        if (reassignTo) {
          useTransactionsStore.getState().reassignCategory(id, reassignTo);
          useSubscriptionsStore.getState().reassignCategory(id, reassignTo);
        }
        set((s) => ({ categories: s.categories.filter((c) => c.id !== id) }));
      },

      reorderCategories: (orderedIds) => set((s) => ({ categories: reorderSubset(s.categories, orderedIds) })),

      replaceAll: (categories) => set({ categories: withSystemCategories(categories) }),
    }),
    {
      name: STORAGE_KEYS.categories,
      version: 3,
      skipHydration: true,
      storage: asyncJSONStorage<Pick<CategoriesState, 'categories'>>(),
      // v2: adds the "Balance adjustment" system categories. v3: drops the old `isDefault` flag.
      migrate: (persisted) => {
        const s = persisted as Partial<Pick<CategoriesState, 'categories'>> | undefined;
        return { categories: withSystemCategories(s?.categories ?? DEFAULT_CATEGORIES) };
      },
      partialize: (s) => ({ categories: s.categories }),
    },
  ),
);
