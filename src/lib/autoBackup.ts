/**
 * Automatic on-device snapshots: one JSON file per day in the app's documents folder,
 * keeping the last KEEP_DAYS days. Protects against accidental deletes, a bad import,
 * "Reset all data" or a corrupted store. It does NOT survive uninstalling the app;
 * exporting a backup off the device covers that.
 */
import { AppState } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { moveAsync } from 'expo-file-system/legacy';
import { format, parse } from 'date-fns';
import { useAccountsStore } from '../store/accountsStore';
import { useCategoriesStore } from '../store/categoriesStore';
import { useFxStore } from '../store/fxStore';
import { useLoansStore } from '../store/loansStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { buildBackup } from './backupSnapshot';
import { validateBackup, type BackupSummary } from './backupSchema';
import { newId } from './id';
import { isStorageHydrated } from './storage';
import type { BackupFile } from '../types/models';

const KEEP_DAYS = 7;
const KEEP_PRE_OPERATION = 5;
const DEBOUNCE_MS = 4000;
const DATE_FMT = 'yyyy-MM-dd';
const DAILY_NAME = /^auto-(\d{4}-\d{2}-\d{2})(?:-(\d+)-[\w-]+)?\.json$/;
const PRE_OPERATION_NAME = /^pre-(restore|reset|delete)-(\d+)-[\w-]+\.json$/;
/**
 * Newer snapshots end their name with what they hold, so the restore list can show it without
 * reading every file: `…-<uuid>-t<transactions>-c<cards>.json`. Still matches the patterns above,
 * so older app versions keep seeing these files.
 */
const COUNTS_SUFFIX = /-t(\d+)-c(\d+)\.json$/;
type Operation = 'restore' | 'reset' | 'delete';
let lastStamp: number | undefined;

function snapshotStamp(now: number): number {
  // Start above the last saved generation even if the device clock changed since then.
  lastStamp ??= scanBackups().reduce((latest, entry) => Math.max(latest, entry.date.getTime()), 0);
  lastStamp = Math.max(now, lastStamp + 1);
  return lastStamp;
}

function backupDir(): Directory {
  return new Directory(Paths.document, 'auto-backups');
}

export interface SnapshotCounts {
  transactions: number;
  cards: number;
}

export interface AutoBackupEntry {
  kind: 'daily' | Operation;
  date: Date;
  file: File;
  /** From the file name; missing on snapshots saved by older versions (see readAutoBackupCounts). */
  counts?: SnapshotCounts;
}

const countsSuffix = (backup: BackupFile) => `-t${backup.transactions.length}-c${backup.accounts.length}`;

interface ScannedBackupEntry extends AutoBackupEntry {
  name: string;
  day?: string;
}

export function backupEntryLabel(entry: AutoBackupEntry): string {
  switch (entry.kind) {
    case 'restore': return 'Before restoring data';
    case 'reset': return 'Before resetting data';
    case 'delete': return 'Before deleting a card or pocket';
    case 'daily': return 'Daily auto-backup';
  }
}

