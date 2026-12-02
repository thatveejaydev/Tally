import { useEffect, useSyncExternalStore } from 'react';
import type { StorageValue } from 'zustand/middleware';
import { useAccountsStore } from '../store/accountsStore';
import { useBackupStore } from '../store/backupStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { getSettingsSnapshot, useSettingsStore } from '../store/settingsStore';
import { useFxStore } from '../store/fxStore';
import { useLoansStore } from '../store/loansStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { blockStorageWrite, configureStorageVersion, restoreStorage, setStorageHydrated, STORAGE_KEYS } from '../lib/storage';
import { prepareBackupReplacement } from '../lib/backupSnapshot';
import { ensureFeeCategory } from '../constants/categories';
import { useUIStore } from '../store/uiStore';
import type { Account, BackupFile, Loan } from '../types/models';

const stores = {
  [STORAGE_KEYS.accounts]: useAccountsStore,
  [STORAGE_KEYS.transactions]: useTransactionsStore,
  [STORAGE_KEYS.categories]: useCategoriesStore,
  [STORAGE_KEYS.settings]: useSettingsStore,
  [STORAGE_KEYS.backup]: useBackupStore,
  [STORAGE_KEYS.subscriptions]: useSubscriptionsStore,
  [STORAGE_KEYS.fx]: useFxStore,
  [STORAGE_KEYS.loans]: useLoansStore,
};
type StoreKey = keyof typeof stores;
const keys = Object.keys(stores) as StoreKey[];
for (const key of keys) {
  const { version = 0, migrate } = stores[key].persist.getOptions();
  configureStorageVersion(key, version, !!migrate);
}

type HydrationStatus = 'loading' | 'ready' | 'failed';
let status: HydrationStatus = 'loading';
let failedKeys: StoreKey[] = [];
let attempt: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => { listeners.delete(onChange); };
}

const getStatus = () => status;

/** Zustand reports failed hydration by leaving hasHydrated false after rehydrate settles. */
export function retryHydration(reloadAll = false): Promise<boolean> {
  if (attempt) return attempt;
  attempt = (async () => {
    await Promise.allSettled(keys.map((key) => {
      const store = stores[key];
      if (reloadAll || !store.persist.hasHydrated()) return store.persist.rehydrate();
    }));
    failedKeys = keys.filter((key) => !stores[key].persist.hasHydrated());
    failedKeys.forEach(blockStorageWrite);
    status = failedKeys.length === 0 ? 'ready' : 'failed';
    setStorageHydrated(status === 'ready');
    if (status === 'ready') restoreFeeCategory();
    listeners.forEach((listener) => listener());
    return status === 'ready';
  })().finally(() => { attempt = null; });
  return attempt;
}

/**
 * The built-in Fees category spans three stores (adopting a user's own "Fees" rewrites references),
 * so it's checked once everything has loaded rather than in a single store's migration.
 */
function restoreFeeCategory(): void {
  const current = {
    categories: useCategoriesStore.getState().categories,
    transactions: useTransactionsStore.getState().transactions,
    subscriptions: useSubscriptionsStore.getState().subscriptions,
  };
  const next = ensureFeeCategory(current);
  if (next === current) return;
  if (next.transactions !== current.transactions) useTransactionsStore.setState({ transactions: next.transactions });
  if (next.subscriptions !== current.subscriptions) useSubscriptionsStore.setState({ subscriptions: next.subscriptions });
  useCategoriesStore.setState({ categories: next.categories });
}

/** Startup restore writes a validated snapshot before reopening the app. */
export async function restoreDuringHydration(backup: BackupFile): Promise<void> {
  const current = getSettingsSnapshot();
  const settings = {
    ...backup.settings,
    ...(failedKeys.includes(STORAGE_KEYS.settings) ? null : {
      appLockEnabled: current.appLockEnabled,
      lockOnBackground: current.lockOnBackground,
    }),
  };
  const { values } = prepareBackupReplacement({ ...backup, settings }, {
    clearMarketCache: failedKeys.includes(STORAGE_KEYS.fx),
    resetBackupMeta: failedKeys.includes(STORAGE_KEYS.backup),
  });
  await recover(values);
}

