/**
 * Pure subscription scheduling helpers (no React, no stores) so they can be unit tested.
 *
 * Regular charges are numbered 0, 1, 2… from the anchor date. `nextIndex` is the first
 * unresolved regular charge. Reopened charges keep their original dates alongside the schedule.
 * A charge is "due" once its day has arrived;
 * nothing is recorded until the user confirms it.
 */
import { addMonths, addWeeks, differenceInCalendarDays, endOfDay, format, setHours, startOfDay, startOfMonth, subDays } from 'date-fns';
import type { BillingCycle, Subscription, Transaction } from '../types/models';
import { billingDayKey, parseBillingDay } from './dates.ts';

type Schedule = Pick<Subscription, 'anchorDate' | 'cycle' | 'interval'>;

const CYCLE_MONTHS: Record<Exclude<BillingCycle, 'weekly'>, number> = { monthly: 1, quarterly: 3, yearly: 12 };

/** Older data had separate 'paused' and 'cancelled' statuses; both now mean 'stopped'. */
export function migrateSubscription(sub: Subscription): Subscription {
  const status = sub.status as string;
  return status === 'paused' || status === 'cancelled' ? { ...sub, status: 'stopped' } : sub;
}

/** Interpret legacy ISO timestamps in the device's timezone at migration time. */
export function migrateBillingDates(sub: Subscription): Subscription {
  return {
    ...sub,
    anchorDate: billingDayKey(sub.anchorDate),
    ...(sub.trialEndsAt === undefined ? null : { trialEndsAt: billingDayKey(sub.trialEndsAt) }),
    ...(sub.reopenedChargeDates === undefined ? null : {
      reopenedChargeDates: [...new Set(sub.reopenedChargeDates.map(billingDayKey))].sort(),
    }),
  };
}

/** Date of charge #index. Always computed from the anchor, so month-end dates don't drift. */
export function chargeDate(sub: Schedule, index: number): Date {
  const anchor = parseBillingDay(sub.anchorDate);
  const steps = Math.max(1, Math.round(sub.interval)) * index;
  return sub.cycle === 'weekly' ? addWeeks(anchor, steps) : addMonths(anchor, CYCLE_MONTHS[sub.cycle] * steps);
}

export function nextChargeDate(sub: Subscription): Date {
  const scheduled = chargeDate(sub, sub.nextIndex);
  const reopened = sub.reopenedChargeDates?.[0];
  if (reopened && startOfDay(parseBillingDay(reopened)) < startOfDay(scheduled)) return parseBillingDay(reopened);
  return scheduled;
}

/** Resolves just the oldest charge, merging any reopened date that matches the schedule. */
export function resolveNextCharge(sub: Subscription): Pick<Subscription, 'nextIndex' | 'reopenedChargeDates'> {
  const day = startOfDay(nextChargeDate(sub)).getTime();
  return {
    nextIndex: sub.nextIndex + Number(startOfDay(chargeDate(sub, sub.nextIndex)).getTime() === day),
    reopenedChargeDates: sub.reopenedChargeDates?.filter((date) => startOfDay(parseBillingDay(date)).getTime() !== day),
  };
}

/** First charge index whose calendar day is on or after `day`. */
export function firstIndexOnOrAfter(sub: Schedule, day: Date): number {
  const target = startOfDay(day);
  const anchor = parseBillingDay(sub.anchorDate);
  const interval = Math.max(1, Math.round(sub.interval));
  if (sub.cycle === 'weekly') return Math.max(0, Math.ceil(differenceInCalendarDays(target, anchor) / (7 * interval)));
  const monthDelta = (target.getFullYear() - anchor.getFullYear()) * 12 + target.getMonth() - anchor.getMonth();
  const index = Math.max(0, Math.floor(monthDelta / (CYCLE_MONTHS[sub.cycle] * interval)));
  return index + Number(startOfDay(chargeDate(sub, index)) < target);
}

