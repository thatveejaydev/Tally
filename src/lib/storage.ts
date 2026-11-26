import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, type PersistStorage } from 'zustand/middleware';

/** Shared AsyncStorage-backed JSON storage for all persisted Zustand stores. */
export function asyncJSONStorage<T>(): PersistStorage<T> | undefined {
  return createJSONStorage<T>(() => AsyncStorage);
}

export const STORAGE_KEYS = {
  accounts: 'peso.accounts.v1',
  transactions: 'peso.transactions.v1',
  categories: 'peso.categories.v1',
  settings: 'peso.settings.v1',
} as const;
