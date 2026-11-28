/**
 * When to remind the user to export a backup off the device. Pure, so the bell and the phone
 * notification share one rule.
 */
import { addDays, setHours, startOfDay } from 'date-fns';

/** Remind once there is data worth protecting and no recent off-device backup. */
export const BACKUP_MIN_TRANSACTIONS = 5;
export const BACKUP_STALE_DAYS = 14;
export const BACKUP_SNOOZE_DAYS = 7;

/**
 * The moment the backup reminder starts, or null while there are too few transactions.
 * Never exported: from when the 5th transaction was added. Otherwise 14 calendar days after
 * the last export. A snooze pushes it back.
 */
export function backupDueFrom(
  lastExportAt: string | null,
  snoozedUntil: string | null,
  transactionCreatedAt: readonly string[],
): Date | null {
  if (transactionCreatedAt.length < BACKUP_MIN_TRANSACTIONS) return null;
  let from: Date;
  if (lastExportAt) {
    from = addDays(startOfDay(new Date(lastExportAt)), BACKUP_STALE_DAYS);
  } else {
    const sorted = [...transactionCreatedAt].sort();
    from = new Date(sorted[BACKUP_MIN_TRANSACTIONS - 1]!);
  }
  if (snoozedUntil) {
    const snooze = new Date(snoozedUntil);
    if (snooze > from) from = snooze;
  }
  return from;
}

/** First `hour`:00 at or after `from`: when the phone notification for it goes off. */
export function backupNotifyAt(from: Date, hour: number): Date {
  const sameDay = setHours(startOfDay(from), hour);
  return sameDay >= from ? sameDay : addDays(sameDay, 1);
}