export function recoveryResetKind(): 'preferences' | 'ledger' {
  const ledgerKeys: StoreKey[] = [STORAGE_KEYS.accounts, STORAGE_KEYS.transactions, STORAGE_KEYS.categories, STORAGE_KEYS.subscriptions, STORAGE_KEYS.loans];
  return failedKeys.some((key) => ledgerKeys.includes(key)) ? 'ledger' : 'preferences';
}

/** Replaces only unreadable stores after keeping their original bytes. */
export async function resetFailedStores(): Promise<void> {
  await recover(failedKeys.map((key) => stored(key, recoveryDefault(key))));
}

function recoveryDefault(key: StoreKey): unknown {
  switch (key) {
    case STORAGE_KEYS.accounts: {
      // The other stores may still have readable history. Keep every referenced account ID
      // so that ledger entries remain restorable, even though the original card details are lost.
      const ids = new Set<string>();
      if (!failedKeys.includes(STORAGE_KEYS.transactions)) {
        for (const tx of useTransactionsStore.getState().transactions) {
          ids.add(tx.accountId);
          if (tx.toAccountId) ids.add(tx.toAccountId);
        }
      }
      if (!failedKeys.includes(STORAGE_KEYS.subscriptions)) {
        for (const sub of useSubscriptionsStore.getState().subscriptions) ids.add(sub.accountId);
      }
      const currency = failedKeys.includes(STORAGE_KEYS.settings)
        ? useSettingsStore.getInitialState().currency
        : getSettingsSnapshot().currency;
      const createdAt = new Date().toISOString();
      const accounts: Account[] = [...ids].map((id, order) => ({
        id,
        providerId: 'custom',
        name: `Recovered card ${order + 1}`,
        kind: 'bank',
        startingBalance: 0,
        currency,
        order,
        archived: true,
        createdAt,
      }));
      return { accounts };
    }
    case STORAGE_KEYS.transactions: return { transactions: [] };
    case STORAGE_KEYS.categories: return { categories: useCategoriesStore.getInitialState().categories };
    case STORAGE_KEYS.subscriptions: return { subscriptions: [] };
    case STORAGE_KEYS.loans: {
      // Keep every loan the readable history points to, so what's owed can still be worked out.
      const ids = new Set<string>();
      if (!failedKeys.includes(STORAGE_KEYS.transactions)) {
        for (const tx of useTransactionsStore.getState().transactions) if (tx.loanId) ids.add(tx.loanId);
      }
      const createdAt = new Date().toISOString();
      const loans: Loan[] = [...ids].map((id, i) => ({ id, person: `Recovered loan ${i + 1}`, createdAt, updatedAt: createdAt }));
      return { loans };
    }
    case STORAGE_KEYS.settings: {
      const store = useSettingsStore;
      return store.persist.getOptions().partialize!(store.getInitialState());
    }
    case STORAGE_KEYS.backup: {
      const store = useBackupStore;
      return store.persist.getOptions().partialize!(store.getInitialState());
    }
    case STORAGE_KEYS.fx: {
      const store = useFxStore;
      return store.persist.getOptions().partialize!(store.getInitialState());
    }
  }
}

async function recover(values: [string, StorageValue<unknown>][]): Promise<void> {
  await restoreStorage(values, failedKeys);
  useUIStore.getState().setFocusedAccountId(null);
  if (!(await retryHydration(true))) throw new Error('Tally could not reopen its data after recovery.');
}

function stored(name: StoreKey, state: unknown): [string, StorageValue<unknown>] {
  return [name, { state, version: stores[name].persist.getOptions().version }];
}

export function useHydration(): HydrationStatus {
  useEffect(() => {
    if (status === 'loading') void retryHydration();
  }, []);
  return useSyncExternalStore(subscribe, getStatus, getStatus);
}
