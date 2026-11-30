/**
 * Unit tests for pure money/balance logic.
 * Run with: npm test   (uses Node's built-in test runner + type stripping)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances, computeTotalBalance, transactionEffectOnAccount } from '../balance.ts';
import { accountLabel, groupBalance, movableIntoPockets, sanitizePocketLinks, spendableSplit, withPocketsGrouped } from '../pockets.ts';
import { accruedInterest, confirmEstimate, interestFor, interestReminderDue, interestReminderTimes, interestScheduleOf, isAdjustmentCategory, lastInterestDate, lastInterestReminder, type InterestSchedule, migrateLegacyAdjustment, monthProjection, planBalanceMatch } from '../interest.ts';
import { parseToCentavos, sanitizeAmountInput, centavosToInput, formatCentavosPlain } from '../money.ts';
import {
  chargeDate,
  dueCharges,
  firstIndexOnOrAfter,
  monthlyCost,
  pendingCount,
  remindedCharges,
  impliedMarkup,
  monthForecast,
  monthShortfalls,
  nextChargeDate,
  paymentHistory,
  plannedReminders,
  resolveNextCharge,
  resolveRate,
  sortSubscriptions,
  subscriptionTitle,
  type FxSnapshot,
  toHome,
  totalMonthlyCost,
  migrateSubscription,
  upcomingCharges,
} from '../subscriptions.ts';
import type { Account, Subscription, Transaction } from '../../types/models.ts';

const now = '2026-11-27T00:00:00.000Z';

function account(id: string, startingBalance: number, archived = false): Account {
  return {
    id,
    providerId: 'gcash',
    name: id,
    kind: 'ewallet',
    startingBalance,
    currency: 'PHP',
    order: 0,
    archived,
    createdAt: now,
  };
}

function tx(partial: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'accountId'>): Transaction {
  return { id: Math.random().toString(), date: now, createdAt: now, updatedAt: now, ...partial };
}

test('expense lowers and income raises the balance', () => {
  const b = computeBalances(
    [account('a', 100_00)],
    [tx({ type: 'expense', amount: 30_00, accountId: 'a' }), tx({ type: 'income', amount: 5_50, accountId: 'a' })],
  );
  assert.equal(b.a, 75_50);
});

test('transfer of ₱500 with ₱15 fee: source −₱515, destination +₱500', () => {
  const b = computeBalances(
    [account('gcash', 1000_00), account('bpi', 0)],
    [tx({ type: 'transfer', amount: 500_00, transferFee: 15_00, accountId: 'gcash', toAccountId: 'bpi' })],
  );
  assert.equal(b.gcash, 485_00);
  assert.equal(b.bpi, 500_00);
});

test('total excludes archived accounts', () => {
  const accounts = [account('a', 100_00), account('b', 50_00, true)];
  assert.equal(computeTotalBalance(accounts, computeBalances(accounts, [])), 100_00);
});

test('effect on account', () => {
  const t = tx({ type: 'transfer', amount: 100, transferFee: 10, accountId: 'a', toAccountId: 'b' });
  assert.equal(transactionEffectOnAccount(t, 'a'), -110);
  assert.equal(transactionEffectOnAccount(t, 'b'), 100);
  assert.equal(transactionEffectOnAccount(t, 'c'), 0);
});

test('parseToCentavos avoids float errors', () => {
  assert.equal(parseToCentavos('1,250.50'), 125050);
  assert.equal(parseToCentavos('0.1'), 10);
  assert.equal(parseToCentavos('19.99'), 1999);
  assert.equal(parseToCentavos('.5'), 50);
  assert.equal(parseToCentavos('0'), 0);
  assert.equal(parseToCentavos(''), null);
  assert.equal(parseToCentavos('1.234'), null);
  assert.equal(parseToCentavos('abc'), null);
});

test('sanitizeAmountInput', () => {
  assert.equal(sanitizeAmountInput('12.345'), '12.34');
  assert.equal(sanitizeAmountInput('1.2.3'), '1.23');
  assert.equal(sanitizeAmountInput('007'), '7');
  assert.equal(sanitizeAmountInput('.5'), '0.5');
  assert.equal(sanitizeAmountInput('1,000'), '1000');
});

test('centavosToInput / plain format', () => {
  assert.equal(centavosToInput(125050), '1250.50');
  assert.equal(centavosToInput(100000), '1000');
  assert.equal(formatCentavosPlain(125050), '₱1,250.50');
  assert.equal(formatCentavosPlain(-5), '-₱0.05');
});

// ───────────────────────── Subscriptions ─────────────────────────

/** Local date at noon (how the store saves billing days). */
function day(y: number, m: number, d: number): Date {
  return new Date(y, m - 1, d, 12);
}

