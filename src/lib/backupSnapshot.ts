import type { BackupFile } from '../types/models';
import { useAccountsStore } from '../store/accountsStore';
import { useBackupStore } from '../store/backupStore';
import { cancelFxMarketRequest, getFxSnapshot, useFxStore } from '../store/fxStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useLoansStore } from '../store/loansStore';
import { getSettingsSnapshot, useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import type { StorageValue } from 'zustand/middleware';
import { STORAGE_KEYS } from './storage';

export function buildBackup(): BackupFile {
  const { manual, markups } = getFxSnapshot();
  return {
    app: 'tally',
    schemaVersion: 4,
    exportedAt: new Date().toISOString(),
    accounts: useAccountsStore.getState().accounts,
    transactions: useTransactionsStore.getState().transactions,
    categories: useCategoriesStore.getState().categories,
    subscriptions: useSubscriptionsStore.getState().subscriptions,
    loans: useLoansStore.getState().loans,
    settings: getSettingsSnapshot(),
    fx: { manual, markups },
  };
}

export function prepareBackupReplacement(
  contents: Pick<BackupFile, 'accounts' | 'transactions' | 'categories' | 'subscriptions' | 'loans' | 'settings' | 'fx'>,
  { replaceFx = true, clearMarketCache = false, resetBackupMeta = false } = {},
) {
  const accounts = { accounts: contents.accounts };
  const transactions = { transactions: contents.transactions };
  const categories = { categories: contents.categories };
  // The durable restore publishes store state directly. Drop rates with no recorded quote
  // currency here so the startup FX migration cannot adopt them after a recovery restore.
  const subscriptions = {
    subscriptions: contents.subscriptions.map((subscription) =>
      subscription.homeRate !== undefined && subscription.homeRateCurrency === undefined
        ? { ...subscription, homeRate: undefined }
        : subscription,
    ),
  };
  const loans = { loans: contents.loans };
  const settings = contents.settings;
  const fx = replaceFx ? {
    ...(clearMarketCache ? { base: null, market: {}, fetchedAt: null } : getFxSnapshot()),
    manual: contents.fx?.manual ?? {},
    markups: contents.fx?.markups ?? {},
  } : null;
  const backupMeta = resetBackupMeta ? { lastExportAt: null, reminderSnoozedUntil: null } : null;
  const values: [string, StorageValue<unknown>][] = [
    [STORAGE_KEYS.accounts, { state: accounts, version: useAccountsStore.persist.getOptions().version }],
    [STORAGE_KEYS.transactions, { state: transactions, version: useTransactionsStore.persist.getOptions().version }],
    [STORAGE_KEYS.categories, { state: categories, version: useCategoriesStore.persist.getOptions().version }],
    [STORAGE_KEYS.settings, { state: settings, version: useSettingsStore.persist.getOptions().version }],
    [STORAGE_KEYS.subscriptions, { state: subscriptions, version: useSubscriptionsStore.persist.getOptions().version }],
    [STORAGE_KEYS.loans, { state: loans, version: useLoansStore.persist.getOptions().version }],
  ];
  if (fx) values.push([STORAGE_KEYS.fx, { state: fx, version: useFxStore.persist.getOptions().version }]);
  if (backupMeta) values.push([STORAGE_KEYS.backup, { state: backupMeta, version: useBackupStore.persist.getOptions().version }]);
  const publish = () => {
    useAccountsStore.setState(accounts);
    useTransactionsStore.setState(transactions);
    useCategoriesStore.setState(categories);
    // FX subscribers need the restored subscriptions before they see the new currency.
    useSubscriptionsStore.setState(subscriptions);
    useLoansStore.setState(loans);
    if (fx) {
      const changingCurrency = useSettingsStore.getState().currency !== settings.currency;
      if (clearMarketCache || changingCurrency) cancelFxMarketRequest();
      if (clearMarketCache) {
        useFxStore.setState({ ...fx, refreshing: false });
      } else {
        useFxStore.setState({
          manual: fx.manual,
          markups: fx.markups,
          ...(changingCurrency ? { refreshing: false } : null),
        });
      }
    }
    useSettingsStore.setState(settings);
    if (backupMeta) useBackupStore.setState(backupMeta);
  };
  return { values, publish };
}
