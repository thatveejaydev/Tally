import { Alert, Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import { format } from 'date-fns';
import { DEFAULT_CATEGORIES } from '../constants/categories';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useBackupStore } from '../store/backupStore';
import { DEFAULT_SETTINGS, getSettingsSnapshot, useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useLoansStore } from '../store/loansStore';
import { useUIStore } from '../store/uiStore';
import type { BackupFile } from '../types/models';
import { buildTransactionsCSV } from './transactionsCSV';
import { newId } from './id';
import { validateBackup, type BackupSummary } from './backupSchema';

import { buildBackup, prepareBackupReplacement } from './backupSnapshot';
import { writePreOperationBackup } from './autoBackup';
import { withLockSuppressed } from './lockSuppression';
import { restoreStorage } from './storage';

export { validateBackup, type BackupSummary } from './backupSchema';
export { buildBackup } from './backupSnapshot';

/** 'save' writes into a folder the user picks (Android); 'share' opens the share sheet (Drive, email…). */
export type ExportDestination = 'save' | 'share';
export type ExportResult = 'done' | 'cancelled';

interface ExportFile {
  filename: string;
  content: string;
  mimeType: string;
  UTI: string;
}

const EXPORT_CACHE_DIR = 'tally-shared-exports';
const EXPORT_CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const LEGACY_EXPORT_NAME = /^tally-(?:backup-\d{4}-\d{2}-\d{2}-\d{4}\.json|transactions-\d{4}-\d{2}-\d{2}\.csv)$/;

/** Removes shares abandoned by an interrupted session and exports left by older versions. */
export function cleanSharedExportCache(now = Date.now()): void {
  try {
    const dir = new Directory(Paths.cache, EXPORT_CACHE_DIR);
    for (const entry of dir.exists ? dir.list() : []) {
      try {
        const stamp = Number(/^(\d+)-/.exec(entry.name)?.[1]);
        if (entry instanceof Directory && stamp < now - EXPORT_CACHE_MAX_AGE_MS) entry.delete();
      } catch { /* Continue with the next export. */ }
    }
    for (const entry of Paths.cache.list()) {
      try {
        if (!(entry instanceof File) || !LEGACY_EXPORT_NAME.test(entry.name)) continue;
        const modified = entry.modificationTime;
        if (modified !== null && modified < now - EXPORT_CACHE_MAX_AGE_MS) entry.delete();
      } catch { /* Continue with the next export. */ }
    }
  } catch { /* Cleanup should not delay or block opening the app. */ }
}

async function shareFile(f: ExportFile): Promise<ExportResult> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  const dir = new Directory(Paths.cache, EXPORT_CACHE_DIR, `${Date.now()}-${newId()}`);
  dir.create({ intermediates: true });
  try {
    const file = new File(dir, f.filename);
    file.create();
    await file.write(f.content);
    await withLockSuppressed(() => Sharing.shareAsync(file.uri, { mimeType: f.mimeType, UTI: f.UTI, dialogTitle: f.filename }));
    return 'done';
  } finally {
    try { dir.delete(); } catch { /* A later launch removes abandoned share files. */ }
  }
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
    content: buildTransactionsCSV({
      accounts: useAccountsStore.getState().accounts,
      categories: useCategoriesStore.getState().categories,
      subscriptions: useSubscriptionsStore.getState().subscriptions,
      transactions: useTransactionsStore.getState().transactions,
      loans: useLoansStore.getState().loans,
      currency: useSettingsStore.getState().currency,
    }),
    mimeType: 'text/csv',
    UTI: 'public.comma-separated-values-text',
  });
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
  return withLockSuppressed(async () => {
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
  });
}

// ───────────────────────── Apply / reset ─────────────────────────

/** Overwrites ALL local data with the backup. */
export async function applyBackup(backup: BackupFile): Promise<void> {
  await writePreOperationBackup('restore');
  // Keep this device's security choices; a backup shouldn't silently disable App Lock.
  const current = getSettingsSnapshot();
  const { values, publish } = prepareBackupReplacement({
    ...backup,
    settings: { ...backup.settings, appLockEnabled: current.appLockEnabled, lockOnBackground: current.lockOnBackground },
  });
  await restoreStorage(values, [], publish);
  useUIStore.getState().setFocusedAccountId(null);
}

export async function resetAllData(): Promise<void> {
  await writePreOperationBackup('reset');
  const { values, publish } = prepareBackupReplacement({
    accounts: [],
    transactions: [],
    categories: DEFAULT_CATEGORIES,
    subscriptions: [],
    loans: [],
    settings: DEFAULT_SETTINGS,
  }, { clearMarketCache: true, resetBackupMeta: true });
  await restoreStorage(values, [], publish);
  const ui = useUIStore.getState();
  ui.setFocusedAccountId(null);
  ui.setBalancesHidden(false);
}
