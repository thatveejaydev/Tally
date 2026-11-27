/**
 * Unit tests for pure money/balance logic.
 * Run with: npm test   (uses Node's built-in test runner + type stripping)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances, computeTotalBalance, transactionEffectOnAccount } from '../balance.ts';
import { parseToCentavos, sanitizeAmountInput, centavosToInput, formatCentavosPlain } from '../money.ts';
import {
  chargeDate,
  dueCharges,
  firstIndexOnOrAfter,
  monthlyCost,
  pendingCount,
  impliedMarkup,
  monthForecast,
  paymentHistory,
  plannedReminders,
  resolveRate,
  sortSubscriptions,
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
