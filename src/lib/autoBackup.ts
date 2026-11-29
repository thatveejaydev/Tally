/**
 * Automatic on-device snapshots: one JSON file per day in the app's documents folder,
 * keeping the last KEEP_DAYS days. Protects against accidental deletes, a bad import,
 * "Reset all data" or a corrupted store. It does NOT survive uninstalling the app;
 * exporting a backup off the device covers that.
 */
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { format, parse } from 'date-fns';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { buildBackup, validateBackup, type BackupSummary } from './export';

const KEEP_DAYS = 7;
const DEBOUNCE_MS = 4000;
const PREFIX = 'auto-';
const DATE_FMT = 'yyyy-MM-dd';

function backupDir(): Directory {
  return new Directory(Paths.document, 'auto-backups');
}

function todayFileName(): string {
  return `${PREFIX}${format(new Date(), DATE_FMT)}.json`;
}

/** True when today's snapshot is already on disk. */
function hasTodaySnapshot(): boolean {
  try {
    return new File(backupDir(), todayFileName()).exists;
  } catch {
    return false;
  }
}

export interface AutoBackupEntry {
  /** Day the snapshot was taken. */
  date: Date;
  file: File;
}

/** Snapshots on this device, newest first. */
export function listAutoBackups(): AutoBackupEntry[] {
  try {
    const dir = backupDir();
    if (!dir.exists) return [];
    return dir
      .list()
      .filter((f): f is File => f instanceof File && f.name.startsWith(PREFIX) && f.name.endsWith('.json'))
      .map((file) => ({ file, date: parse(file.name.slice(PREFIX.length, -'.json'.length), DATE_FMT, new Date()) }))
      .filter((e) => !Number.isNaN(e.date.getTime()))
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  } catch {
    return [];
  }
}

/** Writes (or overwrites) today's snapshot and prunes old ones. Best effort, never throws. */
export async function writeAutoBackup(): Promise<void> {
  const backup = buildBackup();
  // Never replace a good snapshot with an empty store (after a reset or a failed load).
  if (backup.accounts.length === 0 && backup.transactions.length === 0 && backup.subscriptions.length === 0) return;
  try {
    const dir = backupDir();
    dir.create({ idempotent: true, intermediates: true });
    const file = new File(dir, todayFileName());
    file.create({ overwrite: true });
    await file.write(JSON.stringify(backup));
    for (const old of listAutoBackups().slice(KEEP_DAYS)) old.file.delete();
  } catch {
    // Storage full or unavailable: skip this snapshot.
  }
}

/** Reads and validates a snapshot so it can be restored with applyBackup(). */
export async function readAutoBackup(entry: AutoBackupEntry): Promise<BackupSummary | { error: string }> {
  try {
    return validateBackup(JSON.parse(await entry.file.text()));
  } catch {
    return { error: 'This auto-backup could not be read.' };
  }
}

/**
 * Starts taking snapshots: shortly after data changes, and right away when the app
 * goes to the background. Call once after the stores have hydrated. Returns a stop function.
 */
export function startAutoBackup(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    void writeAutoBackup();
  };
  const schedule = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, DEBOUNCE_MS);
  };

  const unsubs = [
    useAccountsStore.subscribe(schedule),
    useTransactionsStore.subscribe(schedule),
    useCategoriesStore.subscribe(schedule),
    useSubscriptionsStore.subscribe(schedule),
  ];
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active' && timer) flush();
  });
  // Make sure today has a snapshot. Later changes reschedule above, so a launch with today's
  // file already saved skips serializing and rewriting everything.
  if (!hasTodaySnapshot()) schedule();

  return () => {
    unsubs.forEach((u) => u());
    appState.remove();
    if (timer) clearTimeout(timer);
  };
}
