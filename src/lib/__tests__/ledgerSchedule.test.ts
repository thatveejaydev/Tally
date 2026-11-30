import assert from 'node:assert/strict';
import test from 'node:test';
import { addDays } from 'date-fns';
import type { Account, Subscription, Transaction } from '../../types/models.ts';
import { ledgerAfterAccountDeletion } from '../accountDeletion.ts';
import { computeBalances } from '../balance.ts';
import { billingDayKey, dayKey, hourLabel, parseBillingDay, withTimeOf } from '../dates.ts';
import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID } from '../interest.ts';
import { monthRange, summarize, totalsByCategory, totalsByMonth } from '../selectors.ts';
import { chargeDate, firstIndexOnOrAfter, migrateBillingDates, pendingCount, plannedReminders } from '../subscriptions.ts';
import { buildTransactionsCSV } from '../transactionsCSV.ts';

const at = new Date(2026, 0, 10, 10, 5).toISOString();
const account = (id: string, parentId?: string): Account => ({
  id, parentId, name: id, kind: 'bank', providerId: 'test', startingBalance: 1000,
  currency: 'PHP', order: 0, archived: false, createdAt: at,
});
const tx = (id: string, type: Transaction['type'], amount: number, patch: Partial<Transaction> = {}): Transaction => ({
  id, type, amount, accountId: 'main', date: at, createdAt: at, updatedAt: at, ...patch,
});

test('deleting a card and its pockets preserves both sides of surviving balances and expensed fees', () => {
  const accounts = [account('main'), account('remove'), account('pocket', 'remove')];
  const transactions = [
    tx('to-deleted', 'transfer', 500, { toAccountId: 'pocket', transferFee: 15 }),
    tx('from-deleted', 'transfer', 300, { accountId: 'remove', toAccountId: 'main', transferFee: 5 }),
    tx('both-deleted', 'transfer', 200, { accountId: 'remove', toAccountId: 'pocket', transferFee: 10 }),
    tx('deleted-expense', 'expense', 50, { accountId: 'pocket' }),
    tx('keep', 'income', 100),
  ];
  const ledger = ledgerAfterAccountDeletion(transactions, accounts, new Set(['remove', 'pocket']), 'exp-fees', () => 'fee-id');
  assert.equal(computeBalances(accounts, transactions).main, computeBalances([accounts[0]!], ledger).main);
  assert.deepEqual(ledger.map((row) => [row.id, row.categoryId, row.amount, row.date]), [
    ['to-deleted', ADJUST_OUT_CATEGORY_ID, 500, at],
    ['fee-id', 'exp-fees', 15, at],
    ['from-deleted', ADJUST_IN_CATEGORY_ID, 300, at],
    ['keep', undefined, 100, at],
  ]);
  assert.deepEqual(summarize(ledger, monthRange(new Date(at))), { income: 100, expenses: 15, net: 85 });
});

test('analytics excludes adjustments and includes transfer fees in the correct month', () => {
  const ledger = [
    tx('income', 'income', 400, { categoryId: 'pay' }),
    tx('food-a', 'expense', 100, { categoryId: 'food' }),
    tx('food-b', 'expense', 15, { categoryId: 'food' }),
    tx('car', 'expense', 80, { categoryId: 'car' }),
    tx('transfer', 'transfer', 300, { toAccountId: 'other', transferFee: 5 }),
    tx('adjustment', 'income', 4000, { categoryId: ADJUST_IN_CATEGORY_ID }),
    tx('next', 'expense', 500, { date: new Date(2026, 1, 1).toISOString(), categoryId: 'food' }),
  ];
  const january = monthRange(new Date(2026, 0, 15));
  assert.deepEqual(summarize(ledger, january), { income: 400, expenses: 200, net: 200 });
  assert.deepEqual(totalsByMonth(ledger, 2, new Date(2026, 1, 10)).map(({ month, net }) => [month, net]), [
    ['2026-01', 200], ['2026-02', -500],
  ]);
  assert.deepEqual(totalsByCategory(ledger, 'expense', january), [
    { categoryId: 'food', total: 115, count: 2 }, { categoryId: 'car', total: 80, count: 1 },
  ]);
  assert.deepEqual(totalsByCategory(ledger, 'income'), [{ categoryId: 'pay', total: 400, count: 1 }]);
});

