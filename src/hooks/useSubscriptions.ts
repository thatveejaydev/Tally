import { useCallback, useMemo } from 'react';
import { useClock } from './useClock';
import {
  dueCharges,
  nextChargeDate,
  subscriptionCurrency,
  toHome,
  remindedCharges,
  upcomingCharges,
  type FxSnapshot,
  type MonthlyTotal,
  type DueCharge,
  type RemindedCharge,
  type UpcomingCharge,
} from '../lib/subscriptions';
import { useFxStore } from '../store/fxStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useMoney } from './useMoney';
import type { Subscription } from '../types/models';

/** Today's date, refreshed at midnight while open and on returning to the foreground on a new day. */
export function useToday(): Date {
  return useClock();
}

export interface SortedSubscriptions {
  /** Active, soonest next charge first. */
  active: Subscription[];
  /** Stopped, by name. */
  stopped: Subscription[];
  all: Subscription[];
}

export function useSortedSubscriptions(): SortedSubscriptions {
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  return useMemo(() => {
    const byNext = [...subs].sort((a, b) => nextChargeDate(a).getTime() - nextChargeDate(b).getTime());
    const byName = [...subs].sort((a, b) => a.name.localeCompare(b.name));
    return {
      active: byNext.filter((s) => s.status === 'active'),
      stopped: byName.filter((s) => s.status === 'stopped'),
      all: byName,
    };
  }, [subs]);
}

/** Charges waiting for confirmation (oldest unresolved one per subscription). */
export function useDueCharges(): DueCharge[] {
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const today = useToday();
  return useMemo(() => dueCharges(subs, today), [subs, today]);
}

/** Total number of unresolved charges (a subscription can have several after a long gap). */
export function useDueCount(): number {
  const due = useDueCharges();
  return useMemo(() => due.reduce((n, d) => n + d.pendingCount, 0), [due]);
}

export function useUpcomingCharges(days: number): UpcomingCharge[] {
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const today = useToday();
  return useMemo(() => upcomingCharges(subs, days, today), [subs, days, today]);
}

/** Upcoming charges whose phone reminder has already gone off (what the bell lists). */
export function useRemindedCharges(): RemindedCharge[] {
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  const hour = useSettingsStore((s) => s.reminderHour);
  // Also ticks at the reminder hour, when the phone notifications fire.
  const now = useClock(hour);
  return useMemo(() => remindedCharges(subs, now, hour), [subs, now, hour]);
}

/** Formats an amount in a subscription's own currency (e.g. "$15.49" for a USD plan). */
export function useSubscriptionMoney() {
  const money = useMoney();
  const home = useSettingsStore((s) => s.currency);
  return useCallback(
    (sub: Subscription, amount: number = sub.amount, opts: { mask?: boolean } = {}) =>
      money(amount, { ...opts, currency: subscriptionCurrency(sub, home) }),
    [money, home],
  );
}

/**
 * Formats a monthly total with the amounts that couldn't be converted yet kept visible,
 * e.g. "₱549.00 + $20.00", rather than showing ₱0 for a card whose only plan is in USD.
 */
export function useMonthlyTotalText() {
  const money = useMoney();
  return useCallback(
    (t: MonthlyTotal, opts: { multiplier?: number; mask?: boolean } = {}) => {
      const k = opts.multiplier ?? 1;
      const parts = [
        t.total > 0 || t.unconverted.length === 0 ? money(t.total * k, { mask: opts.mask }) : null,
        ...t.unconverted.map((u) => money(u.amount * k, { currency: u.currency, mask: opts.mask })),
      ].filter((p): p is string => p !== null);
      return parts.join(' + ');
    },
    [money],
  );
}

/** Exchange-rate data for estimates; changes only when rates are fetched or learned. */
export function useFx(): FxSnapshot {
  const base = useFxStore((s) => s.base);
  const market = useFxStore((s) => s.market);
  const fetchedAt = useFxStore((s) => s.fetchedAt);
  const manual = useFxStore((s) => s.manual);
  const markups = useFxStore((s) => s.markups);
  return useMemo(() => ({ base, market, fetchedAt, manual, markups }), [base, market, fetchedAt, manual, markups]);
}

/** Estimated app-currency amount for a subscription charge (null when no rate is known). */
export function useHomeEstimate() {
  const fx = useFx();
  const home = useSettingsStore((s) => s.currency);
  return useCallback((sub: Subscription, amount: number = sub.amount) => toHome(sub, amount, home, fx), [fx, home]);
}

export function useSubscription(id: string | undefined): Subscription | undefined {
  return useSubscriptionsStore((s) => (id ? s.subscriptions.find((x) => x.id === id) : undefined));
}
