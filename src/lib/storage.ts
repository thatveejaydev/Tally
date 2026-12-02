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
const keyState = new Map<string, 'loaded' | 'blocked'>();
const readSequence = new Map<string, number>();
const versionRules = new Map<string, { version: number; canMigrate: boolean }>();
const replacing = new Set<string>();
let publishing: ReadonlyMap<string, StorageValue<unknown>> | null = null;
let diskWrites = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;
let hydrated = false;

export function setStorageHydrated(ready: boolean): void {
  hydrated = ready;
}

export function isStorageHydrated(): boolean {
  return hydrated && ![...keyState.values()].includes('blocked');
}

export function configureStorageVersion(name: string, version: number, canMigrate: boolean): void {
  versionRules.set(name, { version, canMigrate });
}

function queueDiskWrite(write: () => Promise<void>): Promise<void> {
  const result = diskWrites.then(write);
  diskWrites = result.catch(() => undefined);
  return result;
}

/** Writes every pending value now. Safe to call any time; never throws. */
export async function flushStorage(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  const entries: [string, string][] = [];
  for (const [name, value] of pending) {
    if (replacing.has(name)) continue;
    entries.push([name, JSON.stringify(value)]);
    pending.delete(name);
  }
  if (entries.length === 0) return;
  try {
    await queueDiskWrite(() => AsyncStorage.multiSet(entries));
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

/** A failed hydration blocks incidental writes until a retry or explicit restore succeeds. */
export function blockStorageWrite(name: string): void {
  keyState.set(name, 'blocked');
  pending.delete(name);
}

/**
 * Writes replacement data as one batch, then publishes it to live stores if requested.
 * Pending writes for those keys are held until the batch succeeds or fails.
 */
export async function restoreStorage(
  values: readonly (readonly [string, StorageValue<unknown>])[],
  failedKeys: readonly string[] = [],
  publish?: () => void,
): Promise<void> {
  const names = values.map(([name]) => name);
  if (names.some((name) => replacing.has(name))) throw new Error('Replacement is already in progress.');
  const entries = values.map(([name, value]): [string, string] => [name, JSON.stringify(value)]);
  names.forEach((name) => replacing.add(name));
  try {
    await queueDiskWrite(async () => {
      if (failedKeys.length > 0) {
        const stamp = new Date().toISOString();
        const quarantine = (await AsyncStorage.multiGet([...failedKeys])).flatMap(([name, raw]): [string, string][] =>
          raw === null ? [] : [[`${name}.corrupt.${stamp}`, raw]],
        );
        if (quarantine.length > 0) await AsyncStorage.multiSet(quarantine);
      }
      await AsyncStorage.multiSet(entries);
      for (const name of names) {
        pending.delete(name);
        keyState.set(name, 'loaded');
        nextRead(name);
      }
      if (publish) {
        publishing = new Map(values);
        try {
          publish();
        } finally {
          publishing = null;
        }
      }
    });
  } finally {
    names.forEach((name) => replacing.delete(name));
    if (pending.size > 0) scheduleWrite();
  }
}

function nextRead(name: string): number {
  const seq = (readSequence.get(name) ?? 0) + 1;
  readSequence.set(name, seq);
  return seq;
}

function isPublishedValue(name: string, value: StorageValue<unknown>): boolean {
  const prior = publishing?.get(name);
  if (!prior || prior.version !== value.version) return false;
  const state = value.state as Record<string, unknown>;
  const previous = prior.state as Record<string, unknown>;
  const keys = Object.keys(state);
  // Zustand creates a new outer partial state object, retaining its values and array references.
  return keys.length === Object.keys(previous).length && keys.every((key) => Object.is(state[key], previous[key]));
}

/** Shared AsyncStorage-backed JSON storage for all persisted Zustand stores. */
export function asyncJSONStorage<T>(): PersistStorage<T> {
  return {
    getItem: async (name) => {
      const seq = nextRead(name);
      const queued = keyState.get(name) === 'loaded' ? pending.get(name) : undefined;
      if (queued) return queued as StorageValue<T>;
      try {
        const raw = await AsyncStorage.getItem(name);
        if (raw === null) {
          if (seq === readSequence.get(name)) keyState.set(name, 'loaded');
          return null;
        }
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || !('state' in parsed) ||
          typeof parsed.state !== 'object' || parsed.state === null || Array.isArray(parsed.state) ||
          ('version' in parsed && (!Number.isSafeInteger(parsed.version) || Number(parsed.version) < 0))
        ) throw new Error('Invalid persisted state.');
        const rule = versionRules.get(name);
        if (rule && 'version' in parsed && parsed.version !== rule.version &&
          (!rule.canMigrate || Number(parsed.version) > rule.version)
        ) throw new Error('Incompatible persisted version.');
        const collection = collectionKeys.get(name);
        if (collection && !Array.isArray((parsed.state as Record<string, unknown>)[collection])) {
          throw new Error('Invalid persisted collection.');
        }
        if (seq === readSequence.get(name)) keyState.set(name, 'loaded');
        return parsed as StorageValue<T>;
      } catch (error) {
        if (seq === readSequence.get(name)) blockStorageWrite(name);
        throw error;
      }
    },
    setItem: (name, value) => {
      if (keyState.get(name) !== 'loaded' || isPublishedValue(name, value)) return;
      pending.set(name, value as StorageValue<unknown>);
      scheduleWrite();
    },
    removeItem: async (name) => {
      if (keyState.get(name) !== 'loaded' || replacing.has(name)) throw new Error('Restore the unreadable data before removing it.');
      pending.delete(name);
      nextRead(name);
      await queueDiskWrite(() => AsyncStorage.removeItem(name));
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
  loans: 'tally.loans.v1',
} as const;

const collectionKeys = new Map<string, string>([
  [STORAGE_KEYS.accounts, 'accounts'],
  [STORAGE_KEYS.transactions, 'transactions'],
  [STORAGE_KEYS.categories, 'categories'],
  [STORAGE_KEYS.subscriptions, 'subscriptions'],
  [STORAGE_KEYS.loans, 'loans'],
]);