test('local date helpers keep billing dates and preserve the selected time of day', () => {
  const local = parseBillingDay('2026-01-31');
  assert.deepEqual([local.getMonth(), local.getDate(), local.getHours()], [0, 31, 0]);
  const time = withTimeOf(local, new Date(at));
  assert.equal(billingDayKey(time), '2026-01-31');
  assert.equal(dayKey(time.toISOString()), '2026-01-31');
  assert.equal(time.getMinutes(), 5);
  assert.equal(hourLabel(0), '12 AM');
  assert.equal(hourLabel(12), '12 PM');
});

function plan(patch: Partial<Subscription> = {}): Subscription {
  return {
    id: 'plan', name: 'Plan', amount: 500, accountId: 'main', categoryId: 'food',
    cycle: 'monthly', interval: 1, anchorDate: '2026-01-31', nextIndex: 0, status: 'active',
    remindersEnabled: true, remindDaysBefore: 1, createdAt: at, updatedAt: at, ...patch,
  };
}

test('schedule indexing handles month-end clamps and more than 5,000 weekly charges', () => {
  const monthly = plan();
  assert.equal(firstIndexOnOrAfter(monthly, new Date(2026, 1, 28)), 1);
  assert.equal(firstIndexOnOrAfter(monthly, new Date(2026, 2, 1)), 2);
  assert.equal(billingDayKey(chargeDate(monthly, 2)), '2026-03-31');
  const weekly = plan({ cycle: 'weekly', interval: 2, anchorDate: '1900-01-01', nextIndex: 6000 });
  const day = addDays(parseBillingDay(weekly.anchorDate), 14 * 6003);
  assert.equal(firstIndexOnOrAfter(weekly, day), 6003);
  assert.equal(pendingCount(weekly, day), 4);
  assert.equal(pendingCount({ ...weekly, reopenedChargeDates: [billingDayKey(day)] }, day), 4);
});

test('billing migration interprets legacy timestamps once and deduplicates reopened local days', () => {
  const day = (hour: number) => new Date(2026, 0, 31, hour).toISOString();
  const migrated = migrateBillingDates(plan({ anchorDate: day(12), trialEndsAt: day(18), reopenedChargeDates: [day(10), day(18)] }));
  assert.equal(migrated.anchorDate, '2026-01-31');
  assert.equal(migrated.trialEndsAt, '2026-01-31');
  assert.deepEqual(migrated.reopenedChargeDates, ['2026-01-31']);
  const scheduled = plannedReminders(migrated, new Date(2026, 0, 29), 1);
  assert.deepEqual(scheduled.map((item) => [item.kind, billingDayKey(item.fireAt)]), [
    ['trial', '2026-01-30'], ['due', '2026-01-31'],
  ]);
});

test('CSV keeps the ledger currency, sorts rows, escapes quotes, and exports fees', () => {
  const csv = buildTransactionsCSV({
    accounts: [account('main'), account('other')],
    categories: [],
    subscriptions: [],
    transactions: [
      tx('older', 'expense', 95, { note: 'Coffee, "large"' }),
      tx('newer', 'transfer', 1500, { date: new Date(2026, 0, 11, 8).toISOString(), toAccountId: 'other', transferFee: 25 }),
    ],
    currency: 'PHP',
  });
  const [header, transfer, expense] = csv.split('\r\n');
  assert.ok(header?.startsWith('\uFEFFDate,Time,Type'));
  assert.equal(transfer, '2026-01-11,08:00,transfer,15,PHP,main,other,0.25,Transfer,,');
  assert.equal(expense, '2026-01-10,10:05,expense,0.95,PHP,main,,,,"Coffee, ""large""",');
});
