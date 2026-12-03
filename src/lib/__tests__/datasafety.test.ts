import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import test from 'node:test';
import { FEE_CATEGORY_ID, isSystemCategory } from '../../constants/categories.ts';
import { DEFAULT_SETTINGS } from '../../constants/settings.ts';
import type { Account, BackupFile, Category, Subscription, Transaction } from '../../types/models.ts';
import { validateBackup } from '../backupSchema.ts';
import { billingDayKey } from '../dates.ts';
import { ADJUST_IN_CATEGORY_ID } from '../interest.ts';

const date = '2026-10-01T09:00:00.000Z';
const account: Account = {
  id: 'card-id',
  name: 'Savings',
  kind: 'savings',
  providerId: 'custom',
  currency: 'PHP',
  startingBalance: 5000,
  order: 0,
  archived: false,
  createdAt: date,
  interest: { rate: 3.5, since: date },
};
const transaction: Transaction = {
  id: 'transaction-id',
  type: 'expense',
  accountId: account.id,
  categoryId: 'food',
  amount: 2500,
  date,
  createdAt: date,
  updatedAt: date,
};
const subscription: Subscription = {
  id: 'subscription-id',
  name: 'Monthly plan',
  amount: 500,
  currency: 'USD',
  homeRate: 55,
  accountId: account.id,
  categoryId: 'food',
  cycle: 'monthly',
  interval: 1,
  anchorDate: date,
  nextIndex: 0,
  status: 'active',
  remindersEnabled: true,
  remindDaysBefore: 1,
  createdAt: date,
  updatedAt: date,
};
const categories: Category[] = [
  { id: 'food', type: 'expense', name: 'Groceries', icon: 'cart', color: '#123456' },
  { id: 'work', type: 'income', name: 'Work', icon: 'briefcase', color: '#654321' },
];
const valid: BackupFile = {
  app: 'tally',
  schemaVersion: 4,
  exportedAt: date,
  accounts: [account],
  transactions: [transaction],
  categories,
  subscriptions: [subscription],
  loans: [],
  settings: { ...DEFAULT_SETTINGS, defaultAccountId: account.id, lastUsedAccountId: 'deleted' },
};

function restored(input: unknown): BackupFile {
  const result = validateBackup(input);
  assert.ok('backup' in result, 'error' in result ? result.error : undefined);
  return result.backup;
}

function expectInvalid(input: unknown, reason: RegExp) {
  const result = validateBackup(input);
  assert.ok('error' in result);
  assert.match(result.error, reason);
}

test('preserves custom visible categories and leaves legacy FX rates untagged during validation', () => {
  const result = restored(valid);
  assert.deepEqual(result.categories.filter((category) => !isSystemCategory(category.id) && category.id !== FEE_CATEGORY_ID), categories);
  // Backups without the built-in Fees category get it back.
  assert.equal(result.categories.filter((category) => category.id === FEE_CATEGORY_ID).length, 1);
  assert.equal(result.subscriptions[0]!.homeRate, 55);
  assert.equal(result.subscriptions[0]!.homeRateCurrency, undefined);
  assert.equal(result.settings.defaultAccountId, account.id);
  assert.equal(result.settings.lastUsedAccountId, null);
  assert.equal(restored({ ...valid, subscriptions: [{ ...subscription, homeRateCurrency: 'SGD' }] }).subscriptions[0]!.homeRateCurrency, 'SGD');
});

test('adds one visible category for a missing type and maps missing category references', () => {
  const income = { ...transaction, type: 'income', categoryId: 'deleted' };
  const result = restored({
    ...valid,
    categories: [categories[0]],
    transactions: [{ ...transaction, categoryId: 'deleted' }, { ...income, id: 'income-id' }],
    subscriptions: [{ ...subscription, categoryId: 'deleted' }],
  });
  assert.equal(result.categories.filter((c) => c.type === 'income' && !isSystemCategory(c.id)).length, 1);
  assert.equal(result.transactions[0]!.categoryId, 'food');
  assert.equal(result.transactions[1]!.categoryId, 'inc-others');
  assert.equal(result.subscriptions[0]!.categoryId, 'food');
});

