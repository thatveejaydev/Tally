/**
 * Unit tests for pure reminder reconciliation logic.
 * Run with: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  diffReminders,
  executeReconcile,
  isScheduleSynced,
  matchesPlanned,
  nextRetryDelayMs,
  snapshotFromScheduled,
  type PlannedNotification,
  type RawScheduledNotification,
  type ScheduledSnapshot,
} from '../reminderSync.ts';

function planned(partial: Partial<PlannedNotification> & Pick<PlannedNotification, 'id'>): PlannedNotification {
  return {
    fireAt: new Date('2026-12-05T01:00:00.000Z'),
    title: 'Netflix is due today',
    body: '₱549.00. Tap to confirm the payment in Tally.',
    url: '/subscription/pay?id=s1',
    channelId: 'subscriptions',
    ...partial,
  };
}

function scheduledFrom(p: PlannedNotification): ScheduledSnapshot {
  return {
    id: p.id,
    fireAtMs: p.fireAt.getTime(),
    title: p.title,
    body: p.body,
    url: p.url,
    channelId: p.channelId,
  };
}

test('snapshotFromScheduled reads data metadata and falls back to trigger fields', () => {
  const fireAt = new Date('2026-12-10T01:00:00.000Z');
  const modern: RawScheduledNotification = {
    identifier: 's1:0:due',
    content: {
      title: 'Netflix is due today',
      body: '₱549.00',
      data: { url: '/subscription/pay?id=s1', fireAt: fireAt.getTime(), channelId: 'subscriptions' },
    },
    trigger: { type: 'calendar' },
  };
  assert.deepEqual(snapshotFromScheduled(modern), {
    id: 's1:0:due',
    fireAtMs: fireAt.getTime(),
    title: 'Netflix is due today',
    body: '₱549.00',
    url: '/subscription/pay?id=s1',
    channelId: 'subscriptions',
  });

  // Legacy Android notification without fireAt/channelId in data falls back to trigger.
  const legacy: RawScheduledNotification = {
    identifier: 'backup',
    content: {
      title: 'Back up your Tally data',
      body: 'Save a copy',
      data: { url: '/?reminders=1' },
    },
    trigger: { type: 'date', value: fireAt.getTime(), channelId: 'backup' },
  };
  assert.deepEqual(snapshotFromScheduled(legacy), {
    id: 'backup',
    fireAtMs: fireAt.getTime(),
    title: 'Back up your Tally data',
    body: 'Save a copy',
    url: '/?reminders=1',
    channelId: 'backup',
  });

  // Unknown trigger with no data.fireAt produces fireAtMs: null (forces clean reschedule).
  const unknown: RawScheduledNotification = {
    identifier: 'old',
    content: { title: 'Old', body: 'Body', data: { url: '/a' } },
    trigger: { type: 'unknown' },
  };
  assert.equal(snapshotFromScheduled(unknown).fireAtMs, null);
});

test('diffReminders returns empty diff when OS schedule already matches', () => {
  const a = planned({ id: 'a' });
  const b = planned({ id: 'b', fireAt: new Date('2026-12-06T01:00:00.000Z') });
  const diff = diffReminders([a, b], [scheduledFrom(a), scheduledFrom(b)]);
  assert.deepEqual(diff, { toCancel: [], toSchedule: [] });
});

test('diffReminders cancels only absent IDs and replaces changed IDs in place without cancelling first', () => {
  const unchanged = planned({ id: 'keep' });
  const removed = planned({ id: 'stale' });
  const changedBodyBefore = planned({ id: 'fx', body: '$20.00 (about ₱1,160.00)' });
  const changedBodyAfter = planned({ id: 'fx', body: '$20.00 (about ₱1,180.00)' });
  const changedTimeBefore = planned({ id: 'time', fireAt: new Date('2026-12-05T01:00:00.000Z') });
  const changedTimeAfter = planned({ id: 'time', fireAt: new Date('2026-12-05T02:00:00.000Z') });
  const added = planned({ id: 'new' });

  const diff = diffReminders(
    [unchanged, changedBodyAfter, changedTimeAfter, added],
    [scheduledFrom(unchanged), scheduledFrom(removed), scheduledFrom(changedBodyBefore), scheduledFrom(changedTimeBefore)],
  );

  assert.deepEqual(diff.toCancel, ['stale']);
  assert.deepEqual(
    diff.toSchedule.map((p) => p.id),
    ['fx', 'time', 'new'],
  );
  assert.equal(matchesPlanned(scheduledFrom(unchanged), unchanged), true);
  assert.equal(matchesPlanned(scheduledFrom(changedBodyBefore), changedBodyAfter), false);
});

test('diffReminders replaces duplicated planned IDs in place and deduplicates absent duplicates', () => {
  const target = planned({ id: 'dup' });
  const removed = planned({ id: 'old-dup' });
  const targetSnap = scheduledFrom(target);
  const removedSnap = scheduledFrom(removed);
  const diff = diffReminders([target], [targetSnap, targetSnap, removedSnap, removedSnap]);
  assert.deepEqual(diff.toCancel, ['old-dup']);
  assert.deepEqual(diff.toSchedule.map((p) => p.id), ['dup']);
});

test('isScheduleSynced verifies normalized snapshots, count equality, and uniqueness', () => {
  const a = planned({ id: 'a' });
  const b = planned({ id: 'b', fireAt: new Date('2026-12-06T01:00:00.000Z') });

  assert.equal(isScheduleSynced([a, b], [scheduledFrom(a), scheduledFrom(b)]), true);

  // Same IDs, drifted content or fire time -> must NOT short-circuit.
  const driftedBody: ScheduledSnapshot = { ...scheduledFrom(a), body: 'stale estimate' };
  assert.equal(isScheduleSynced([a, b], [driftedBody, scheduledFrom(b)]), false);

  const driftedTime: ScheduledSnapshot = { ...scheduledFrom(b), fireAtMs: b.fireAt.getTime() + 60_000 };
  assert.equal(isScheduleSynced([a, b], [scheduledFrom(a), driftedTime]), false);

  // Legacy iOS notification with no recoverable fireAt -> must NOT short-circuit (triggers one-time in-place replace).
  const legacyIos: ScheduledSnapshot = { ...scheduledFrom(a), fireAtMs: null };
  assert.equal(isScheduleSynced([a], [legacyIos]), false);
  const legacyDiff = diffReminders([a], [legacyIos]);
  assert.deepEqual(legacyDiff.toCancel, []);
  assert.deepEqual(legacyDiff.toSchedule.map((p) => p.id), ['a']);

  // Extra or missing scheduled entries -> false.
  assert.equal(isScheduleSynced([a], [scheduledFrom(a), scheduledFrom(b)]), false);
  assert.equal(isScheduleSynced([a, b], [scheduledFrom(a)]), false);

  // Duplicate scheduled IDs (even when total length equals planned length) -> false.
  assert.equal(isScheduleSynced([a, b], [scheduledFrom(a), scheduledFrom(a)]), false);
});

test('nextRetryDelayMs provides bounded backoff and stops retrying', () => {
  assert.equal(nextRetryDelayMs(0), 30_000);
  assert.equal(nextRetryDelayMs(1), 5 * 60_000);
  assert.equal(nextRetryDelayMs(2), null);
  assert.equal(nextRetryDelayMs(-1), null);
});

test('executeReconcile isolates per-item cancel and schedule failures and marks allSucceeded false', async () => {
  const p1 = planned({ id: 'p1', fireAt: new Date(2_000) });
  const p2 = planned({ id: 'p2', fireAt: new Date(3_000) });
  const p3 = planned({ id: 'p3', fireAt: new Date(4_000) });

  const cancelledIds: string[] = [];
  const scheduledIds: string[] = [];

  const result = await executeReconcile(
    { toCancel: ['c1', 'c2'], toSchedule: [p1, p2, p3] },
    {
      cancel: async (id) => {
        if (id === 'c1') throw new Error('OS cancel error');
        cancelledIds.push(id);
      },
      schedule: async (item) => {
        if (item.id === 'p2') throw new Error('OS schedule error');
        scheduledIds.push(item.id);
      },
      now: () => 1_000,
    },
  );

  assert.deepEqual(cancelledIds, ['c2']);
  assert.deepEqual(scheduledIds, ['p1', 'p3']);
  assert.deepEqual(result, {
    cancelled: 1,
    scheduled: 2,
    skippedPast: 0,
    failed: 2,
    allSucceeded: false,
  });
});

test('executeReconcile re-checks fireAt > now right before scheduling and skips past items', async () => {
  let clock = 5_000;
  const pastItem = planned({ id: 'past', fireAt: new Date(5_000) }); // fireAt <= now
  const futureItem = planned({ id: 'future', fireAt: new Date(10_000) });
  const scheduledIds: string[] = [];

  const result = await executeReconcile(
    { toCancel: [], toSchedule: [pastItem, futureItem] },
    {
      cancel: async () => undefined,
      schedule: async (item) => {
        scheduledIds.push(item.id);
        clock += 100;
      },
      now: () => clock,
    },
  );

  assert.deepEqual(scheduledIds, ['future']);
  assert.deepEqual(result, {
    cancelled: 0,
    scheduled: 1,
    skippedPast: 1,
    failed: 0,
    allSucceeded: false,
  });
});

test('executeReconcile reports allSucceeded true when every operation succeeds', async () => {
  const item = planned({ id: 'ok', fireAt: new Date(10_000) });
  const result = await executeReconcile(
    { toCancel: ['old'], toSchedule: [item] },
    {
      cancel: async () => undefined,
      schedule: async () => undefined,
      now: () => 1_000,
    },
  );
  assert.deepEqual(result, {
    cancelled: 1,
    scheduled: 1,
    skippedPast: 0,
    failed: 0,
    allSucceeded: true,
  });
});
