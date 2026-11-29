import { Alert, Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { format } from 'date-fns';
import { cleanCategory, DEFAULT_CATEGORIES } from '../constants/categories';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useBackupStore } from '../store/backupStore';
import { DEFAULT_SETTINGS, getSettingsSnapshot, useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import { accountLabel, sanitizePocketLinks } from './pockets';
import type { Account, AccountKind, BackupFile, BillingCycle, Category, Settings, Subscription, Transaction } from '../types/models';
import { centavosToInput } from './money';
import { migrateSubscription } from './subscriptions';

// ───────────────────────── Build ─────────────────────────

export function buildBackup(): BackupFile {
  return {
    app: 'tally',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    accounts: useAccountsStore.getState().accounts,
    transactions: useTransactionsStore.getState().transactions,
    categories: useCategoriesStore.getState().categories,
    subscriptions: useSubscriptionsStore.getState().subscriptions,
    settings: getSettingsSnapshot(),
  };
}

function csvCell(v: string): string {
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function buildTransactionsCSV(): string {
  const allAccounts = useAccountsStore.getState().accounts;
  const accounts = new Map(allAccounts.map((a) => [a.id, accountLabel(a, allAccounts)]));
  const categories = new Map(useCategoriesStore.getState().categories.map((c) => [c.id, c.name]));
  const currency = useSettingsStore.getState().currency;
  const subscriptions = new Map(useSubscriptionsStore.getState().subscriptions.map((s) => [s.id, s.name]));
  const header = ['Date', 'Time', 'Type', 'Amount', 'Currency', 'Account', 'To Account', 'Transfer Fee', 'Category', 'Note', 'Subscription'];
  const rows = [...useTransactionsStore.getState().transactions]
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : a.createdAt < b.createdAt ? 1 : -1))
    .map((t) => {
      const d = new Date(t.date);
      return [
        format(d, 'yyyy-MM-dd'),
        format(d, 'HH:mm'),
        t.type,
        centavosToInput(t.amount),
        currency,
        accounts.get(t.accountId) ?? '',
        t.toAccountId ? (accounts.get(t.toAccountId) ?? '') : '',
        t.type === 'transfer' ? centavosToInput(t.transferFee ?? 0) : '',
        t.categoryId ? (categories.get(t.categoryId) ?? '') : t.type === 'transfer' ? 'Transfer' : '',
        t.note ?? '',
        t.subscriptionId ? (subscriptions.get(t.subscriptionId) ?? '') : '',
      ]
        .map(csvCell)
        .join(',');
    });
  // BOM so Excel opens UTF-8 (₱) correctly.
  return `﻿${[header.join(','), ...rows].join('\r\n')}`;
}

// ───────────────────────── Export (save / share) ─────────────────────────

/** 'save' writes into a folder the user picks (Android); 'share' opens the share sheet (Drive, email…). */
export type ExportDestination = 'save' | 'share';
export type ExportResult = 'done' | 'cancelled';

interface ExportFile {
  filename: string;
  content: string;
  mimeType: string;
  UTI: string;
}

/** Leaving the app for a system picker/sheet must not trigger App Lock on return. */
async function withLockSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  useUIStore.getState().setLockSuppressed(true);
  try {
    return await fn();
  } finally {
    // Give the app a moment to come back to the foreground before re-enabling lock.
    setTimeout(() => useUIStore.getState().setLockSuppressed(false), 1500);
  }
}