test('reads legacy version one backups and keeps the adjustment classification', () => {
  const result = restored({
    ...valid,
    schemaVersion: 1,
    settings: undefined,
    categories: [],
    transactions: [{ ...transaction, type: 'income', categoryId: 'inc-others', note: 'Balance adjustment' }],
  });
  assert.deepEqual(result.subscriptions, []);
  assert.deepEqual(result.settings, DEFAULT_SETTINGS);
  assert.equal(result.transactions[0]!.categoryId, ADJUST_IN_CATEGORY_ID);
});

test('rejects duplicate IDs independently for each collection', () => {
  expectInvalid({ ...valid, accounts: [account, account] }, /duplicate card IDs/);
  expectInvalid({ ...valid, transactions: [transaction, transaction] }, /duplicate transaction IDs/);
  expectInvalid({ ...valid, categories: [categories[0], categories[0]] }, /duplicate category IDs/);
  expectInvalid({ ...valid, subscriptions: [subscription, subscription] }, /duplicate subscription IDs/);
});

test('requires supported dates, finite interest and a representable renewal schedule', () => {
  expectInvalid({ ...valid, accounts: [{ ...account, createdAt: 'tomorrow' }] }, /Card #1/);
  expectInvalid({ ...valid, accounts: [{ ...account, interest: { ...account.interest, checkedAt: 'bad' } }] }, /Card #1/);
  expectInvalid({ ...valid, accounts: [{ ...account, interest: { rate: Infinity, since: date } }] }, /Card #1/);
  expectInvalid({ ...valid, subscriptions: [{ ...subscription, trialEndsAt: '2026-02-30' }] }, /Subscription #1/);
  expectInvalid({ ...valid, subscriptions: [{ ...subscription, anchorDate: 'next month' }] }, /Subscription #1/);
  expectInvalid({ ...valid, subscriptions: [{ ...subscription, nextIndex: Number.MAX_SAFE_INTEGER }] }, /Subscription #1/);
  expectInvalid({ ...valid, subscriptions: [{ ...subscription, interval: 13 }] }, /Subscription #1/);
  expectInvalid({ ...valid, transactions: [{ ...transaction, date: '10/1/2026' }] }, /Transaction #1/);
});

test('validates every persisted settings field before import', () => {
  const invalid = {
    themeMode: 'automatic',
    currency: 'INVALID',
    defaultAccountId: 1,
    lastUsedAccountId: {},
    weekStartsOn: 2,
    hapticsEnabled: 'yes',
    hideBalancesByDefault: 'yes',
    appLockEnabled: 'yes',
    lockOnBackground: 'yes',
    showSubscriptionTotalPaid: 'yes',
    interestReminder: 'daily',
    interestReminderMonthDay: 'middle',
    reminderHour: 24,
  } satisfies Record<keyof typeof DEFAULT_SETTINGS, unknown>;
  for (const [key, value] of Object.entries(invalid)) {
    expectInvalid({ ...valid, settings: { ...valid.settings, [key]: value } }, /invalid settings/);
  }
});

test('round-trips zero-price subscription expenses and rejects other zero ledger entries', () => {
  const zero = { ...transaction, amount: 0, subscriptionId: subscription.id, subscriptionChargeDate: date };
  const result = restored({ ...valid, transactions: [zero], subscriptions: [{ ...subscription, amount: 0 }] });
  assert.deepEqual(restored(JSON.parse(JSON.stringify(result))).transactions, [{ ...zero, subscriptionChargeDate: billingDayKey(date) }]);
  expectInvalid({ ...valid, transactions: [{ ...zero, subscriptionId: undefined, subscriptionChargeDate: undefined }] }, /Transaction #1/);
  expectInvalid({ ...valid, transactions: [{ ...zero, type: 'income', subscriptionChargeDate: undefined }] }, /Transaction #1/);
});

test('storage blocks bad keys until a restore preserves their raw value', {
  skip: typeof nodeModule.registerHooks !== 'function' && 'Native module mocking requires Node 22.15 or later.',
}, async () => {
  // The app storage adapter is tested with an in-memory native module, including write failure.
  const nativeStoreUrl = `data:text/javascript,${encodeURIComponent(`
    export const disk = new Map();
    export const writes = [];
    const reads = new Map();
    export let rejectWrite = false;
    export function failNextWrite() { rejectWrite = true; }
    export function deferRead(key) {
      let request;
      const wait = new Promise((resolve, reject) => { request = { resolve, reject }; });
      reads.set(key, wait);
      return request;
    }
    export function failRead(read) { read.reject(new Error('Older read failed')); }
    export default {
      async getItem(key) {
        if (reads.has(key)) {
          const request = reads.get(key);
          reads.delete(key);
          return request;
        }
        if (key === 'unavailable') throw new Error('Storage is unavailable');
        return disk.get(key) ?? null;
      },
      async multiGet(keys) { return keys.map((key) => [key, disk.get(key) ?? null]); },
      async multiSet(entries) {
        if (rejectWrite) {
          rejectWrite = false;
          throw new Error('Storage is full');
        }
        writes.push(entries);
        for (const [key, value] of entries) disk.set(key, value);
      },
      async removeItem(key) { disk.delete(key); },
    };
  `)}`;
  const nativeAppUrl = 'data:text/javascript,export const AppState = { addEventListener() {} };';
  const nativeStore: {
    disk: Map<string, string>;
    writes: [string, string][][];
    failNextWrite: () => void;
    deferRead: (key: string) => { reject: (error: Error) => void };
    failRead: (read: { reject: (error: Error) => void }) => void;
  } = await import(nativeStoreUrl);
  const loader = nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === 'react-native') return nextResolve(nativeAppUrl, context);
      if (specifier === '@react-native-async-storage/async-storage') return nextResolve(nativeStoreUrl, context);
      return nextResolve(specifier, context);
    },
  });
  try {
    const { asyncJSONStorage, configureStorageVersion, flushStorage, isStorageHydrated, restoreStorage, setStorageHydrated, STORAGE_KEYS } = await import('../storage.ts');
    const storage = asyncJSONStorage<{ accounts: Account[] }>();
    const corrupt = '{"state":';
    const wrongShape = '{"state":{"accounts":null},"version":1}';
    nativeStore.disk.set(STORAGE_KEYS.accounts, corrupt);
    await storage.setItem(STORAGE_KEYS.accounts, { state: { accounts: [] }, version: 1 });
    await flushStorage();
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.accounts), corrupt);
    await assert.rejects(async () => storage.getItem(STORAGE_KEYS.accounts));
    nativeStore.disk.set(STORAGE_KEYS.accounts, wrongShape);
    await assert.rejects(async () => storage.getItem(STORAGE_KEYS.accounts), /Invalid persisted collection/);
    assert.equal(isStorageHydrated(), false);
    setStorageHydrated(true);
    assert.equal(isStorageHydrated(), false);

    const backupValue = { state: { accounts: [account] }, version: 1 };
    await storage.setItem(STORAGE_KEYS.accounts, { state: { accounts: [] }, version: 1 });
    await flushStorage();
    await assert.rejects(async () => storage.removeItem(STORAGE_KEYS.accounts), /Restore the unreadable data/);
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.accounts), wrongShape);

    nativeStore.failNextWrite();
    await assert.rejects(restoreStorage([[STORAGE_KEYS.accounts, backupValue]], [STORAGE_KEYS.accounts]), /Storage is full/);
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.accounts), wrongShape);

    await restoreStorage([[STORAGE_KEYS.accounts, backupValue]], [STORAGE_KEYS.accounts]);
    assert.match(nativeStore.writes[0]![0]![0], /^tally\.accounts\.v1\.corrupt\./);
    assert.equal(nativeStore.writes[0]![0]![1], wrongShape);
    assert.deepEqual(await storage.getItem(STORAGE_KEYS.accounts), backupValue);
    assert.equal(isStorageHydrated(), true);

    configureStorageVersion(STORAGE_KEYS.settings, 1, false);
    const settingsStorage = asyncJSONStorage<{ dark: boolean }>();
    const incompatible = '{"state":{"dark":true},"version":2}';
    nativeStore.disk.set(STORAGE_KEYS.settings, incompatible);
    await assert.rejects(async () => settingsStorage.getItem(STORAGE_KEYS.settings), /Incompatible persisted version/);
    await settingsStorage.setItem(STORAGE_KEYS.settings, { state: { dark: false }, version: 1 });
    await flushStorage();
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.settings), incompatible);
    const settingsValue = { state: { dark: true }, version: 1 };
    nativeStore.disk.set(STORAGE_KEYS.settings, JSON.stringify(settingsValue));
    assert.deepEqual(await settingsStorage.getItem(STORAGE_KEYS.settings), settingsValue);

    const delayed = nativeStore.deferRead(STORAGE_KEYS.accounts);
    const older = Promise.resolve(storage.getItem(STORAGE_KEYS.accounts));
    assert.deepEqual(await storage.getItem(STORAGE_KEYS.accounts), backupValue);
    nativeStore.failRead(delayed);
    await assert.rejects(older, /Older read failed/);
    assert.equal(isStorageHydrated(), true);
    const changed = { state: { accounts: [] as Account[] }, version: 1 };
    await storage.setItem(STORAGE_KEYS.accounts, changed);
    await flushStorage();
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.accounts), JSON.stringify(changed));

    const countBeforeReplacement = nativeStore.writes.length;
    let published = false;
    const replace = () => restoreStorage([[STORAGE_KEYS.accounts, backupValue], [STORAGE_KEYS.settings, settingsValue]], [], () => {
      published = true;
      void storage.setItem(STORAGE_KEYS.accounts, { ...backupValue, state: { ...backupValue.state } });
      void settingsStorage.setItem(STORAGE_KEYS.settings, { ...settingsValue, state: { ...settingsValue.state } });
    });
    nativeStore.failNextWrite();
    await assert.rejects(replace(), /Storage is full/);
    assert.equal(published, false);
    assert.equal(nativeStore.disk.get(STORAGE_KEYS.accounts), JSON.stringify(changed));
    await storage.setItem(STORAGE_KEYS.accounts, changed);
    await replace();
    await flushStorage();
    assert.equal(published, true);
    assert.equal(nativeStore.writes.length, countBeforeReplacement + 1);
    assert.deepEqual(nativeStore.writes.at(-1)?.map(([key]) => key), [STORAGE_KEYS.accounts, STORAGE_KEYS.settings]);
    await assert.rejects(async () => storage.getItem('unavailable'), /Storage is unavailable/);
    assert.equal(isStorageHydrated(), false);
  } finally {
    loader.deregister();
  }
});

