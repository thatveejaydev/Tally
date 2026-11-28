import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { isSameDay } from 'date-fns';
import {
  dueCharges,
  nextChargeDate,
  subscriptionCurrency,
  toHome,
  remindedCharges,
  upcomingCharges,
  type FxSnapshot,
  type DueCharge,
  type RemindedCharge,
  type UpcomingCharge,
} from '../lib/subscriptions';
import { useFxStore } from '../store/fxStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useMoney } from './useMoney';
import type { Subscription } from '../types/models';

/** Today's date, refreshed when the app returns to the foreground on a new day. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setToday((prev) => (isSameDay(prev, new Date()) ? prev : new Date()));
    });
    return () => sub.remove();
  }, []);
  return today;
}

export interface SortedSubscriptions {
  /** Active, soonest next charge first. */
  active: Subscription[];
  paused: Subscription[];
  cancelled: Subscription[];
  all: Subscription[];
}

export function useSortedSubscriptions(): SortedSubscriptions {
  const subs = useSubscriptionsStore((s) => s.subscriptions);
  return useMemo(() => {
    const byNext = [...subs].sort((a, b) => nextChargeDate(a).getTime() - nextChargeDate(b).getTime());
    const byName = [...subs].sort((a, b) => a.name.localeCompare(b.name));
    return {
      active: byNext.filter((s) => s.status === 'active'),
      paused: byName.filter((s) => s.status === 'paused'),
      cancelled: byName.filter((s) => s.status === 'cancelled'),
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
  const today = useToday();
  return useMemo(() => remindedCharges(subs, today), [subs, today]);
}

/** Formats an amount in a subscription's own currency (e.g. "$15.49" for a USD plan). */
export function useSubscriptionMoney() {
  const money = useMoney();
  const home = useSettingsStore((s) => s.currency);
  return useCallback(
    (sub: Subscription, amount: number = sub.amount, opts: { reveal?: boolean } = {}) =>
      money(amount, { ...opts, currency: subscriptionCurrency(sub, home) }),
    [money, home],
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