async function shareFile(f: ExportFile): Promise<ExportResult> {
  const file = new File(Paths.cache, f.filename);
  if (file.exists) file.delete();
  file.create();
  await file.write(f.content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  await withLockSuppressed(() => Sharing.shareAsync(file.uri, { mimeType: f.mimeType, UTI: f.UTI, dialogTitle: f.filename }));
  return 'done';
}

/** Android: the system folder picker (e.g. Downloads, Documents), then writes the file there. */
async function saveToDevice(f: ExportFile): Promise<ExportResult> {
  let dir: Directory;
  try {
    dir = await withLockSuppressed(() => Directory.pickDirectoryAsync());
  } catch {
    return 'cancelled'; // picker dismissed
  }
  const file = dir.createFile(f.filename, f.mimeType);
  await file.write(f.content);
  return 'done';
}

function exportTo(destination: ExportDestination, f: ExportFile): Promise<ExportResult> {
  return destination === 'save' ? saveToDevice(f) : shareFile(f);
}

/**
 * Asks where to export. Android's share sheet has no "save to device" option, so Android
 * offers both; iOS's share sheet already has "Save to Files", so it goes straight to sharing.
 * Returns null if the user cancels.
 */
export function askExportDestination(title: string): Promise<ExportDestination | null> {
  if (Platform.OS !== 'android') return Promise.resolve('share');
  return new Promise((resolve) => {
    Alert.alert(
      title,
      'Save the file to a folder on this phone, or share it to Drive, email or another app.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Share…', onPress: () => resolve('share') },
        { text: 'Save to device', onPress: () => resolve('save') },
      ],
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

export async function exportJSONBackup(destination: ExportDestination): Promise<ExportResult> {
  const stamp = format(new Date(), 'yyyy-MM-dd-HHmm');
  const result = await exportTo(destination, {
    filename: `tally-backup-${stamp}.json`,
    content: JSON.stringify(buildBackup(), null, 2),
    mimeType: 'application/json',
    UTI: 'public.json',
  });
  if (result === 'done') useBackupStore.getState().markExported();
  return result;
}

export async function exportTransactionsCSV(destination: ExportDestination): Promise<ExportResult> {
  const stamp = format(new Date(), 'yyyy-MM-dd');
  return exportTo(destination, {
    filename: `tally-transactions-${stamp}.csv`,
    content: buildTransactionsCSV(),
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
  });
}

// ───────────────────────── Validate ─────────────────────────

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const optStr = (v: unknown) => v === undefined || isStr(v);
const isDateString = (v: unknown): v is string => isStr(v) && Number.isFinite(Date.parse(v));
const KINDS: AccountKind[] = ['bank', 'ewallet', 'cash', 'credit', 'savings'];

function validAccount(v: unknown): v is Account {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.providerId) &&
    isStr(v.name) &&
    isStr(v.kind) &&
    KINDS.includes(v.kind as AccountKind) &&
    isInt(v.startingBalance) &&
    optStr(v.last4) &&
    isStr(v.currency) &&
    typeof v.order === 'number' &&
    typeof v.archived === 'boolean' &&
    isStr(v.createdAt) &&
    optStr(v.customProviderName) &&
    (v.customGradient === undefined ||
      (Array.isArray(v.customGradient) && v.customGradient.length === 2 && v.customGradient.every(isStr))) &&
    optStr(v.customPattern) &&
    optStr(v.parentId) &&
    optStr(v.mainPocketName) &&
    (v.pocketsEnabled === undefined || typeof v.pocketsEnabled === 'boolean') &&
    (v.spendable === undefined || typeof v.spendable === 'boolean') &&
    (v.interest === undefined ||
      (isObj(v.interest) &&
        typeof v.interest.rate === 'number' &&
        v.interest.rate >= 0 &&
        isStr(v.interest.since) &&
        optStr(v.interest.postedThrough) && // older versions; ignored
        optStr(v.interest.checkedAt)))
  );
}

function validTransaction(v: unknown): v is Transaction {
  if (!isObj(v)) return false;
  const typeOk = v.type === 'expense' || v.type === 'income' || v.type === 'transfer';
  return (
    typeOk &&
    isStr(v.id) &&
    isInt(v.amount) &&
    v.amount > 0 &&
    isStr(v.accountId) &&
    optStr(v.toAccountId) &&
    (v.transferFee === undefined || (isInt(v.transferFee) && v.transferFee >= 0)) &&
    optStr(v.categoryId) &&
    isStr(v.date) &&
    !Number.isNaN(Date.parse(v.date)) &&
    optStr(v.note) &&
    optStr(v.subscriptionId) &&
    (v.subscriptionChargeDate === undefined ||
      (v.type === 'expense' && isStr(v.subscriptionId) && isDateString(v.subscriptionChargeDate))) &&
    (v.subscriptionPrice === undefined || (isInt(v.subscriptionPrice) && v.subscriptionPrice >= 0)) &&
    optStr(v.interestMonth) &&
    (v.estimated === undefined || typeof v.estimated === 'boolean') && // older versions; cleared on import
    isStr(v.createdAt) &&
    isStr(v.updatedAt) &&
    (v.type !== 'transfer' || (isStr(v.toAccountId) && v.toAccountId !== v.accountId))
  );
}

function validCategory(v: unknown): v is Category {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.name) &&
    (v.type === 'expense' || v.type === 'income') &&
    isStr(v.icon) &&
    isStr(v.color)
  );
}