function sub(partial: Partial<Subscription> = {}): Subscription {
  return {
    id: 's1',
    name: 'Netflix',
    amount: 54900,
    accountId: 'a',
    categoryId: 'exp-subscriptions',
    cycle: 'monthly',
    interval: 1,
    anchorDate: day(2026, 1, 31).toISOString(),
    nextIndex: 0,
    status: 'active',
    remindersEnabled: true,
    remindDaysBefore: 0,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

test('monthly charges on the 31st snap to month end and return to the 31st', () => {
  const s = sub();
  assert.equal(chargeDate(s, 1).getDate(), 28); // Feb 2026
  assert.equal(chargeDate(s, 2).getDate(), 31); // Mar
  assert.equal(chargeDate(s, 3).getDate(), 30); // Apr
  assert.equal(chargeDate(s, 4).getDate(), 31); // May
});

test('intervals, weekly and yearly cycles', () => {
  assert.equal(chargeDate(sub({ cycle: 'weekly', anchorDate: day(2026, 11, 2).toISOString() }), 2).getDate(), 16);
  assert.equal(chargeDate(sub({ interval: 2, anchorDate: day(2026, 1, 15).toISOString() }), 1).getMonth(), 2); // March
  assert.equal(chargeDate(sub({ cycle: 'yearly', anchorDate: day(2024, 2, 29).toISOString() }), 1).getDate(), 28);
  assert.equal(chargeDate(sub({ cycle: 'quarterly', anchorDate: day(2026, 1, 10).toISOString() }), 1).getMonth(), 3); // April
});

test('due charges wait for confirmation and catch up after a gap', () => {
  const s = sub({ anchorDate: day(2026, 9, 5).toISOString() });
  const today = day(2026, 11, 27);
  assert.equal(pendingCount(s, today), 3); // Sep 5, Oct 5, Nov 5
  const due = dueCharges([s], today);
  assert.equal(due.length, 1);
  assert.equal(due[0]!.pendingCount, 3);
  assert.equal(due[0]!.date.getMonth(), 8); // the oldest one first
  // Stopped subscriptions never come due.
  assert.equal(pendingCount({ ...s, status: 'stopped' }, today), 0);
  // Resolving all three leaves nothing due.
  assert.equal(pendingCount({ ...s, nextIndex: 3 }, today), 0);
});

test('a charge due today counts, tomorrow is upcoming', () => {
  const today = day(2026, 11, 27);
  const dueToday = sub({ id: 'a', anchorDate: day(2026, 11, 27).toISOString() });
  const tomorrow = sub({ id: 'b', anchorDate: day(2026, 11, 28).toISOString() });
  assert.equal(pendingCount(dueToday, new Date(2026, 10, 27, 0, 5)), 1);
  assert.deepEqual(
    upcomingCharges([dueToday, tomorrow], 7, today).map((u) => [u.subscription.id, u.daysAway]),
    [['b', 1]],
  );
});

test('reopened June is due again after July was paid, and resolving it leaves August next', () => {
  const june = day(2026, 6, 30);
  const august = day(2026, 8, 31);
  const s = sub({ nextIndex: 7, reopenedChargeDates: [june.toISOString()] });
  assert.equal(dueCharges([s], august)[0]!.date.getTime(), june.getTime());
  assert.equal(pendingCount(s, august), 2);
  assert.equal(monthForecast([s], [], 'PHP', undefined, august).due.count, 2);

  const resolved = { ...s, ...resolveNextCharge(s) };
  assert.equal(resolved.nextIndex, 7);
  assert.equal(dueCharges([resolved], august)[0]!.date.getTime(), august.getTime());
  assert.equal(pendingCount(resolved, august), 1);
});

test('reopening an advance payment preserves its future reminder', () => {
  const date = day(2026, 6, 30);
  const s = sub({ nextIndex: 6, reopenedChargeDates: [date.toISOString()] });
  const today = day(2026, 6, 28);
  assert.equal(pendingCount(s, today), 0);
  assert.equal(upcomingCharges([s], 7, today)[0]!.date.getTime(), date.getTime());
  assert.equal(plannedReminders(s, today, 1)[0]!.chargeDate.getTime(), date.getTime());
});

test('a reopened date matching the regular schedule is counted and resolved once', () => {
  const date = day(2026, 6, 30);
  const s = sub({ nextIndex: 5, reopenedChargeDates: [date.toISOString()] });
  assert.equal(pendingCount(s, date), 1);
  const resolved = { ...s, ...resolveNextCharge(s) };
  assert.deepEqual(resolved.reopenedChargeDates, []);
  assert.equal(nextChargeDate(resolved).getTime(), day(2026, 7, 31).getTime());
});

test('migrateSubscription merges paused and cancelled into stopped', () => {
  for (const legacy of ['paused', 'cancelled']) {
    const migrated = migrateSubscription(sub({ status: legacy as Subscription['status'] }));
    assert.equal(migrated.status, 'stopped');
  }
  const active = sub({ status: 'active' });
  assert.equal(migrateSubscription(active), active); // untouched, same object
  const stopped = sub({ status: 'stopped' });
  assert.equal(migrateSubscription(stopped), stopped);
});

test('firstIndexOnOrAfter skips past charges (resuming a stopped subscription)', () => {
  const s = sub({ anchorDate: day(2026, 1, 10).toISOString() });
  assert.equal(firstIndexOnOrAfter(s, day(2026, 1, 10)), 0);
  assert.equal(firstIndexOnOrAfter(s, day(2026, 3, 11)), 3); // Apr 10
});

test('monthly cost normalises yearly and weekly plans', () => {
  assert.equal(monthlyCost({ amount: 120000, cycle: 'yearly', interval: 1 }), 10000);
  assert.equal(monthlyCost({ amount: 30000, cycle: 'quarterly', interval: 1 }), 10000);
  assert.equal(monthlyCost({ amount: 12000, cycle: 'weekly', interval: 1 }), 52000);
  assert.equal(monthlyCost({ amount: 20000, cycle: 'monthly', interval: 2 }), 10000);
});

test('reminders: day-of + lead time, future only, none when off', () => {
  const s = sub({ anchorDate: day(2026, 12, 5).toISOString(), remindDaysBefore: 3 });
  const r = plannedReminders(s, new Date(2026, 10, 27, 10), 2);
  assert.deepEqual(
    r.map((x) => [x.kind, x.fireAt.getMonth() + 1, x.fireAt.getDate(), x.fireAt.getHours()]),
    [
      ['due', 12, 5, 9],
      ['advance', 12, 2, 9],
      ['due', 1, 5, 9],
      ['advance', 1, 2, 9],
    ],
  );
  assert.equal(plannedReminders({ ...s, remindersEnabled: false }).length, 0);
  assert.equal(plannedReminders({ ...s, status: 'stopped' }).length, 0);
  // A reminder time that has passed today is dropped.
  const late = plannedReminders(sub({ anchorDate: day(2026, 11, 27).toISOString() }), new Date(2026, 10, 27, 10), 1);
  assert.equal(late.length, 0);
});

test('bell lists a renewal only once its phone reminder has fired', () => {
  const s = sub({ anchorDate: day(2026, 12, 5).toISOString(), remindDaysBefore: 3 });
  const ids = (now: Date, x = s) => remindedCharges([x], now).map((u) => [u.daysAway, u.trial]);
  assert.deepEqual(ids(day(2026, 12, 1)), []); // 4 days out, reminder is 3 days before
  assert.deepEqual(ids(day(2026, 12, 2)), [[3, false]]);
  assert.deepEqual(ids(day(2026, 12, 2), { ...s, remindersEnabled: false }), []);
  assert.deepEqual(ids(day(2026, 12, 2), { ...s, remindDaysBefore: 0 }), []);
  // Trial ending: from the day before.
  const end = day(2026, 12, 10);
  const t = sub({ anchorDate: end.toISOString(), trialEndsAt: end.toISOString(), remindDaysBefore: 0 });
  assert.deepEqual(ids(day(2026, 12, 8), t), []);
  assert.deepEqual(ids(day(2026, 12, 9), t), [[1, true]]);
});

test('backup reminder: 5th transaction, 14 days after export, snooze', async () => {
  const { backupDueFrom, backupNotifyAt } = await import('../backupReminder.ts');
  const created = ['2026-11-01T10:00:00.000Z', '2026-11-02T10:00:00.000Z', '2026-11-03T10:00:00.000Z', '2026-11-04T10:00:00.000Z'];
  assert.equal(backupDueFrom(null, null, created), null);
  const five = [...created, '2026-11-05T10:00:00.000Z'];
  assert.equal(backupDueFrom(null, null, five)?.toISOString(), '2026-11-05T10:00:00.000Z');
  const exported = new Date(2026, 10, 10, 15).toISOString();
  assert.equal(backupDueFrom(exported, null, five)?.getTime(), new Date(2026, 10, 24).getTime());
  const snooze = new Date(2026, 10, 28, 8).toISOString();
  assert.equal(backupDueFrom(exported, snooze, five)?.toISOString(), snooze);
  assert.equal(backupNotifyAt(new Date(2026, 10, 28, 8), 9).getTime(), new Date(2026, 10, 28, 9).getTime());
  assert.equal(backupNotifyAt(new Date(2026, 10, 28, 10), 9).getTime(), new Date(2026, 10, 29, 9).getTime());
});

test('trial reminder fires the day before the trial ends', () => {
  const end = day(2026, 12, 10);
  const s = sub({ anchorDate: end.toISOString(), trialEndsAt: end.toISOString(), remindDaysBefore: 1 });
  const r = plannedReminders(s, new Date(2026, 10, 27, 10), 1);
  assert.deepEqual(
    r.map((x) => [x.kind, x.fireAt.getDate()]),
    [
      ['trial', 9],
      ['due', 10],
    ],
  );
});

test('foreign-currency subscriptions convert with the rate from the last payment', () => {
  const usd = sub({ id: 'n', currency: 'USD', amount: 1549 }); // $15.49
  assert.equal(toHome(usd, 1549, 'PHP'), null); // never paid: unknown
  const paid = { ...usd, homeRate: 90500 / 1549, homeRateCurrency: 'PHP' }; // card was charged ₱905.00
  assert.equal(toHome(paid, 1549, 'PHP'), 90500);
  assert.equal(toHome(paid, 1999, 'PHP'), Math.round(1999 * (90500 / 1549))); // after a price change
  assert.equal(toHome(sub({ currency: 'PHP' }), 54900, 'PHP'), 54900);
  assert.equal(toHome(sub(), 54900, 'PHP'), 54900); // no currency = app currency
});

test('monthly total keeps unconverted currencies separate', () => {
  const total = totalMonthlyCost(
    [
      sub({ id: 'a', amount: 54900 }),
      sub({ id: 'b', currency: 'USD', amount: 1000, homeRate: 58, homeRateCurrency: 'PHP' }),
      sub({ id: 'c', currency: 'USD', amount: 1200, cycle: 'yearly' }),
      sub({ id: 'd', currency: 'EUR', amount: 500 }),
      sub({ id: 'e', amount: 99900, status: 'stopped' }),
    ],
    'PHP',
  );
  assert.equal(total.total, 54900 + 58000);
  assert.deepEqual(total.unconverted, [
    { currency: 'USD', amount: 100 },
    { currency: 'EUR', amount: 500 },
  ]);
});

test('sorting: due date (default), price low→high, price high→low', () => {
  const a = sub({ id: 'a', name: 'A', amount: 2000, anchorDate: day(2026, 12, 20).toISOString() });
  const b = sub({ id: 'b', name: 'B', amount: 999, anchorDate: day(2026, 12, 17).toISOString() });
  const c = sub({ id: 'c', name: 'C', amount: 2200, anchorDate: day(2026, 12, 24).toISOString() });
  const ids = (list: Subscription[]) => list.map((s) => s.id).join('');
  assert.equal(ids(sortSubscriptions([a, b, c], 'due', 'PHP')), 'bac');
  assert.equal(ids(sortSubscriptions([a, b, c], 'priceAsc', 'PHP')), 'bac');
  assert.equal(ids(sortSubscriptions([a, b, c], 'priceDesc', 'PHP')), 'cab');
  // Same price: nearest due date first.
  const d = sub({ id: 'd', name: 'D', amount: 2000, anchorDate: day(2026, 12, 18).toISOString() });
  assert.equal(ids(sortSubscriptions([a, d], 'priceDesc', 'PHP')), 'da');
});

const fx = (partial: Partial<FxSnapshot> = {}): FxSnapshot => ({
  base: 'PHP',
  market: { USD: 58 },
  fetchedAt: now,
  manual: {},
  markups: {},
  ...partial,
});

test('rate priority: your rate > market + card markup > last payment', () => {
  const usd = sub({ currency: 'USD', accountId: 'mari', homeRate: 60, homeRateCurrency: 'PHP' });
  assert.equal(resolveRate(usd, 'PHP', fx({ manual: { 'USD:PHP': 59 } }))?.source, 'manual');
  const market = resolveRate(usd, 'PHP', fx({ markups: { 'mari:USD:PHP': 0.02 } }));
  assert.equal(market?.source, 'market');
  assert.ok(Math.abs(market!.rate - 59.16) < 1e-9);
  // Market rates fetched for another app currency don't apply.
  assert.equal(resolveRate(usd, 'PHP', fx({ base: 'USD' }))?.source, 'payment');
  assert.equal(resolveRate(sub({ currency: 'USD' }), 'PHP', fx({ market: {} })), null);
  assert.equal(toHome(usd, 2000, 'PHP', fx()), 116000);
});

test('card markup learned from a payment, clamped', () => {
  assert.ok(Math.abs(impliedMarkup(118320, 2000, 58)! - 0.02) < 1e-9); // ₱1,183.20 for $20 at ₱58
  assert.equal(impliedMarkup(300000, 2000, 58), 0.2);
  assert.equal(impliedMarkup(0, 2000, 58), null);
});

test('this month: paid is exact, still due is estimated, unknown rates stay separate', () => {
  const today = day(2026, 12, 10);
  const claude = sub({ id: 'cl', currency: 'USD', amount: 2000, anchorDate: day(2026, 12, 17).toISOString() });
  const google = sub({ id: 'go', currency: 'USD', amount: 1990, anchorDate: day(2026, 12, 27).toISOString() });
  const phone = sub({ id: 'ph', amount: 99900, anchorDate: day(2026, 12, 5).toISOString() }); // overdue, PHP
  const nextMonth = sub({ id: 'nx', amount: 5000, anchorDate: day(2027, 1, 3).toISOString() });
  const eur = sub({ id: 'eu', currency: 'EUR', amount: 500, anchorDate: day(2026, 12, 20).toISOString() });
  const txs: Transaction[] = [
    tx({ type: 'expense', amount: 59000, accountId: 'a', subscriptionId: 'x', date: day(2026, 12, 2).toISOString() }),
    tx({ type: 'expense', amount: 10000, accountId: 'a', subscriptionId: 'x', date: day(2026, 11, 30).toISOString() }), // last month
    tx({ type: 'expense', amount: 777, accountId: 'a', date: day(2026, 12, 3).toISOString() }), // not a subscription
  ];
  const f = monthForecast([claude, google, phone, nextMonth, eur], txs, 'PHP', fx(), today);
  assert.deepEqual(f.paid, { total: 59000, count: 1 });
  assert.equal(f.due.count, 4);
  assert.equal(f.due.total, 116000 + Math.round(1990 * 58) + 99900);
  assert.equal(f.due.estimated, true);
  assert.deepEqual(f.due.unconverted, [{ currency: 'EUR', amount: 500 }]);
  assert.equal(f.total, 59000 + f.due.total);
  // All in the app currency: nothing is estimated.
  assert.equal(monthForecast([phone], [], 'PHP', fx(), today).estimated, false);
});

test('shortfalls: cards that cannot cover the charges still due this month', () => {
  const today = day(2026, 12, 10);
  const a = sub({ id: 'a', name: 'ChatGPT', accountId: 'gcash', currency: 'USD', amount: 2000, anchorDate: day(2026, 12, 17).toISOString() });
  const b = sub({ id: 'b', name: 'Phone', accountId: 'gcash', amount: 50000, anchorDate: day(2026, 12, 12).toISOString() });
  const c = sub({ id: 'c', name: 'Netflix', accountId: 'bank', amount: 54900, anchorDate: day(2026, 12, 20).toISOString() });
  const d = sub({ id: 'd', name: 'Card', accountId: 'credit', amount: 99900, anchorDate: day(2026, 12, 20).toISOString() });
  const later = sub({ id: 'e', name: 'Later', accountId: 'bank', amount: 999900, anchorDate: day(2027, 1, 2).toISOString() });
  const balances = { gcash: 100000, bank: 900000, credit: -5000 };
  const out = monthShortfalls([a, b, c, d, later], balances, 'PHP', fx(), today, new Set(['credit']));
  assert.deepEqual(out, [{ accountId: 'gcash', due: 116000 + 50000, short: 66000, names: ['Phone', 'ChatGPT'] }]);
});

test('payment history: trend, and price change vs. exchange rate', () => {
  const usd = sub({ id: 'cl', currency: 'USD', amount: 2000 });
  const pay = (m: number, amount: number, price?: number) =>
    tx({ type: 'expense', amount, accountId: 'a', subscriptionId: 'cl', date: day(2026, m, 17).toISOString(), ...(price ? { subscriptionPrice: price } : {}) });
  // Same $20 price, rising peso amount: the exchange rate moved.
  const rate = paymentHistory(usd, [pay(9, 114800, 2000), pay(10, 116000, 2000), pay(11, 120200, 2000), pay(12, 127400, 2000)], 'PHP');
  assert.equal(rate.points.length, 4);
  assert.equal(rate.average, Math.round((114800 + 116000 + 120200 + 127400) / 4));
  assert.equal(rate.lastChange!.amount, 7200);
  assert.ok(Math.abs(rate.sinceFirst!.pct - (127400 - 114800) / 114800) < 1e-9);
  assert.equal(rate.cause?.kind, 'rate');
  assert.equal(rate.cause?.kind === 'rate' ? rate.cause.since.getMonth() : -1, 8); // September
  // The provider raised the price.
  const raised = paymentHistory(usd, [pay(11, 127400, 2000), pay(12, 140200, 2200)], 'PHP');
  assert.deepEqual(raised.cause, { kind: 'price', from: 2000, to: 2200 });
  // Older payments without a recorded price: no explanation, the chart still works.
  assert.equal(paymentHistory(usd, [pay(11, 127400), pay(12, 128000)], 'PHP').cause, null);
  // Only the last 6, oldest first; fewer than 2 = no trend.
  const many = [1, 2, 3, 4, 5, 6, 7, 8].map((m) => pay(m, 100000 + m, 2000));
  assert.equal(paymentHistory(usd, many, 'PHP').points[0]!.amount, 100003);
  assert.equal(paymentHistory(usd, [pay(12, 1000, 2000)], 'PHP').lastChange, null);
});

// ───────────────────────── Interest ─────────────────────────

test('interest reminders: monthly on the last day or the 1st, at 9:00 AM', () => {
  const at = (d: Date) => [d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()];
  const fri = new Date(2026, 10, 27, 10); // Fri Nov 27, 2026, 10:00
  const last: InterestSchedule = { on: true, monthDay: 'last' };
  const first: InterestSchedule = { on: true, monthDay: 'first' };
  // Last day: 30, 31 and 28-day months. 1st: the following months.
  assert.deepEqual(interestReminderTimes(last, fri, 4).map(at), [[11, 30, 9, 0], [12, 31, 9, 0], [1, 31, 9, 0], [2, 28, 9, 0]]);
  assert.deepEqual(interestReminderTimes(first, fri, 2).map(at), [[12, 1, 9, 0], [1, 1, 9, 0]]);
  assert.deepEqual(interestReminderTimes({ on: false, monthDay: 'last' }, fri, 4), []);

  assert.deepEqual(at(lastInterestReminder(last, fri)!), [10, 31, 9, 0]);
  assert.deepEqual(at(lastInterestReminder(first, fri)!), [11, 1, 9, 0]);
  assert.equal(lastInterestReminder({ on: false, monthDay: 'last' }, fri), null);
});

test('interest reminder is due until the balance is checked', () => {
  const sch: InterestSchedule = { on: true, monthDay: 'last' };
  const since = new Date(2026, 9, 1).toISOString();
  const now = new Date(2026, 10, 27, 10);
  assert.equal(interestReminderDue({ since }, sch, now), true); // Oct 31 passed
  assert.equal(interestReminderDue({ since, checkedAt: new Date(2026, 10, 2).toISOString() }, sch, now), false);
  assert.equal(interestReminderDue({ since }, { on: false, monthDay: 'last' }, now), false);
  assert.equal(interestReminderDue({ since: new Date(2026, 10, 25).toISOString() }, sch, now), false);
});

test('interestScheduleOf: older weekly settings count as monthly', () => {
  assert.deepEqual(interestScheduleOf({ interestReminder: 'weekly', interestReminderMonthDay: 'first' }), { on: true, monthDay: 'first' });
  assert.deepEqual(interestScheduleOf({ interestReminder: 'off', interestReminderMonthDay: 'last' }), { on: false, monthDay: 'last' });
});

test('interestFor: yearly rate pro-rated by days', () => {
  // ₱100,000 at 4% for 30 days = ₱328.77.
  assert.equal(interestFor(10_000_000, { rate: 4 }, 30), 32877);
  assert.equal(interestFor(-500, { rate: 4 }, 30), 0);
  assert.equal(interestFor(10_000_000, { rate: 0 }, 30), 0);
});

test('monthProjection: whole current month at the current balance', () => {
  const interest = { rate: 4, since: new Date(2026, 0, 1).toISOString() };
  assert.equal(monthProjection(10_000_000, interest, new Date(2026, 10, 10)), 32877); // November: 30 days
});

test('planBalanceMatch: interest only when the difference looks like interest', () => {
  // About ₱58 expected, bank shows ₱61.40 more -> all interest.
  assert.deepEqual(planBalanceMatch(6140, 5800), { expected: 5800, interest: 6140, adjustment: 0, suspicious: false });
  // Missed ₱5,000 deposit: the expected interest is suggested, the rest is an adjustment.
  assert.deepEqual(planBalanceMatch(506_140, 5800), { expected: 5800, interest: 5800, adjustment: 500_340, suspicious: true });
  // Missed ₱4,939 expense: no interest suggested, all of it is an adjustment.
  assert.deepEqual(planBalanceMatch(-488_100, 5800), { expected: 5800, interest: 0, adjustment: -488_100, suspicious: true });
  // A small shortfall (fees, interest not paid yet) isn't suspicious.
  assert.deepEqual(planBalanceMatch(-500, 3000), { expected: 3000, interest: 0, adjustment: -500, suspicious: false });
  // No interest expected at all (e.g. matched again today): a small increase is an adjustment,
  // not interest (a missed ₱40 deposit isn't booked as interest); more is suspicious.
  assert.deepEqual(planBalanceMatch(4000, 0), { expected: 0, interest: 0, adjustment: 4000, suspicious: false });
  assert.deepEqual(planBalanceMatch(9000, 0), { expected: 0, interest: 0, adjustment: 9000, suspicious: true });
  // Up to 2x the expected amount is still interest (e.g. a promo rate).
  assert.equal(planBalanceMatch(11_000, 6000).suspicious, false);
  assert.equal(planBalanceMatch(19_000, 6000).suspicious, true);
  // Always: interest + adjustment = the difference.
  for (const [diff, expected] of [[6140, 5800], [506_140, 5800], [-488_100, 5800], [-500, 3000], [9000, 0]] as const) {
    const p = planBalanceMatch(diff, expected);
    assert.equal(p.interest + p.adjustment, diff);
  }
});

test('confirmEstimate: old interest estimates become ordinary interest entries', () => {
  const base = { id: '1', type: 'income' as const, amount: 5800, accountId: 'm', categoryId: 'inc-interest', date: '2026-10-31T04:00:00.000Z', createdAt: 'x', updatedAt: 'x', interestMonth: '2026-10' };
  const out = confirmEstimate({ ...base, estimated: true });
  assert.equal('estimated' in out, false);
  assert.deepEqual(out, base);
  // Anything else is left as is (same object).
  assert.equal(confirmEstimate(base), base);
});

test('accruedInterest counts from the latest of start, last match and last interest entry', () => {
  const now = new Date(2026, 10, 30);
  const interest = { rate: 4, since: new Date(2026, 0, 1).toISOString(), checkedAt: new Date(2026, 10, 15).toISOString() };
  assert.equal(accruedInterest(interest, 10_000_000, undefined, now), interestFor(10_000_000, interest, 15));
  assert.equal(accruedInterest(interest, 10_000_000, new Date(2026, 10, 20).toISOString(), now), interestFor(10_000_000, interest, 10));
  const base = { createdAt: 'x', updatedAt: 'x', type: 'income' as const, accountId: 'm' };
  const txs = [
    { ...base, id: '1', amount: 50, categoryId: 'inc-interest', date: '2026-10-31T04:00:00.000Z' },
    { ...base, id: '2', amount: 50, categoryId: 'inc-salary', date: '2026-11-15T04:00:00.000Z' },
  ];
  assert.equal(lastInterestDate(txs, 'm'), '2026-10-31T04:00:00.000Z');
  assert.equal(lastInterestDate(txs, 'other'), undefined);
});

test('migrateLegacyAdjustment: moves old "Others" adjustments to the adjustment category', () => {
  const inc = migrateLegacyAdjustment({ type: 'income' as const, categoryId: 'inc-others', note: 'Balance adjustment' });
  const exp = migrateLegacyAdjustment({ type: 'expense' as const, categoryId: 'exp-others', note: 'Balance adjustment' });
  assert.equal(inc.categoryId, 'inc-adjustment');
  assert.equal(exp.categoryId, 'exp-adjustment');
  assert.ok(isAdjustmentCategory(inc.categoryId) && isAdjustmentCategory(exp.categoryId));
  // Other notes or categories are left alone.
  assert.equal(migrateLegacyAdjustment({ type: 'expense' as const, categoryId: 'exp-others', note: 'Snacks' }).categoryId, 'exp-others');
  assert.equal(migrateLegacyAdjustment({ type: 'expense' as const, categoryId: 'exp-food', note: 'Balance adjustment' }).categoryId, 'exp-food');
});

test('subscriptionTitle appends the plan only when set', () => {
  assert.equal(subscriptionTitle({ name: 'ChatGPT', plan: 'Plus' }), 'ChatGPT Plus');
  assert.equal(subscriptionTitle({ name: 'Netflix' }), 'Netflix');
});

test('reorderSubset reorders only the given ids, in their existing slots', async () => {
  const { reorderSubset } = await import('../reorder.ts');
  const all = [{ id: 'e1' }, { id: 'i1' }, { id: 'e2' }, { id: 'sys' }, { id: 'e3' }, { id: 'i2' }];
  const out = reorderSubset(all, ['e3', 'e1', 'e2']).map((x) => x.id);
  assert.deepEqual(out, ['e3', 'i1', 'e1', 'sys', 'e2', 'i2']);
  // Unknown and duplicate ids are ignored.
  assert.deepEqual(reorderSubset(all, ['i2', 'nope', 'i1', 'i2']).map((x) => x.id), ['e1', 'i2', 'e2', 'sys', 'e3', 'i1']);
});

test('movePositions shifts the rows between from and to', async () => {
  const { movePositions, moveItem } = await import('../reorder.ts');
  assert.deepEqual(movePositions({ a: 0, b: 1, c: 2, d: 3 }, 0, 2), { a: 2, b: 0, c: 1, d: 3 });
  assert.deepEqual(movePositions({ a: 0, b: 1, c: 2, d: 3 }, 3, 1), { a: 0, b: 2, c: 3, d: 1 });
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(['a', 'b'], 0, 5), ['a', 'b']);
});

// ── Pockets ──

function pa(id: string, extra: Partial<Account> = {}): Account {
  return { id, providerId: 'maya', name: id, kind: 'ewallet', startingBalance: 0, currency: 'PHP', order: 0, archived: false, createdAt: '2026-01-01T00:00:00.000Z', ...extra };
}

test('withPocketsGrouped puts pockets right after their card', () => {
  const list = [pa('maya', { order: 0 }), pa('bpi', { order: 1, providerId: 'bpi' }), pa('sav', { order: 2, parentId: 'maya' }), pa('goal', { order: 3, parentId: 'maya' })];
  assert.deepEqual(withPocketsGrouped(list).map((a) => a.id), ['maya', 'sav', 'goal', 'bpi']);
  // An orphaned pocket stays visible as a top-level entry.
  assert.deepEqual(withPocketsGrouped([pa('x', { parentId: 'gone' })]).map((a) => a.id), ['x']);
});

test('accountLabel names pockets and the main balance', () => {
  const accounts = [pa('m', { name: 'Maya', mainPocketName: 'Wallet' }), pa('s', { name: 'Savings', parentId: 'm' }), pa('b', { name: 'BPI' })];
  assert.equal(accountLabel(accounts[1]!, accounts), 'Maya · Savings');
  assert.equal(accountLabel(accounts[0]!, accounts), 'Maya · Wallet');
  assert.equal(accountLabel(accounts[2]!, accounts), 'BPI');
  // Archived pockets don't make the card show its main pocket name.
  const archivedOnly = [accounts[0]!, { ...accounts[1]!, archived: true }];
  assert.equal(accountLabel(archivedOnly[0]!, archivedOnly), 'Maya');
});

test('groupBalance and spendableSplit', () => {
  const accounts = [pa('m'), pa('s', { parentId: 'm', spendable: false }), pa('old', { parentId: 'm', archived: true }), pa('b', { providerId: 'bpi' })];
  const balances = { m: 800, s: 2500, old: 99, b: 1000 };
  assert.equal(groupBalance('m', accounts, balances), 3300);
  assert.deepEqual(spendableSplit(accounts, balances), { spendable: 1800, saved: 2500 });
  assert.equal(computeTotalBalance(accounts, balances), 4300);
});

test('movableIntoPockets: same provider, top-level, no pockets of its own', () => {
  const accounts = [pa('m'), pa('m2'), pa('m3'), pa('p', { parentId: 'm3' }), pa('b', { providerId: 'bpi' }), pa('ar', { archived: true })];
  assert.deepEqual(movableIntoPockets(accounts, accounts[0]!).map((a) => a.id), ['m2']);
  assert.deepEqual(movableIntoPockets([pa('c', { providerId: 'cash' }), pa('c2', { providerId: 'cash' })], pa('c', { providerId: 'cash' })), []);
});

test('sanitizePocketLinks drops links it cannot honor', () => {
  const out = sanitizePocketLinks([pa('m'), pa('ok', { parentId: 'm' }), pa('nested', { parentId: 'ok' }), pa('lost', { parentId: 'nope' }), pa('self', { parentId: 'self' })]);
  assert.deepEqual(out.map((a) => a.parentId), [undefined, 'm', undefined, undefined, undefined]);
});
