import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage, type PersistStorage } from 'zustand/middleware';

/** Shared AsyncStorage-backed JSON storage for all persisted Zustand stores. */
export function asyncJSONStorage<T>(): PersistStorage<T> | undefined {
  return createJSONStorage<T>(() => AsyncStorage);
}

export const STORAGE_KEYS = {
  accounts: 'tally.accounts.v1',
  transactions: 'tally.transactions.v1',
  categories: 'tally.categories.v1',
  settings: 'tally.settings.v1',
  backup: 'tally.backup.v1',
  subscriptions: 'tally.subscriptions.v1',
  fx: 'tally.fx.v1',
} as const;
