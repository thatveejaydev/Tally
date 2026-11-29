/**
 * Unit tests for pure money/balance logic.
 * Run with: npm test   (uses Node's built-in test runner + type stripping)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances, computeTotalBalance, transactionEffectOnAccount } from '../balance.ts';
import { accountLabel, groupBalance, movableIntoPockets, sanitizePocketLinks, spendableSplit, withPocketsGrouped } from '../pockets.ts';
import { balanceAt, interestFor, interestReminderDue, interestReminderTimes, interestScheduleOf, isAdjustmentCategory, lastInterestReminder, type InterestSchedule, migrateLegacyAdjustment, monthProjection, pendingEstimates, periodsDue, planInterestTotal, planInterestUpdate } from '../interest.ts';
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
  // Paused / cancelled subscriptions never come due.
  assert.equal(pendingCount({ ...s, status: 'paused' }, today), 0);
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

test('firstIndexOnOrAfter skips past charges (resuming a paused subscription)', () => {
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
  assert.equal(plannedReminders({ ...s, status: 'cancelled' }).length, 0);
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
  const paid = { ...usd, homeRate: 90500 / 1549 }; // card was charged ₱905.00
  assert.equal(toHome(paid, 1549, 'PHP'), 90500);
  assert.equal(toHome(paid, 1999, 'PHP'), Math.round(1999 * (90500 / 1549))); // after a price change
  assert.equal(toHome(sub({ currency: 'PHP' }), 54900, 'PHP'), 54900);
  assert.equal(toHome(sub(), 54900, 'PHP'), 54900); // no currency = app currency
});

test('monthly total keeps unconverted currencies separate', () => {
  const total = totalMonthlyCost(
    [
      sub({ id: 'a', amount: 54900 }),
      sub({ id: 'b', currency: 'USD', amount: 1000, homeRate: 58 }),
      sub({ id: 'c', currency: 'USD', amount: 1200, cycle: 'yearly' }),
      sub({ id: 'd', currency: 'EUR', amount: 500 }),
      sub({ id: 'e', amount: 99900, status: 'cancelled' }),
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
  const usd = sub({ currency: 'USD', accountId: 'mari', homeRate: 60 });
  assert.equal(resolveRate(usd, 'PHP', fx({ manual: { USD: 59 } }))?.source, 'manual');
  const market = resolveRate(usd, 'PHP', fx({ markups: { 'mari:USD': 0.02 } }));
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

test('interest reminders: weekly on the chosen day, monthly last day or 1st, at the chosen time', () => {
  const at = (d: Date) => [d.getMonth() + 1, d.getDate(), d.getDay(), d.getHours(), d.getMinutes()];
  const sch = (p: Partial<InterestSchedule>): InterestSchedule => ({ freq: 'weekly', weekday: 6, monthDay: 'last', minutes: 540, ...p });
  const fri = new Date(2026, 10, 27, 10); // Fri Nov 27, 2026, 10:00
  assert.deepEqual(interestReminderTimes(sch({}), fri, 2).map(at), [[11, 28, 6, 9, 0], [12, 5, 6, 9, 0]]);
  assert.deepEqual(interestReminderTimes(sch({ weekday: 3, minutes: 20 * 60 + 30 }), fri, 1).map(at), [[12, 2, 3, 20, 30]]);
  // Same day: later today still counts, earlier today rolls to next week.
  assert.deepEqual(interestReminderTimes(sch({ weekday: 5, minutes: 11 * 60 }), fri, 1).map(at), [[11, 27, 5, 11, 0]]);
  assert.deepEqual(interestReminderTimes(sch({ weekday: 5, minutes: 8 * 60 }), fri, 1).map(at), [[12, 4, 5, 8, 0]]);
  // Monthly last day: 30, 31 and 28-day months. 1st: the following months.
  const md = (x: number[]) => [x[0], x[1]];
  assert.deepEqual(interestReminderTimes(sch({ freq: 'monthly' }), fri, 4).map(at).map(md), [[11, 30], [12, 31], [1, 31], [2, 28]]);
  assert.deepEqual(interestReminderTimes(sch({ freq: 'monthly', monthDay: 'first' }), fri, 2).map(at).map(md), [[12, 1], [1, 1]]);
  assert.deepEqual(interestReminderTimes(sch({ freq: 'off' }), fri, 4), []);

  assert.deepEqual(at(lastInterestReminder(sch({}), fri)!), [11, 21, 6, 9, 0]);
  assert.deepEqual(at(lastInterestReminder(sch({ freq: 'monthly' }), fri)!), [10, 31, 6, 9, 0]);
  assert.deepEqual(at(lastInterestReminder(sch({ freq: 'monthly', monthDay: 'first' }), fri)!), [11, 1, 0, 9, 0]);
  assert.equal(lastInterestReminder(sch({ freq: 'off' }), fri), null);
});

test('interest reminder is due until the balance is checked', () => {
  const sch = (p: Partial<InterestSchedule>): InterestSchedule => ({ freq: 'monthly', weekday: 6, monthDay: 'last', minutes: 540, ...p });
  const since = new Date(2026, 9, 1).toISOString();
  const now = new Date(2026, 10, 27, 10);
  assert.equal(interestReminderDue({ since }, sch({}), now), true); // Oct 31 passed
  assert.equal(interestReminderDue({ since, checkedAt: new Date(2026, 10, 2).toISOString() }, sch({}), now), false);
  assert.equal(interestReminderDue({ since, checkedAt: new Date(2026, 10, 20).toISOString() }, sch({ freq: 'weekly' }), now), true); // Sat Nov 21
  assert.equal(interestReminderDue({ since, checkedAt: new Date(2026, 10, 22).toISOString() }, sch({ freq: 'weekly' }), now), false);
  assert.equal(interestReminderDue({ since }, sch({ freq: 'off' }), now), false);
  assert.equal(interestReminderDue({ since: new Date(2026, 10, 25).toISOString() }, sch({ freq: 'weekly' }), now), false);
});

test('interestScheduleOf clamps bad values', () => {
  const s = interestScheduleOf({ interestReminder: 'weekly', interestReminderWeekday: 9, interestReminderMonthDay: 'last', interestReminderMinutes: 5000 });
  assert.equal(s.weekday, 2);
  assert.equal(s.minutes, 1439);
});

test('interestFor: yearly rate pro-rated by days', () => {
  // ₱100,000 at 4% for 30 days = ₱328.77.
  assert.equal(interestFor(10_000_000, { rate: 4 }, 30), 32877);
  assert.equal(interestFor(-500, { rate: 4 }, 30), 0);
  assert.equal(interestFor(10_000_000, { rate: 0 }, 30), 0);
});

test('periodsDue: first month counts from the start day; current month only on its last day', () => {
  const interest = { rate: 4, since: new Date(2026, 9, 21, 15).toISOString() };
  // Oct 21 → Oct 31 = 11 days; Nov isn't due until Nov 30.
  const p1 = periodsDue(interest, new Date(2026, 10, 15, 10));
  assert.deepEqual(p1.map((p) => [p.month, p.days]), [['2026-10', 11]]);
  const p2 = periodsDue(interest, new Date(2026, 10, 30, 8));
  assert.deepEqual(p2.map((p) => [p.month, p.days]), [['2026-10', 11], ['2026-11', 30]]);
  assert.equal(p2[1]!.postAt.getDate(), 30);
  // Already posted through October: only November.
  assert.deepEqual(periodsDue({ ...interest, postedThrough: '2026-10' }, new Date(2026, 10, 30, 8)).map((p) => p.month), ['2026-11']);
  assert.deepEqual(periodsDue({ ...interest, postedThrough: '2026-11' }, new Date(2026, 10, 30, 8)), []);
});

test('monthProjection: whole current month at the current balance', () => {
  const interest = { rate: 4, since: new Date(2026, 0, 1).toISOString() };
  assert.equal(monthProjection(10_000_000, interest, new Date(2026, 10, 10)), 32877); // November: 30 days
});

test('planInterestUpdate: positive difference tops up the latest estimate', () => {
  const plan = planInterestUpdate(218, [{ id: 'a', amount: 4000 }]);
  assert.deepEqual(plan, { update: [{ id: 'a', amount: 4218 }], remove: [], addInterest: 0, adjustment: 0 });
  assert.equal(planInterestTotal(plan), 4218);
});

test('planInterestUpdate: no estimates → new interest entry', () => {
  assert.deepEqual(planInterestUpdate(500, []), { update: [], remove: [], addInterest: 500, adjustment: 0 });
});

test('planInterestUpdate: negative difference eats estimates newest first, rest is an adjustment', () => {
  const est = [{ id: 'oct', amount: 3000 }, { id: 'nov', amount: 4000 }];
  assert.deepEqual(planInterestUpdate(-1000, est), { update: [{ id: 'oct', amount: 3000 }, { id: 'nov', amount: 3000 }], remove: [], addInterest: 0, adjustment: 0 });
  assert.deepEqual(planInterestUpdate(-9000, est), { update: [], remove: ['oct', 'nov'], addInterest: 0, adjustment: -2000 });
  // Zero difference confirms the estimates as they are.
  assert.deepEqual(planInterestUpdate(0, est).update, [{ id: 'oct', amount: 3000 }, { id: 'nov', amount: 4000 }]);
});

test('balanceAt and pendingEstimates', () => {
  const acc = { id: 'm', providerId: 'maribank', name: 'MariBank', kind: 'savings' as const, startingBalance: 1000, currency: 'PHP', order: 0, archived: false, createdAt: '2026-01-01T00:00:00.000Z' };
  const base = { createdAt: 'x', updatedAt: 'x' };
  const txs = [
    { ...base, id: '1', type: 'income' as const, amount: 500, accountId: 'm', date: '2026-11-10T00:00:00.000Z' },
    { ...base, id: '2', type: 'income' as const, amount: 40, accountId: 'm', date: '2026-11-30T04:00:00.000Z', interestMonth: '2026-11', estimated: true },
    { ...base, id: '3', type: 'income' as const, amount: 30, accountId: 'm', date: '2026-10-31T04:00:00.000Z', interestMonth: '2026-10' },
  ];
  assert.equal(balanceAt(acc, txs, new Date('2026-11-15T00:00:00.000Z')), 1530);
  assert.deepEqual(pendingEstimates(txs, 'm').map((t) => t.id), ['2']);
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