test('failed snapshot publication retains the last daily backup and the pre-operation copy', {
  skip: typeof nodeModule.registerHooks !== 'function' && 'Native module mocking requires Node 22.15 or later.',
}, async () => {
  const fileModule = `data:text/javascript,${encodeURIComponent(`
    export const files = new Map();
    export let rejectRename = false;
    export let version = 0;
    export function advance(fail = false) { version += 1; rejectRename = fail; }
    export const Paths = { document: 'test' };
    export class Directory {
      exists = true;
      create() {}
      list() { return [...files.keys()].map((name) => new File(this, name)); }
    }
    export class File {
      constructor(dir, name) { this.name = this.uri = name; }
      get exists() { return files.has(this.name); }
      create() { files.set(this.name, ''); }
      async write(value) { files.set(this.name, value); }
      async text() { return files.get(this.name); }
      get modificationTime() { throw new Error('File metadata unavailable'); }
      delete() { files.delete(this.name); }
    }
    export async function moveAsync({ from, to }) {
      if (rejectRename) throw new Error('Rename failed');
      if (files.has(to)) throw new Error('Snapshot destination must be new');
      files.set(to, files.get(from));
      files.delete(from);
    }
    export function buildBackup() {
      return { accounts: [{ version }], transactions: [], subscriptions: [], loans: [] };
    }
    let nextId = 0;
    export function newId() { return String(++nextId); }
    export function isStorageHydrated() { return true; }
    const noopStore = { subscribe() { return () => {}; } };
    let appListener;
    let fxListener;
    export const AppState = {
      addEventListener(_, listener) {
        appListener = listener;
        return { remove() { appListener = undefined; } };
      },
    };
    export function background() { appListener?.('background'); }
    export function emitFx(next, previous) { fxListener?.(next, previous); }
    export const useAccountsStore = noopStore;
    export const useCategoriesStore = noopStore;
    export const useFxStore = {
      subscribe(listener) {
        fxListener = listener;
        return () => { fxListener = undefined; };
      },
    };
    export const useSettingsStore = noopStore;
    export const useSubscriptionsStore = noopStore;
    export const useTransactionsStore = noopStore;
    export const useLoansStore = noopStore;
  `)}`;
  const nativeFiles: {
    files: Map<string, string>;
    advance: (fail?: boolean) => void;
    background: () => void;
    emitFx: (next: object, previous: object) => void;
  } = await import(fileModule);
  const loader = nodeModule.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (context.parentURL?.endsWith('/autoBackup.ts')) {
        if (specifier === './backupSchema') return nextResolve('./backupSchema.ts', context);
        if (specifier !== 'date-fns') return nextResolve(fileModule, context);
      }
      return nextResolve(specifier, context);
    },
  });
  try {
    const { listAutoBackups, readAutoBackup, readAutoBackupCounts, startAutoBackup, writeAutoBackup, writePreOperationBackup } = await import('../autoBackup.ts');
    const legacyName = 'auto-2020-10-01.json';
    const futureStamp = Date.now() + 1_000_000;
    const skewedName = `pre-delete-${futureStamp}-old.json`;
    nativeFiles.files.set(legacyName, JSON.stringify(valid));
    nativeFiles.files.set(skewedName, JSON.stringify(valid));
    const legacy = listAutoBackups().find((entry) => entry.file.name === legacyName);
    assert.ok(legacy);
    assert.equal(legacy.kind, 'daily');
    const summary = await readAutoBackup(legacy);
    assert.ok('backup' in summary);
    assert.deepEqual(summary.backup.transactions, [transaction]);
    // Older snapshots carry no counts in their name, so they are read from the file.
    assert.equal(legacy.counts, undefined);
    assert.deepEqual(await readAutoBackupCounts(legacy), { transactions: 1, cards: 1 });

    await writeAutoBackup();
    await writePreOperationBackup('delete');
    const before = [...nativeFiles.files];
    const daily = listAutoBackups().find((entry) => entry.kind === 'daily');
    assert.ok(daily && daily.date.getTime() > futureStamp);
    assert.deepEqual(listAutoBackups().map((entry) => entry.kind).sort(), ['daily', 'daily', 'delete', 'delete']);
    // New snapshots record what they hold in their name (mock backup: 1 card, no transactions).
    assert.match(daily.file.name, /-t0-c1\.json$/);
    assert.deepEqual(daily.counts, { transactions: 0, cards: 1 });
    assert.deepEqual(await readAutoBackupCounts(daily), { transactions: 0, cards: 1 });
    const preDelete = listAutoBackups().find((entry) => entry.kind === 'delete' && entry.file.name !== skewedName);
    assert.deepEqual(preDelete?.counts, { transactions: 0, cards: 1 });

    nativeFiles.advance(true);
    await writeAutoBackup();
    await assert.rejects(writePreOperationBackup('restore'), /Rename failed/);
    assert.deepEqual([...nativeFiles.files], before);

    nativeFiles.advance();
    await writeAutoBackup();
    const after = [...nativeFiles.files];
    assert.equal(after.length, 4);
    assert.equal(nativeFiles.files.has(daily.file.name), false);
    assert.ok(nativeFiles.files.has(legacyName));
    assert.deepEqual(after.filter(([name]) => name.startsWith('pre-')), before.filter(([name]) => name.startsWith('pre-')));

    const stop = startAutoBackup();
    try {
      const fx = { manual: {}, markups: {}, market: {}, refreshing: false };
      nativeFiles.emitFx({ ...fx, market: { USD: 58 }, refreshing: true }, fx);
      nativeFiles.background();
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.deepEqual([...nativeFiles.files], after);

      nativeFiles.emitFx({ ...fx, manual: { 'USD:PHP': 57 } }, fx);
      nativeFiles.background();
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert.notDeepEqual([...nativeFiles.files], after);
    } finally {
      stop();
    }
  } finally {
    loader.deregister();
  }
});
