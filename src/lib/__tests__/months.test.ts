import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMonthKey, monthDirection, monthFromPeriodParam, monthKey, monthStart, monthStripKeys, shiftMonthKey } from '../months.ts';
import { summarizeAll } from '../selectors.ts';
import type { Transaction } from '../../types/models';

const today = new Date(2026, 11, 3, 21, 0); // Dec 3, 2026

test('monthKey / monthStart round-trip in local time', () => {
  assert.equal(monthKey(today), '2026-12');
  const start = monthStart('2026-12');
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 11);
  assert.equal(start.getDate(), 1);
  assert.equal(start.getHours(), 0);
  assert.throws(() => monthStart('2026-13'));
});

test('isMonthKey and monthFromPeriodParam reject malformed input', () => {
  assert.ok(isMonthKey('2026-01'));
  for (const bad of ['2026-1', '2026-00', '2026-13', '26-01', '2026-01-01', '', 202601]) assert.ok(!isMonthKey(bad));
  assert.equal(monthFromPeriodParam('m:2026-05'), '2026-05');
  assert.equal(monthFromPeriodParam('m:nope'), null);
  assert.equal(monthFromPeriodParam('2026-05'), null);
  assert.equal(monthFromPeriodParam(undefined), null);
});

test('shiftMonthKey crosses year boundaries', () => {
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(shiftMonthKey('2026-06', 0), '2026-06');
});

test('monthDirection compares keys chronologically', () => {
  assert.equal(monthDirection('2026-12', '2027-01'), 1);
  assert.equal(monthDirection('2027-01', '2026-12'), -1);
  assert.equal(monthDirection('2026-12', '2026-12'), 0);
});

test('monthStripKeys: default window around today with no transactions', () => {
  const keys = monthStripKeys({ today, selected: '2026-12' });
  assert.equal(keys[0], '2025-12');
  assert.equal(keys.at(-1), '2027-03');
  assert.equal(keys.length, 16);
  // Consecutive, no gaps or duplicates.
  for (let i = 1; i < keys.length; i++) assert.equal(keys[i], shiftMonthKey(keys[i - 1]!, 1));
});

test('monthStripKeys stretches to old and future-dated transactions', () => {
  const keys = monthStripKeys({ today, selected: '2026-12', oldest: new Date(2023, 4, 20), newest: new Date(2027, 8, 1) });
  assert.equal(keys[0], '2023-05');
  assert.equal(keys.at(-1), '2027-09');
});

test('monthStripKeys keeps a margin around a far-off selection', () => {
  assert.equal(monthStripKeys({ today, selected: '2030-01' }).at(-1), '2030-03');
  assert.equal(monthStripKeys({ today, selected: '2020-01' })[0], '2019-11');
  // Selecting the last month listed always reveals more months past it.
  const keys = monthStripKeys({ today, selected: '2027-03' });
  assert.equal(keys.at(-1), '2027-05');
});

const tx = (over: Partial<Transaction>): Transaction =>
  ({ id: Math.random().toString(36), type: 'expense', amount: 0, accountId: 'a', date: '2026-12-01T10:00:00.000Z', createdAt: '2026-12-01T10:00:00.000Z', ...over }) as Transaction;

test('summarizeAll totals across any dates, skipping transfers', () => {
  const totals = summarizeAll([
    tx({ type: 'income', amount: 5000, date: '1999-01-01T00:00:00.000Z' }),
    tx({ type: 'expense', amount: 1200, transferFee: 15, date: '2040-06-01T00:00:00.000Z' }),
    tx({ type: 'transfer', amount: 999, toAccountId: 'b' }),
  ]);
  assert.deepEqual(totals, { income: 5000, expenses: 1215, net: 3785 });
});
