import { useEffect, useState } from 'react';
import { format, isToday, isYesterday } from 'date-fns';
import { backupEntryLabel, readAutoBackupCounts, type AutoBackupEntry, type SnapshotCounts } from '../../lib/autoBackup';
import { Icon } from '../ui/Icon';
import type { SheetOption } from '../ui/OptionSheet';

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

const dayName = (date: Date) => (isToday(date) ? 'Today' : isYesterday(date) ? 'Yesterday' : format(date, 'EEEE, MMM d'));

/**
 * What each restore point holds. Newer snapshots carry it in their name; older ones are read
 * one at a time in the background and fill in as they load.
 */
export function useRestorePointCounts(entries: readonly AutoBackupEntry[]): (entry: AutoBackupEntry) => SnapshotCounts | null | undefined {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, SnapshotCounts | null>>(new Map());
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const entry of entries) {
        if (entry.counts || cancelled) continue;
        const counts = await readAutoBackupCounts(entry);
        if (cancelled) return;
        setLoaded((prev) => new Map(prev).set(entry.file.uri, counts));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [entries]);
  return (entry) => entry.counts ?? loaded.get(entry.file.uri);
}

/**
 * Restore sheet options grouped into "Daily backups" and "Before changes", newest first within
 * each. Option values are indexes into `entries`.
 */
export function restorePointOptions(
  entries: readonly AutoBackupEntry[],
  countsOf: (entry: AutoBackupEntry) => SnapshotCounts | null | undefined,
  iconColor: string,
): SheetOption<number>[] {
  const describe = (entry: AutoBackupEntry, when: string) => {
    const counts = countsOf(entry);
    const holds = counts === undefined ? 'Reading…' : counts === null ? null : `${plural(counts.transactions, 'transaction')} · ${plural(counts.cards, 'card')}`;
    return holds ? `${when} · ${holds}` : when;
  };
  const indexed = entries.map((entry, index) => ({ entry, index }));
  const daily = indexed.filter(({ entry }) => entry.kind === 'daily');
  const before = indexed.filter(({ entry }) => entry.kind !== 'daily');
  return [
    ...daily.map(({ entry, index }) => ({
      value: index,
      group: 'Daily backups',
      label: dayName(entry.date),
      description: describe(entry, `Saved ${format(entry.date, 'h:mm a')}`),
      left: <Icon name="calendar-outline" size={22} color={iconColor} />,
    })),
    ...before.map(({ entry, index }) => ({
      value: index,
      group: 'Before changes',
      label: backupEntryLabel(entry),
      description: describe(entry, `${dayName(entry.date)}, ${format(entry.date, 'h:mm a')}`),
      left: <Icon name="arrow-undo-outline" size={22} color={iconColor} />,
    })),
  ];
}
