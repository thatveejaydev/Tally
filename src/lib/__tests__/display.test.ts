import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCentavosPlain, formatMoney } from '../money.ts';
import { nextClockBoundary } from '../clock.ts';
import { planBalanceMatch } from '../interest.ts';
import { remindedCharges } from '../subscriptions.ts';
import type { Subscription } from '../../types/models.ts';

test('formatMoney keeps dollar currencies apart and spaces letter symbols', () => {
  assert.equal(formatMoney(123456, { currency: 'USD' }), '$1,234.56');
  assert.equal(formatMoney(123456, { currency: 'SGD' }), 'S$1,234.56');
  assert.equal(formatMoney(123456, { currency: 'AUD' }), 'A$1,234.56');
  assert.equal(formatMoney(123456, { currency: 'CAD' }), 'C$1,234.56');
  assert.equal(formatMoney(123456, { currency: 'HKD' }), 'HK$1,234.56');
  assert.equal(formatMoney(123456, { currency: 'AED' }), 'AED 1,234.56');
  assert.equal(formatMoney(123456, { currency: 'PHP' }), '₱1,234.56');
  assert.equal(formatMoney(-5000, { currency: 'PHP' }), '−₱50.00');
  assert.equal(formatMoney(5000, { currency: 'PHP', signed: true }), '+₱50.00');
  assert.equal(formatMoney(123456789, { currency: 'SGD', compact: true }), 'S$1.2M');
  assert.equal(formatCentavosPlain(123456, 'AED'), 'AED 1,234.56');
});

test('the clock ticks at midnight, and at the reminder hour when it is still ahead', () => {
  const at = (h: number, m = 0) => new Date(2026, 10, 30, h, m);
  assert.deepEqual(nextClockBoundary(at(8, 30)), new Date(2026, 11, 1));
  assert.deepEqual(nextClockBoundary(at(8, 30), 9), at(9));
  assert.deepEqual(nextClockBoundary(at(9), 9), new Date(2026, 11, 1));
  assert.deepEqual(nextClockBoundary(at(23, 59), 9), new Date(2026, 11, 1));
});

test('balance match: nothing expected means an increase is an adjustment, not interest', () => {
  assert.deepEqual(planBalanceMatch(4000, 0), { expected: 0, interest: 0, adjustment: 4000, suspicious: false });
  assert.equal(planBalanceMatch(9000, 0).suspicious, true);
  assert.equal(planBalanceMatch(4000, 0).interest + planBalanceMatch(4000, 0).adjustment, 4000);
});

test('the bell lists a renewal only once its reminder hour has passed', () => {
  const sub = {
    id: 's', name: 'Netflix', amount: 54900, accountId: 'a', categoryId: 'c', cycle: 'monthly', interval: 1,
    anchorDate: '2026-12-02', nextIndex: 0, status: 'active', remindersEnabled: true, remindDaysBefore: 1,
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
  } as Subscription;
  // Reminder fires Dec 1 at 9:00 (one day before the Dec 2 charge).
  assert.equal(remindedCharges([sub], new Date(2026, 11, 1, 0, 1), 9).length, 0);
  assert.equal(remindedCharges([sub], new Date(2026, 11, 1, 9, 0), 9).length, 1);
  assert.equal(remindedCharges([sub], new Date(2026, 11, 1, 7, 0), 7).length, 1);
});