/** Number of charges whose day has arrived but that haven't been paid or skipped. */
export function pendingCount(sub: Subscription, now: Date = new Date()): number {
  if (sub.status !== 'active') return 0;
  return unresolvedCountBefore(sub, endOfDay(now).getTime() + 1);
}

function unresolvedCountBefore(sub: Subscription, limit: number): number {
  const indexAtLimit = firstIndexOnOrAfter(sub, new Date(limit));
  const end = indexAtLimit + Number(chargeDate(sub, indexAtLimit).getTime() < limit);
  const days = new Set<number>();
  for (const value of sub.reopenedChargeDates ?? []) {
    const date = parseBillingDay(value);
    if (date.getTime() >= limit) continue;
    const index = firstIndexOnOrAfter(sub, date);
    if (index < sub.nextIndex || index >= end || differenceInCalendarDays(chargeDate(sub, index), date) !== 0) {
      days.add(startOfDay(date).getTime());
    }
  }
  return Math.max(0, end - sub.nextIndex) + days.size;
}

export interface DueCharge {
  subscription: Subscription;
  /** The oldest unresolved charge. Resolving it reveals the next one. */
  date: Date;
  /** Including this one. */
  pendingCount: number;
}

/** Oldest due charge per active subscription, oldest first. */
export function dueCharges(subs: readonly Subscription[], now: Date = new Date()): DueCharge[] {
  const out: DueCharge[] = [];
  for (const s of subs) {
    const count = pendingCount(s, now);
    if (count > 0) out.push({ subscription: s, date: nextChargeDate(s), pendingCount: count });
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export interface UpcomingCharge {
  subscription: Subscription;
  date: Date;
  daysAway: number;
}

/** Active subscriptions whose next charge is not due yet but falls within `days` days. */
export function upcomingCharges(subs: readonly Subscription[], days: number, now: Date = new Date()): UpcomingCharge[] {
  const out: UpcomingCharge[] = [];
  for (const s of subs) {
    if (s.status !== 'active' || pendingCount(s, now) > 0) continue;
    const date = nextChargeDate(s);
    const daysAway = differenceInCalendarDays(date, now);
    if (daysAway <= days) out.push({ subscription: s, date, daysAway });
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export interface RemindedCharge extends UpcomingCharge {
  /** The charge is the end of a free trial. */
  trial: boolean;
}

/**
 * Upcoming (not yet due) charges whose phone reminder has gone off, so the in-app list matches
 * the notifications: from `remindDaysBefore` days ahead, or from the day before a trial ends,
 * each from the reminder `hour` on (the time the phone notification fires), not from midnight.
 * Nothing when the subscription's reminders are off.
 */
export function remindedCharges(subs: readonly Subscription[], now: Date = new Date(), hour: number = REMINDER_HOUR): RemindedCharge[] {
  const out: RemindedCharge[] = [];
  const firedBy = (day: Date) => setHours(startOfDay(day), hour).getTime() <= now.getTime();
  for (const s of subs) {
    if (s.status !== 'active' || !s.remindersEnabled || pendingCount(s, now) > 0) continue;
    if (isInTrial(s, now) && s.trialEndsAt) {
      const end = parseBillingDay(s.trialEndsAt);
      const daysAway = differenceInCalendarDays(end, now);
      if (daysAway <= 1 && firedBy(subDays(end, 1))) {
        out.push({ subscription: s, date: end, daysAway, trial: true });
        continue;
      }
    }
    const date = nextChargeDate(s);
    const daysAway = differenceInCalendarDays(date, now);
    if (daysAway >= 1 && daysAway <= s.remindDaysBefore && firedBy(subDays(date, s.remindDaysBefore))) {
      out.push({ subscription: s, date, daysAway, trial: false });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Average cost per month, in centavos (yearly ÷ 12, weekly × 52 ÷ 12…). */
export function monthlyCost(sub: Pick<Subscription, 'amount' | 'cycle' | 'interval'>): number {
  const interval = Math.max(1, Math.round(sub.interval));
  const perMonth = sub.cycle === 'weekly' ? (sub.amount * 52) / 12 : sub.amount / CYCLE_MONTHS[sub.cycle];
  return Math.round(perMonth / interval);
}

// ───────────────────────── Currencies ─────────────────────────

/** Currency the subscription's price is in (falls back to the app currency). */
export function subscriptionCurrency(sub: Pick<Subscription, 'currency'>, home: string): string {
  return sub.currency ?? home;
}

/** Name plus tier when set, e.g. "ChatGPT Plus". */
export function subscriptionTitle(sub: Pick<Subscription, 'name' | 'plan'>): string {
  return sub.plan ? `${sub.name} ${sub.plan}` : sub.name;
}

export function isForeign(sub: Pick<Subscription, 'currency'>, home: string): boolean {
  return subscriptionCurrency(sub, home) !== home;
}

// ───────────────────────── Exchange rates ─────────────────────────

/** Exchange-rate data (see store/fxStore). Plain data so these helpers stay pure. */
export interface FxSnapshot {
  /** The currency the market rates are quoted against (the app currency when they were fetched). */
  base: string | null;
  /** App-currency units per 1 unit of each currency, mid-market, fetched daily. */
  market: Record<string, number>;
  /** ISO time of the last successful fetch. */
  fetchedAt: string | null;
  /**
   * Rates the user typed in, by pairKey(currency, appCurrency): app-currency units per 1 unit of
   * the currency. They win over everything else, but only for the app currency they were set in.
   */
  manual: Record<string, number>;
  /** Learned card markup over the market rate, by markupKey() (0.012 = +1.2%). */
  markups: Record<string, number>;
}

export const EMPTY_FX: FxSnapshot = { base: null, market: {}, fetchedAt: null, manual: {}, markups: {} };

/** Key of a user-set rate: `currency` priced in `home` (the app currency), e.g. "USD:PHP". */
export function pairKey(currency: string, home: string): string {
  return `${currency}:${home}`;
}

/** Key of a learned card markup for `currency` charged in `home`. */
export function markupKey(accountId: string, currency: string, home: string): string {
  return `${accountId}:${currency}:${home}`;
}

/** Where a user rate from an older version waits for confirmation (its app currency is unknown). */
export function legacyManualKey(currency: string): string {
  return `legacy:${currency}`;
}

/** A set-aside older rate for `currency`, shown in Exchange rates to confirm. Not used for estimates. */
export function legacyManualRate(fx: Pick<FxSnapshot, 'manual'>, currency: string): number | undefined {
  const r = fx.manual[legacyManualKey(currency)];
  return r !== undefined && r > 0 ? r : undefined;
}

/** The rate the user set for `currency` in the app currency `home`, if any. */
export function manualRate(fx: Pick<FxSnapshot, 'manual'>, currency: string, home: string): number | undefined {
  const r = fx.manual[pairKey(currency, home)];
  return r !== undefined && r > 0 ? r : undefined;
}

/**
 * Older versions stored user rates by currency alone ("USD") and markups by card and currency
 * ("card:USD"), with no app currency, which can't be established afterwards: manual rates are set aside
 * under legacyManualKey() for the user to confirm, learned markups are dropped (relearned on the
 * next payment). Nothing is guessed. Already-scoped entries are kept.
 */
export function setAsideLegacyFx(fx: Pick<FxSnapshot, 'manual' | 'markups'>): Pick<FxSnapshot, 'manual' | 'markups'> | null {
  let changed = false;
  const manual: Record<string, number> = {};
  for (const [k, v] of Object.entries(fx.manual)) {
    if (k.includes(':')) manual[k] = v;
    else {
      changed = true;
      manual[legacyManualKey(k)] ??= v;
    }
  }
  const markups: Record<string, number> = {};
  for (const [k, v] of Object.entries(fx.markups)) {
    if (k.split(':').length >= 3) markups[k] = v;
    else changed = true;
  }
  return changed ? { manual, markups } : null;
}

export type RateSource = 'manual' | 'market' | 'payment';

export interface ResolvedRate {
  /** App-currency units per 1 unit of the subscription's currency. */
  rate: number;
  source: RateSource;
  /** Card markup included in `rate` (market source only). */
  markup: number;
}

type Convertible = Pick<Subscription, 'currency' | 'homeRate' | 'homeRateCurrency' | 'accountId'>;

/**
 * Best available rate for a foreign-currency subscription:
 * 1. a rate the user set, 2. today's market rate plus what this card usually adds,
 * 3. the rate implied by the last payment. Null when nothing is known.
 */
export function resolveRate(sub: Convertible, home: string, fx: FxSnapshot = EMPTY_FX): ResolvedRate | null {
  const cur = subscriptionCurrency(sub, home);
  if (cur === home) return { rate: 1, source: 'manual', markup: 0 };
  const manual = manualRate(fx, cur, home);
  if (manual !== undefined) return { rate: manual, source: 'manual', markup: 0 };
  const market = fx.base === home ? fx.market[cur] : undefined;
  if (market !== undefined && market > 0) {
    const markup = fx.markups[markupKey(sub.accountId, cur, home)] ?? 0;
    return { rate: market * (1 + markup), source: 'market', markup };
  }
  // The last payment's rate only counts in the app currency it was paid in.
  if (sub.homeRate !== undefined && sub.homeRate > 0 && sub.homeRateCurrency === home) {
    return { rate: sub.homeRate, source: 'payment', markup: 0 };
  }
  return null;
}

/** Converts an amount in the subscription's currency to the app currency (null = no rate known). */
export function toHome(sub: Convertible, amount: number, home: string, fx?: FxSnapshot): number | null {
  if (!isForeign(sub, home)) return amount;
  const r = resolveRate(sub, home, fx);
  return r ? Math.round(amount * r.rate) : null;
}

/** Expected charge in the app currency (null = foreign with no rate known). */
export function estimatedHomeAmount(sub: Subscription, home: string, fx?: FxSnapshot): number | null {
  return toHome(sub, sub.amount, home, fx);
}

/** Card markup implied by a payment: what was charged vs. the market rate. Clamped to a sane range. */
export function impliedMarkup(charged: number, price: number, market: number): number | null {
  if (charged <= 0 || price <= 0 || market <= 0) return null;
  const m = charged / (price * market) - 1;
  return Math.min(0.2, Math.max(-0.05, m));
}

export interface MonthlyTotal {
  /** App-currency total of everything that can be converted. */
  total: number;
  /** Foreign subscriptions never paid yet, summed per currency (in that currency). */
  unconverted: { currency: string; amount: number }[];
}

/** Monthly cost of all active subscriptions, in the app currency where possible. */
export function totalMonthlyCost(subs: readonly Subscription[], home: string, fx?: FxSnapshot): MonthlyTotal {
  let total = 0;
  const rest = new Map<string, number>();
  for (const s of subs) {
    if (s.status !== 'active') continue;
    const perMonth = monthlyCost(s);
    const converted = toHome(s, perMonth, home, fx);
    if (converted !== null) total += converted;
    else {
      const cur = subscriptionCurrency(s, home);
      rest.set(cur, (rest.get(cur) ?? 0) + perMonth);
    }
  }
  return { total, unconverted: [...rest].map(([currency, amount]) => ({ currency, amount })) };
}

/** "Monthly", "Every 2 weeks", "Yearly"… */
export function cycleLabel(cycle: BillingCycle, interval: number): string {
  const n = Math.max(1, Math.round(interval));
  if (n === 1) return { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' }[cycle];
  const unit = { weekly: 'weeks', monthly: 'months', quarterly: 'quarters', yearly: 'years' }[cycle];
  return `Every ${n} ${unit}`;
}

/** Short unit for prices: "/mo", "/yr", "/2 wk"… */
export function cycleSuffix(cycle: BillingCycle, interval: number): string {
  const n = Math.max(1, Math.round(interval));
  const unit = { weekly: 'wk', monthly: 'mo', quarterly: 'qtr', yearly: 'yr' }[cycle];
  return n === 1 ? `/${unit}` : `/${n} ${unit}`;
}

export function isInTrial(sub: Subscription, now: Date = new Date()): boolean {
  return sub.trialEndsAt !== undefined && startOfDay(parseBillingDay(sub.trialEndsAt)).getTime() >= startOfDay(now).getTime();
}

/** "Today", "Tomorrow", "In 3 days", "2 days ago", "Dec 12". */
export function relativeDay(date: Date, now: Date = new Date()): string {
  const d = differenceInCalendarDays(date, now);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d > 1 && d <= 7) return `In ${d} days`;
  if (d < -1 && d >= -30) return `${-d} days ago`;
  return format(date, now.getFullYear() === date.getFullYear() ? 'MMM d' : 'MMM d, yyyy');
}

/** relativeDay() for use mid-sentence: "due tomorrow", "due in 3 days", "due Dec 12". */
export function relativeDayInline(date: Date, now: Date = new Date()): string {
  const s = relativeDay(date, now);
  return /^(Today|Tomorrow|Yesterday|In )/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

// ───────────────────────── This month ─────────────────────────

export interface MonthForecast {
  /** Confirmed subscription payments this month (exact, app currency). */
  paid: { total: number; count: number };
  /** Charges still to confirm this month, including overdue ones from earlier months. */
  due: {
    /** App-currency total of the charges that could be converted. */
    total: number;
    count: number;
    /** True when part of `total` comes from an exchange rate. */
    estimated: boolean;
    /** Foreign charges with no rate known, per currency (in that currency). */
    unconverted: { currency: string; amount: number }[];
  };
  /** paid + due.total */
  total: number;
  estimated: boolean;
}

export function monthForecast(
  subs: readonly Subscription[],
  transactions: readonly Transaction[],
  home: string,
  fx?: FxSnapshot,
  now: Date = new Date(),
): MonthForecast {
  const start = startOfMonth(now).getTime();
  const end = addMonths(startOfMonth(now), 1).getTime();

  let paidTotal = 0;
  let paidCount = 0;
  for (const t of transactions) {
    if (t.type !== 'expense' || t.subscriptionId === undefined) continue;
    const at = new Date(t.date).getTime();
    if (at < start || at >= end) continue;
    paidTotal += t.amount;
    paidCount += 1;
  }

  let dueTotal = 0;
  let dueCount = 0;
  let estimated = false;
  const rest = new Map<string, number>();
  for (const s of subs) {
    if (s.status !== 'active') continue;
    const foreign = isForeign(s, home);
    const converted = toHome(s, s.amount, home, fx);
    const count = unresolvedCountBefore(s, end);
    if (count === 0) continue;
    dueCount += count;
    if (converted === null) {
      const cur = subscriptionCurrency(s, home);
      rest.set(cur, (rest.get(cur) ?? 0) + s.amount * count);
    } else {
      dueTotal += converted * count;
      if (foreign) estimated = true;
    }
  }

  return {
    paid: { total: paidTotal, count: paidCount },
    due: {
      total: dueTotal,
      count: dueCount,
      estimated,
      unconverted: [...rest].map(([currency, amount]) => ({ currency, amount })),
    },
    total: paidTotal + dueTotal,
    estimated,
  };
}

export interface CardShortfall {
  accountId: string;
  /** Still due on this card this month (app currency; estimated for other currencies). */
  due: number;
  /** How much the balance is short of `due`. */
  short: number;
  /** Names of the subscriptions still due on it, soonest first. */
  names: string[];
}

/**
 * Cards whose balance won't cover the subscription charges still due this month.
 * Charges with no known exchange rate are left out, as are cards in `ignore` (e.g. credit cards,
 * where a charge adds to what's owed instead of needing money on the card). Biggest gap first.
 */
export function monthShortfalls(
  subs: readonly Subscription[],
  balances: Readonly<Record<string, number>>,
  home: string,
  fx?: FxSnapshot,
  now: Date = new Date(),
  ignore: ReadonlySet<string> = new Set(),
): CardShortfall[] {
  const end = addMonths(startOfMonth(now), 1).getTime();
  const byCard = new Map<string, { due: number; items: { name: string; at: number }[] }>();
  for (const s of subs) {
    if (s.status !== 'active' || !s.accountId || ignore.has(s.accountId)) continue;
    const count = unresolvedCountBefore(s, end);
    const converted = toHome(s, s.amount, home, fx);
    if (count === 0 || converted === null) continue;
    const entry = byCard.get(s.accountId) ?? { due: 0, items: [] };
    entry.due += converted * count;
    entry.items.push({ name: s.name, at: nextChargeDate(s).getTime() });
    byCard.set(s.accountId, entry);
  }
  const out: CardShortfall[] = [];
  for (const [accountId, { due, items }] of byCard) {
    const short = due - (balances[accountId] ?? 0);
    if (short > 0) out.push({ accountId, due, short, names: items.sort((a, b) => a.at - b.at).map((i) => i.name) });
  }
  return out.sort((a, b) => b.short - a.short);
}

// ───────────────────────── Payment history ─────────────────────────

export interface PaymentPoint {
  id: string;
  date: Date;
  /** What the card was charged (app currency). */
  amount: number;
  /** Provider price in the subscription's currency, when it was recorded. */
  price?: number;
}

export type PriceCause =
  /** Provider price is the same; only the exchange rate moved (foreign currency). */
  | { kind: 'rate'; price: number; since: Date }
  /** The provider changed the price (in the subscription's currency). */
  | { kind: 'price'; from: number; to: number };

export interface PaymentHistory {
  /** Oldest first, at most `limit`. */
  points: PaymentPoint[];
  average: number;
  /** Last payment vs. the one before. */
  lastChange: { amount: number; pct: number } | null;
  /** Last payment vs. the first one shown. */
  sinceFirst: { pct: number; from: Date } | null;
  cause: PriceCause | null;
}

/** The last few payments of a subscription, with what changed and why. */
export function paymentHistory(
  sub: Subscription,
  transactions: readonly Transaction[],
  home: string,
  limit = 6,
): PaymentHistory {
  const points: PaymentPoint[] = transactions
    .filter((t) => t.type === 'expense' && t.subscriptionId === sub.id)
    .map((t) => ({
      id: t.id,
      date: new Date(t.date),
      amount: t.amount,
      ...(t.subscriptionPrice !== undefined ? { price: t.subscriptionPrice } : null),
    }))
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .slice(-limit);

  const n = points.length;
  const average = n > 0 ? Math.round(points.reduce((sum, p) => sum + p.amount, 0) / n) : 0;
  if (n < 2) return { points, average, lastChange: null, sinceFirst: null, cause: null };

  const last = points[n - 1]!;
  const prev = points[n - 2]!;
  const first = points[0]!;
  const lastChange = { amount: last.amount - prev.amount, pct: prev.amount > 0 ? (last.amount - prev.amount) / prev.amount : 0 };
  const sinceFirst = { pct: first.amount > 0 ? (last.amount - first.amount) / first.amount : 0, from: first.date };

  let cause: PriceCause | null = null;
  if (isForeign(sub, home)) {
    if (last.price !== undefined && prev.price !== undefined) {
      if (last.price !== prev.price) cause = { kind: 'price', from: prev.price, to: last.price };
      else if (last.amount !== prev.amount) {
        // How far back the provider price has stayed the same.
        let i = n - 1;
        while (i > 0 && points[i - 1]!.price === last.price) i--;
        cause = { kind: 'rate', price: last.price, since: points[i]!.date };
      }
    }
  } else if (last.amount !== prev.amount) {
    cause = { kind: 'price', from: prev.amount, to: last.amount };
  }
  return { points, average, lastChange, sinceFirst, cause };
}

// ───────────────────────── Sorting ─────────────────────────

export type SubscriptionSort = 'due' | 'priceAsc' | 'priceDesc';

export const SUBSCRIPTION_SORTS: { value: SubscriptionSort; label: string }[] = [
  { value: 'due', label: 'Due soonest' },
  { value: 'priceAsc', label: 'Price: low to high' },
  { value: 'priceDesc', label: 'Price: high to low' },
];

/**
 * Sorts by next charge date, or by price per charge. Prices in different currencies are
 * compared in the app currency when a rate is known; ties fall back to due date, then name.
 */
export function sortSubscriptions(
  subs: readonly Subscription[],
  sort: SubscriptionSort,
  home: string,
  fx?: FxSnapshot,
): Subscription[] {
  const due = (s: Subscription) => nextChargeDate(s).getTime();
  const price = (s: Subscription) => toHome(s, s.amount, home, fx) ?? s.amount;
  const byDue = (a: Subscription, b: Subscription) => due(a) - due(b) || a.name.localeCompare(b.name);
  return [...subs].sort((a, b) => {
    if (sort === 'due') return byDue(a, b);
    const diff = price(a) - price(b);
    return (sort === 'priceAsc' ? diff : -diff) || byDue(a, b);
  });
}

// ───────────────────────── Reminders ─────────────────────────

/** Default hour (0-23) reminders go off; Settings → Reminders can change it. */
export const REMINDER_HOUR = 9;

export type ReminderKind = 'due' | 'advance' | 'trial';

export interface PlannedReminder {
  /** Stable, unique per subscription + charge + kind. */
  id: string;
  subscriptionId: string;
  kind: ReminderKind;
  /** When the notification fires. */
  fireAt: Date;
  /** The charge it's about. */
  chargeDate: Date;
}

/**
 * Reminders for the next `perSubscription` future charges of an active subscription:
 * one at `hour` (default REMINDER_HOUR) on the billing day, one `remindDaysBefore` days earlier, and one the
 * day before a free trial ends. Only times after `now` are returned.
 */
export function plannedReminders(sub: Subscription, now: Date = new Date(), perSubscription = 2, hour: number = REMINDER_HOUR): PlannedReminder[] {
  if (sub.status !== 'active' || !sub.remindersEnabled) return [];
  const out: PlannedReminder[] = [];
  const at = (d: Date) => setHours(startOfDay(d), hour);
  const trialEnd = isInTrial(sub, now) && sub.trialEndsAt ? parseBillingDay(sub.trialEndsAt) : null;

  if (trialEnd) {
    const fireAt = at(subDays(trialEnd, 1));
    if (fireAt > now) out.push({ id: `${sub.id}:trial`, subscriptionId: sub.id, kind: 'trial', fireAt, chargeDate: trialEnd });
  }

  // Start from the first charge that hasn't happened yet (already-due ones are shown in the app).
  const first = Math.max(sub.nextIndex, firstIndexOnOrAfter(sub, now));
  const dates = new Map<number, { date: Date; key: number | string }>();
  const today = startOfDay(now).getTime();
  for (const value of sub.reopenedChargeDates ?? []) {
    const date = parseBillingDay(value);
    const day = startOfDay(date).getTime();
    if (day >= today) dates.set(day, { date, key: value });
  }
  for (let index = first; index < first + perSubscription; index++) {
    const date = chargeDate(sub, index);
    dates.set(startOfDay(date).getTime(), { date, key: index });
  }
  const next = [...dates.values()].sort((a, b) => a.date.getTime() - b.date.getTime()).slice(0, perSubscription);
  for (const { date, key } of next) {
    const dayOf = at(date);
    if (dayOf > now) out.push({ id: `${sub.id}:${key}:due`, subscriptionId: sub.id, kind: 'due', fireAt: dayOf, chargeDate: date });
    // The trial reminder already covers the day before the first post-trial charge.
    const coveredByTrial = trialEnd !== null && differenceInCalendarDays(date, trialEnd) === 0 && sub.remindDaysBefore === 1;
    if (sub.remindDaysBefore > 0 && !coveredByTrial) {
      const fireAt = at(subDays(date, sub.remindDaysBefore));
      if (fireAt > now) out.push({ id: `${sub.id}:${key}:advance`, subscriptionId: sub.id, kind: 'advance', fireAt, chargeDate: date });
    }
  }
  return out;
}
