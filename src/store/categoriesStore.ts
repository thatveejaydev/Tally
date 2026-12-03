import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Category, CategoryType } from '../types/models';
import { DEFAULT_CATEGORIES, FEE_CATEGORY_ID, isSystemCategory, withSystemCategories } from '../constants/categories';
import { parentError, sanitizeTree } from '../lib/categoryTree';
import { newId } from '../lib/id';
import { reorderSubset } from '../lib/reorder';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { useTransactionsStore } from './transactionsStore';
import { useSubscriptionsStore } from './subscriptionsStore';

export interface CategoryInput {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  /** Parent for a sub-category; ignored if it breaks the nesting rules (see `parentError`). */
  parentId?: string;
}

interface CategoriesState {
  /** Seeded with the default categories on first launch (initial persisted state). */
  categories: Category[];
  addCategory: (input: CategoryInput) => Category;
  /** `parentId: null` moves a sub-category to the top level. */
  updateCategory: (id: string, patch: Partial<Omit<CategoryInput, 'type' | 'parentId'>> & { parentId?: string | null }) => void;
  /**
   * Deletes a category. If `reassignTo` is given, transactions and subscriptions using it are moved there first.
   * Its sub-categories (if any) move to the top level.
   * The hidden "Balance adjustment" categories and the last category of a type can't be deleted.
   */
  deleteCategory: (id: string, reassignTo?: string) => void;
  /** Puts these categories in this order; all others keep their place. List order is display order everywhere. */
  reorderCategories: (orderedIds: string[]) => void;
  replaceAll: (categories: Category[]) => void;
}

/** False for the built-in Fees category, the hidden system categories, and the only remaining category of its type. */
export function canDeleteCategory(categories: readonly Category[], cat: Category): boolean {
  if (isSystemCategory(cat.id) || cat.id === FEE_CATEGORY_ID) return false;
  return categories.some((c) => c.id !== cat.id && c.type === cat.type && !isSystemCategory(c.id));
}

export const useCategoriesStore = create<CategoriesState>()(
  persist(
    (set, get) => ({
      categories: DEFAULT_CATEGORIES,

      addCategory: (input) => {
        const parentOk = input.parentId && parentError(get().categories, { type: input.type }, input.parentId) === null;
        const category: Category = {
          id: newId(),
          name: input.name.trim() || 'Untitled',
          type: input.type,
          icon: input.icon,
          color: input.color,
          ...(parentOk ? { parentId: input.parentId } : null),
        };
        set((s) => ({ categories: [...s.categories, category] }));
        return category;
      },

      updateCategory: (id, patch) =>
        set((s) => ({
          categories: s.categories.map((c) => {
            if (c.id !== id) return c;
            const { parentId, ...rest } = patch;
            const next: Category = { ...c, ...rest, name: rest.name !== undefined ? rest.name.trim() || c.name : c.name };
            if (parentId === null) delete next.parentId;
            else if (parentId !== undefined && parentError(s.categories, c, parentId) === null) next.parentId = parentId;
            return next;
          }),
        })),

      deleteCategory: (id, reassignTo) => {
        const cat = get().categories.find((c) => c.id === id);
        if (!cat || !canDeleteCategory(get().categories, cat)) return;
        if (reassignTo) {
          useTransactionsStore.getState().reassignCategory(id, reassignTo);
          useSubscriptionsStore.getState().reassignCategory(id, reassignTo);
        }
        set((s) => ({
          categories: s.categories
            .filter((c) => c.id !== id)
            .map((c) => {
              if (c.parentId !== id) return c;
              const { parentId: _promoted, ...rest } = c;
              return rest;
            }),
        }));
      },

      reorderCategories: (orderedIds) => set((s) => ({ categories: reorderSubset(s.categories, orderedIds) })),

      replaceAll: (categories) => set({ categories: sanitizeTree(withSystemCategories(categories)) }),
    }),
    {
      name: STORAGE_KEYS.categories,
      version: 4,
      skipHydration: true,
      storage: asyncJSONStorage<Pick<CategoriesState, 'categories'>>(),
      // v2: adds the "Balance adjustment" system categories. v3: drops the old `isDefault` flag.
      // v4: adds the loan system categories.
      migrate: (persisted) => {
        const s = persisted as Partial<Pick<CategoriesState, 'categories'>> | undefined;
        return { categories: sanitizeTree(withSystemCategories(s?.categories ?? DEFAULT_CATEGORIES)) };
      },
      partialize: (s) => ({ categories: s.categories }),
    },
  ),
);
