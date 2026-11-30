/**
 * Pure reminder reconciliation helpers (no React Native / Expo imports) so they can be unit tested.
 *
 * Instead of cancelling every scheduled notification and recreating the whole schedule on every
 * sync, we diff the planned notifications against what the OS currently holds by identifier:
 * cancelling only IDs absent from the plan, and scheduling missing/changed IDs in place
 * (`scheduleNotificationAsync` with the same identifier replaces the request on Android & iOS).
 */

/** Bounded backoff delays (ms) used to retry failed reconciliation runs. */
export const REMINDER_RETRY_DELAYS_MS = [30_000, 5 * 60_000] as const;

/** Returns the backoff delay for a 0-based retry attempt, or null once retries are exhausted. */
export function nextRetryDelayMs(attempt: number): number | null {
  if (attempt < 0 || attempt >= REMINDER_RETRY_DELAYS_MS.length) return null;
  return REMINDER_RETRY_DELAYS_MS[attempt] ?? null;
}

export interface PlannedNotification {
  id: string;
  fireAt: Date;
  title: string;
  body: string;
  url: string;
  channelId: string;
}

export interface ScheduledSnapshot {
  id: string;
  fireAtMs: number | null;
  title: string | null;
  body: string | null;
  url: string | null;
  channelId: string | null;
}

/** Structural subset of expo-notifications' NotificationRequest so this module stays pure. */
export interface RawScheduledNotification {
  identifier: string;
  content: {
    title?: string | null;
    body?: string | null;
    data?: Record<string, unknown> | null;
  };
  trigger?: unknown;
}

export interface ReconcileDiff {
  /** Notification IDs currently in the OS that are absent from the plan and must be cancelled. */
  toCancel: string[];
  /** Planned notifications that must be scheduled (missing, duplicated, or changed — replaced in place). */
  toSchedule: PlannedNotification[];
}

export interface ReconcileOps {
  cancel: (id: string) => Promise<void>;
  schedule: (item: PlannedNotification) => Promise<void>;
  now: () => number;
}

export interface ReconcileResult {
  cancelled: number;
  scheduled: number;
  skippedPast: number;
  failed: number;
  /** True only when every cancel/schedule succeeded and nothing was skipped as past-due. */
  allSucceeded: boolean;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function extractFireAtMs(trigger: unknown, data: Record<string, unknown> | null): number | null {
  const fromData = data?.fireAt;
  if (typeof fromData === 'number' && Number.isFinite(fromData)) return fromData;

  const t = asRecord(trigger);
  if (!t) return null;
  for (const key of ['value', 'timestamp', 'date'] as const) {
    const raw = t[key];
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    if (raw instanceof Date && Number.isFinite(raw.getTime())) return raw.getTime();
  }
  return null;
}

function extractChannelId(trigger: unknown, data: Record<string, unknown> | null): string | null {
  if (typeof data?.channelId === 'string') return data.channelId;
  const t = asRecord(trigger);
  return typeof t?.channelId === 'string' ? t.channelId : null;
}

/** Normalises an OS-returned scheduled notification into a comparable snapshot. */
export function snapshotFromScheduled(req: RawScheduledNotification): ScheduledSnapshot {
  const data = asRecord(req.content?.data);
  return {
    id: req.identifier,
    fireAtMs: extractFireAtMs(req.trigger, data),
    title: typeof req.content?.title === 'string' ? req.content.title : null,
    body: typeof req.content?.body === 'string' ? req.content.body : null,
    url: typeof data?.url === 'string' ? data.url : null,
    channelId: extractChannelId(req.trigger, data),
  };
}

/** True when an already-scheduled OS notification matches the planned item in time and content. */
export function matchesPlanned(existing: ScheduledSnapshot, target: PlannedNotification): boolean {
  return (
    existing.fireAtMs !== null &&
    existing.fireAtMs === target.fireAt.getTime() &&
    existing.title === target.title &&
    existing.body === target.body &&
    existing.url === target.url &&
    existing.channelId === target.channelId
  );
}

/**
 * True when the OS schedule matches `planned` in exact count, uniqueness (no duplicate IDs),
 * and full content/trigger equality (`matchesPlanned`) for every planned ID.
 */
export function isScheduleSynced(
  planned: readonly PlannedNotification[],
  scheduled: readonly ScheduledSnapshot[],
): boolean {
  const plannedById = new Map<string, PlannedNotification>();
  for (const item of planned) plannedById.set(item.id, item);

  if (scheduled.length !== plannedById.size) return false;

  const seen = new Set<string>();
  for (const existing of scheduled) {
    if (seen.has(existing.id)) return false;
    const target = plannedById.get(existing.id);
    if (!target || !matchesPlanned(existing, target)) return false;
    seen.add(existing.id);
  }

  return seen.size === plannedById.size;
}

/**
 * Computes the minimal cancel/schedule operations to bring `scheduled` in line with `planned`.
 * Only IDs absent from `planned` appear in `toCancel`; changed IDs are scheduled in place
 * without prior cancellation so a failed reschedule never leaves a missing reminder.
 */
export function diffReminders(
  planned: readonly PlannedNotification[],
  scheduled: readonly ScheduledSnapshot[],
): ReconcileDiff {
  const plannedById = new Map<string, PlannedNotification>();
  for (const item of planned) plannedById.set(item.id, item);

  const scheduledCounts = new Map<string, number>();
  const scheduledById = new Map<string, ScheduledSnapshot>();
  for (const item of scheduled) {
    scheduledCounts.set(item.id, (scheduledCounts.get(item.id) ?? 0) + 1);
    scheduledById.set(item.id, item);
  }

  const cancelSet = new Set<string>();
  for (const existing of scheduled) {
    if (!plannedById.has(existing.id)) {
      cancelSet.add(existing.id);
    }
  }

  const toSchedule: PlannedNotification[] = [];
  for (const target of plannedById.values()) {
    const existing = scheduledById.get(target.id);
    const duplicate = (scheduledCounts.get(target.id) ?? 0) > 1;
    if (!existing || duplicate || !matchesPlanned(existing, target)) {
      toSchedule.push(target);
    }
  }

  return { toCancel: [...cancelSet], toSchedule };
}

/**
 * Runs a reconciliation diff item by item. Each cancel and schedule is isolated in try/catch so
 * one OS error never aborts the remaining reminders, and `fireAt > now` is re-checked right
 * before each schedule call.
 */
export async function executeReconcile(
  diff: ReconcileDiff,
  ops: ReconcileOps,
): Promise<ReconcileResult> {
  let cancelled = 0;
  let scheduled = 0;
  let skippedPast = 0;
  let failed = 0;

  for (const id of diff.toCancel) {
    try {
      await ops.cancel(id);
      cancelled += 1;
    } catch {
      failed += 1;
    }
  }

  for (const item of diff.toSchedule) {
    if (item.fireAt.getTime() <= ops.now()) {
      skippedPast += 1;
      continue;
    }
    try {
      await ops.schedule(item);
      scheduled += 1;
    } catch {
      failed += 1;
    }
  }

  return {
    cancelled,
    scheduled,
    skippedPast,
    failed,
    allSucceeded: failed === 0 && skippedPast === 0,
  };
}
