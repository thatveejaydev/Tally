import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PersistStorage, StorageValue } from 'zustand/middleware';

/**
 * Writes are coalesced: zustand's persist calls `setItem` on every state change, and the
 * transactions store would otherwise be re-serialized and rewritten in full each time. Pending
 * values are held as objects (state is immutable, so holding a reference is safe) and
 * serialized once per burst, and right away when the app leaves the foreground.
 */
const WRITE_DELAY_MS = 300;

const pending = new Map<string, StorageValue<unknown>>();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

/** Writes every pending value now. Safe to call any time; never throws. */
export async function flushStorage(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  if (pending.size === 0) return;
  const entries = [...pending].map(([name, value]) => [name, JSON.stringify(value)] as [string, string]);
  pending.clear();
  try {
    await AsyncStorage.multiSet(entries);
  } catch {
    // Storage full or unavailable: the next change tries again with fresh state.
  }
}

function scheduleWrite(): void {
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', (state) => {
      if (state !== 'active') void flushStorage();
    });
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushStorage(), WRITE_DELAY_MS);
}

/** Shared AsyncStorage-backed JSON storage for all persisted Zustand stores. */
export function asyncJSONStorage<T>(): PersistStorage<T> {
  return {
    getItem: async (name) => {
      const queued = pending.get(name);
      if (queued) return queued as StorageValue<T>;
      const raw = await AsyncStorage.getItem(name);
      return raw === null ? null : (JSON.parse(raw) as StorageValue<T>);
    },
    setItem: (name, value) => {
      pending.set(name, value as StorageValue<unknown>);
      scheduleWrite();
    },
    removeItem: async (name) => {
      pending.delete(name);
      await AsyncStorage.removeItem(name);
    },
  };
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
