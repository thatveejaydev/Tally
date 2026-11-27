import { useSyncExternalStore } from 'react';
import { useAccountsStore } from '../store/accountsStore';
import { useBackupStore } from '../store/backupStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useSettingsStore } from '../store/settingsStore';
import { useFxStore } from '../store/fxStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';

const stores = [
  useAccountsStore,
  useTransactionsStore,
  useCategoriesStore,
  useSettingsStore,
  useBackupStore,
  useSubscriptionsStore,
  useFxStore,
] as const;

function allHydrated(): boolean {
  return stores.every((s) => s.persist.hasHydrated());
}

function subscribe(onChange: () => void): () => void {
  const unsubs = stores.map((s) => s.persist.onFinishHydration(onChange));
  return () => unsubs.forEach((u) => u());
}

/** True once every persisted store has finished loading from AsyncStorage. */
export function useHydration(): boolean {
  return useSyncExternalStore(subscribe, allHydrated, allHydrated);
}
