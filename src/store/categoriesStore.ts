import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Category, CategoryType } from '../types/models';
import { DEFAULT_CATEGORIES } from '../constants/categories';
import { newId } from '../lib/id';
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
   * Deletes a custom category. If `reassignTo` is given, transactions and subscriptions using it are moved there first.
   * Default categories cannot be deleted.
   */
  deleteCategory: (id: string, reassignTo?: string) => void;
  replaceAll: (categories: Category[]) => void;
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
          isDefault: false,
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
        if (!cat || cat.isDefault) return;
        if (reassignTo) {
          useTransactionsStore.getState().reassignCategory(id, reassignTo);
          useSubscriptionsStore.getState().reassignCategory(id, reassignTo);
        }
        set((s) => ({ categories: s.categories.filter((c) => c.id !== id) }));
      },

      replaceAll: (categories) => set({ categories }),
    }),
    {
      name: STORAGE_KEYS.categories,
      version: 1,
      storage: asyncJSONStorage<Pick<CategoriesState, 'categories'>>(),
      partialize: (s) => ({ categories: s.categories }),
    },
  ),
);