const CYCLES: BillingCycle[] = ['weekly', 'monthly', 'quarterly', 'yearly'];
const LEADS = [0, 1, 3, 7];

function validSubscription(v: unknown): v is Subscription {
  return (
    isObj(v) &&
    isStr(v.id) &&
    isStr(v.name) &&
    isInt(v.amount) &&
    v.amount >= 0 &&
    optStr(v.currency) &&
    (v.homeRate === undefined || (typeof v.homeRate === 'number' && Number.isFinite(v.homeRate) && v.homeRate > 0)) &&
    isStr(v.accountId) &&
    isStr(v.categoryId) &&
    CYCLES.includes(v.cycle as BillingCycle) &&
    isInt(v.interval) &&
    v.interval >= 1 &&
    isStr(v.anchorDate) &&
    !Number.isNaN(Date.parse(v.anchorDate)) &&
    isInt(v.nextIndex) &&
    v.nextIndex >= 0 &&
    (v.reopenedChargeDates === undefined ||
      (Array.isArray(v.reopenedChargeDates) &&
        v.reopenedChargeDates.every((date, i, dates) => isDateString(date) && (i === 0 || Date.parse(dates[i - 1]) < Date.parse(date))))) &&
    // 'paused' / 'cancelled' come from older backups; migrateSubscription maps them to 'stopped'.
    (v.status === 'active' || v.status === 'stopped' || v.status === 'paused' || v.status === 'cancelled') &&
    typeof v.remindersEnabled === 'boolean' &&
    LEADS.includes(v.remindDaysBefore as number) &&
    optStr(v.trialEndsAt) &&
    optStr(v.email) &&
    optStr(v.plan) &&
    optStr(v.note) &&
    isStr(v.createdAt) &&
    isStr(v.updatedAt)
  );
}

export interface BackupSummary {
  backup: BackupFile;
  counts: { accounts: number; transactions: number; categories: number; subscriptions: number };
}