function scanBackups(): ScannedBackupEntry[] {
  try {
    const dir = backupDir();
    if (!dir.exists) return [];
    return dir
      .list()
      .flatMap((file): ScannedBackupEntry[] => {
        if (!(file instanceof File)) return [];
        try {
          const name = file.name;
          const pre = PRE_OPERATION_NAME.exec(name);
          const daily = DAILY_NAME.exec(name);
          if (!pre && !daily) return [];
          const day = daily?.[1];
          let stamp = pre?.[2] ?? daily?.[2];
          if (stamp === undefined) {
            try {
              const modified = file.modificationTime;
              if (modified && Number.isFinite(modified)) stamp = String(modified);
            } catch {
              // Legacy files also encode the day in their name.
            }
          }
          const date = stamp === undefined ? parse(day ?? '', DATE_FMT, new Date()) : new Date(Number(stamp));
          if (!Number.isFinite(date.getTime())) return [];
          const c = COUNTS_SUFFIX.exec(name);
          const counts = c ? { transactions: Number(c[1]), cards: Number(c[2]) } : undefined;
          return [{ file, date, name, day, counts, kind: pre ? (pre[1] as Operation) : 'daily' }];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.date.getTime() - a.date.getTime());
  } catch {
    return [];
  }
}

function splitBackups() {
  const daily = new Map<string, ScannedBackupEntry>();
  const preOperation: ScannedBackupEntry[] = [];
  const superseded: ScannedBackupEntry[] = [];
  for (const entry of scanBackups()) {
    if (!entry.day) {
      preOperation.push(entry);
      continue;
    }
    if (daily.has(entry.day)) superseded.push(entry);
    else daily.set(entry.day, entry);
  }
  return { daily, preOperation, superseded };
}

/** Snapshots on this device, newest first, including rollback points for destructive actions. */
export function listAutoBackups(): AutoBackupEntry[] {
  const { daily, preOperation } = splitBackups();
  return [...daily.values(), ...preOperation].sort((a, b) => b.date.getTime() - a.date.getTime());
}

async function publishSnapshot(backup: BackupFile, name: string): Promise<void> {
  const dir = backupDir();
  dir.create({ idempotent: true, intermediates: true });
  const tempName = `.${name}.tmp`;
  const temp = new File(dir, tempName);
  temp.create();
  try {
    await temp.write(JSON.stringify(backup));
    // Expo's overwrite move deletes the destination first. Publish to a new name so the
    // previous snapshot survives a failed write, rename, or process exit.
    // Legacy move uses a native rename for file URIs even before Android API 26.
    await moveAsync({ from: temp.uri, to: new File(dir, name).uri });
  } finally {
    const leftover = new File(dir, tempName);
    try {
      if (leftover.exists) leftover.delete();
    } catch {
      // An unpublished temp file is invisible to restore.
    }
  }
}

function pruneBackups(keepName: string): void {
  const { daily, preOperation, superseded } = splitBackups();
  for (const entry of [...superseded, ...[...daily.values()].slice(KEEP_DAYS), ...preOperation.slice(KEEP_PRE_OPERATION)]) {
    if (entry.name === keepName) continue;
    try {
      entry.file.delete();
    } catch {
      // The snapshot is already published. Retry cleanup on the next write.
    }
  }
}

/** Destructive actions wait for this rollback point before replacing live data. */
export async function writePreOperationBackup(operation: Operation): Promise<void> {
  if (!isStorageHydrated()) throw new Error('Tally has not loaded all saved data.');
  const backup = buildBackup();
  const name = `pre-${operation}-${snapshotStamp(Date.now())}-${newId()}${countsSuffix(backup)}.json`;
  await publishSnapshot(backup, name);
  pruneBackups(name);
}

/** Writes (or overwrites) today's snapshot and prunes old ones. Best effort, never throws. */
export async function writeAutoBackup(): Promise<void> {
  if (!isStorageHydrated()) return;
  const backup = buildBackup();
  // Never replace a good snapshot with an empty store (after a reset or a failed load).
  if (backup.accounts.length === 0 && backup.transactions.length === 0 && backup.subscriptions.length === 0 && backup.loans.length === 0) return;
  try {
    const now = new Date();
    const name = `auto-${format(now, DATE_FMT)}-${snapshotStamp(now.getTime())}-${newId()}${countsSuffix(backup)}.json`;
    await publishSnapshot(backup, name);
    pruneBackups(name);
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

/** Snapshot files never change once published, so counts read from one are kept for the session. */
const countsCache = new Map<string, SnapshotCounts | null>();

/**
 * What a snapshot holds: from its name, or (for snapshots saved by older versions) by reading it.
 * Null when the file can't be read.
 */
export async function readAutoBackupCounts(entry: AutoBackupEntry): Promise<SnapshotCounts | null> {
  if (entry.counts) return entry.counts;
  const key = entry.file.uri;
  if (countsCache.has(key)) return countsCache.get(key) ?? null;
  let counts: SnapshotCounts | null = null;
  try {
    const data: unknown = JSON.parse(await entry.file.text());
    const { transactions, accounts } = (data ?? {}) as { transactions?: unknown; accounts?: unknown };
    if (Array.isArray(transactions) && Array.isArray(accounts)) counts = { transactions: transactions.length, cards: accounts.length };
  } catch {
    // Unreadable: the list just leaves the counts out.
  }
  countsCache.set(key, counts);
  return counts;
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
    useSettingsStore.subscribe(schedule),
    useSubscriptionsStore.subscribe(schedule),
    useLoansStore.subscribe(schedule),
    useFxStore.subscribe((state, previous) => {
      if (state.manual !== previous.manual || state.markups !== previous.markups) schedule();
    }),
  ];
  const appState = AppState.addEventListener('change', (state) => {
    if (state !== 'active' && timer) flush();
  });
  // Make sure today has a snapshot. Later changes reschedule above, so a launch with today's
  // file already saved skips serializing and rewriting everything.
  if (!splitBackups().daily.has(format(new Date(), DATE_FMT))) schedule();

  return () => {
    unsubs.forEach((u) => u());
    appState.remove();
    if (timer) clearTimeout(timer);
  };
}