/** Validates parsed JSON. Returns the backup or a human-readable error. */
export function validateBackup(data: unknown): BackupSummary | { error: string } {
  if (!isObj(data)) return { error: 'This file is not a Tally backup.' };
  if (data.app !== 'tally') return { error: 'This file is not a Tally backup.' };
  if (data.schemaVersion !== 1 && data.schemaVersion !== 2) {
    return { error: `Unsupported backup version (${String(data.schemaVersion)}). Update Tally and try again.` };
  }
  const { accounts, transactions, categories, settings } = data;
  // Version 1 backups predate subscriptions.
  const subscriptions = data.schemaVersion === 1 ? [] : data.subscriptions;
  if (!Array.isArray(accounts) || !Array.isArray(transactions) || !Array.isArray(categories) || !Array.isArray(subscriptions)) {
    return { error: 'The backup is missing data.' };
  }
  const badAccount = accounts.findIndex((a) => !validAccount(a));
  if (badAccount !== -1) return { error: `Card #${badAccount + 1} in the backup is invalid.` };
  const badTx = transactions.findIndex((t) => !validTransaction(t));
  if (badTx !== -1) return { error: `Transaction #${badTx + 1} in the backup is invalid.` };
  const badCat = categories.findIndex((c) => !validCategory(c));
  if (badCat !== -1) return { error: `Category #${badCat + 1} in the backup is invalid.` };
  const badSub = subscriptions.findIndex((s) => !validSubscription(s));
  if (badSub !== -1) return { error: `Subscription #${badSub + 1} in the backup is invalid.` };

  const accountIds = new Set((accounts as Account[]).map((a) => a.id));
  const orphan = (transactions as Transaction[]).find(
    (t) => !accountIds.has(t.accountId) || (t.toAccountId !== undefined && !accountIds.has(t.toAccountId)),
  );
  if (orphan) return { error: 'The backup has transactions that point to missing cards.' };

  const mergedSettings: Settings = { ...DEFAULT_SETTINGS, ...(isObj(settings) ? (settings as Partial<Settings>) : {}) };
  // Restored exactly as saved: deleted starter categories stay deleted.
  const cats = (categories as Category[]).map(cleanCategory);

  return {
    backup: {
      app: 'tally',
      schemaVersion: 2,
      exportedAt: isStr(data.exportedAt) ? data.exportedAt : new Date().toISOString(),
      accounts: sanitizePocketLinks(accounts as Account[]),
      transactions: transactions as Transaction[],
      categories: cats,
      subscriptions: (subscriptions as Subscription[]).map(migrateSubscription),
      settings: mergedSettings,
    },
    counts: {
      accounts: accounts.length,
      transactions: transactions.length,
      categories: cats.length,
      subscriptions: subscriptions.length,
    },
  };
}

/** Reads a picked document as text, falling back to the legacy reader if the new API refuses it. */
async function readPickedText(uri: string): Promise<string> {
  try {
    return await new File(uri).text();
  } catch (first) {
    try {
      return await readAsStringAsync(uri);
    } catch {
      throw first;
    }
  }
}

/** Opens the document picker and validates the chosen JSON. `null` = user cancelled. */
export async function pickBackup(): Promise<BackupSummary | { error: string } | null> {
  const ui = useUIStore.getState();
  ui.setLockSuppressed(true);
  try {
    const result = await DocumentPicker.getDocumentAsync({
      type: ['application/json', 'text/plain', '*/*'],
      // Android: read straight from the document provider. Reading the cached copy can fail the
      // file system's path permission check ("Missing 'READ' permission"). iOS needs the copy.
      copyToCacheDirectory: Platform.OS !== 'android',
      multiple: false,
    });
    if (result.canceled) return null;
    const asset = result.assets[0];
    if (!asset) return null;
    const text = await readPickedText(asset.uri);
    let parsed: unknown;
    try {
      parsed = JSON.parse(text.replace(/^﻿/, ''));
    } catch {
      return { error: 'The file is not valid JSON.' };
    }
    return validateBackup(parsed);
  } finally {
    setTimeout(() => useUIStore.getState().setLockSuppressed(false), 1500);
  }
}

// ───────────────────────── Apply / reset ─────────────────────────

/** Overwrites ALL local data with the backup. */
export function applyBackup(backup: BackupFile): void {
  // Keep this device's security choices; a backup shouldn't silently disable App Lock.
  const current = getSettingsSnapshot();
  useAccountsStore.getState().replaceAll(backup.accounts);
  useTransactionsStore.getState().replaceAll(backup.transactions);
  useCategoriesStore.getState().replaceAll(backup.categories);
  useSubscriptionsStore.getState().replaceAll(backup.subscriptions);
  useSettingsStore.getState().replaceAll({
    ...backup.settings,
    appLockEnabled: current.appLockEnabled,
    lockOnBackground: current.lockOnBackground,
  });
  useUIStore.getState().setFocusedAccountId(null);
}

export function resetAllData(): void {
  useAccountsStore.getState().replaceAll([]);
  useTransactionsStore.getState().replaceAll([]);
  useCategoriesStore.getState().replaceAll(DEFAULT_CATEGORIES);
  useSubscriptionsStore.getState().replaceAll([]);
  useSettingsStore.getState().replaceAll(DEFAULT_SETTINGS);
  const ui = useUIStore.getState();
  ui.setFocusedAccountId(null);
  ui.setBalancesHidden(false);
}
