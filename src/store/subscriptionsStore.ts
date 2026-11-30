import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { isSameDay } from 'date-fns';
import { billingDayKey } from '../lib/dates';
import type { BillingCycle, ReminderLead, Subscription, SubscriptionStatus, Transaction } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { formatMoney } from '../lib/money';
import { chargeDate, firstIndexOnOrAfter, isForeign, migrateBillingDates, migrateSubscription, nextChargeDate, resolveNextCharge, subscriptionCurrency, subscriptionTitle } from '../lib/subscriptions';
import { useFxStore } from './fxStore';
import { useSettingsStore } from './settingsStore';
import { useTransactionsStore } from './transactionsStore';

export interface SubscriptionInput {
  name: string;
  /** Optional tier or plan name; empty = none. */
  plan?: string;
  /** Minor units of `currency`. */
  amount: number;
  currency: string;
  accountId: string;
  categoryId: string;
  cycle: BillingCycle;
  interval: number;
  /** The next billing date (any time of day; only the calendar day matters). */
  nextChargeDate: Date;
  remindersEnabled: boolean;
  remindDaysBefore: ReminderLead;
  /** The next billing date is when a free trial ends. */
  isTrial: boolean;
  /** Optional account email; empty = none. */
  email?: string;
  note?: string;
}

export interface PaymentInput {
  /** What the card was charged, in the app currency. Recorded as the expense. */
  amount: number;
  /**
   * The price of this charge in the subscription's currency. Only needed for foreign-currency
   * subscriptions (defaults to `amount`); it teaches Tally the exchange rate for estimates.
   */
  price?: number;
  accountId: string;
  /** ISO date-time of the payment. */
  date: string;
  /** Also make this charge's price the price for future charges. */
  updatePrice?: boolean;
  /**
   * Whether this pays the oldest unresolved charge (default). False records a payment for the
   * period before the schedule starts (e.g. "already paid" when adding a subscription).
   */
  advance?: boolean;
  /** The charge the user saw when opening the payment form. */
  expectedChargeDate?: string;
}

interface SubscriptionsState {
  subscriptions: Subscription[];
  addSubscription: (input: SubscriptionInput) => Subscription;
  updateSubscription: (id: string, input: SubscriptionInput) => void;
  /** Resuming skips charges that fell in the stopped period. */
  setStatus: (id: string, status: SubscriptionStatus) => void;
  /** Records the oldest unresolved charge as an expense and moves to the next one. */
  markPaid: (id: string, payment: PaymentInput) => Transaction | undefined;
  /** Moves past the oldest unresolved charge without recording anything. */
  skipCharge: (id: string, expectedChargeDate: string) => boolean;
  reopenCharge: (id: string, date: Date) => string | undefined;
  removeReopenedCharge: (id: string, date: string) => boolean;
  /** Payments already recorded stay in the transaction history. */
  deleteSubscription: (id: string) => void;
  /** Stops subscriptions charged to a deleted card. Returns how many were affected. */
  stopByAccount: (accountId: string) => number;
  reassignCategory: (fromCategoryId: string, toCategoryId: string) => void;
  replaceAll: (subscriptions: Subscription[]) => void;
  /** Drops older payment rates that have no app currency recorded (relearned on the next payment). */
  dropLegacyHomeRates: () => void;
}

function clean(input: SubscriptionInput) {
  const note = input.note?.trim();
  const email = input.email?.trim().toLowerCase();
  const plan = input.plan?.trim();
  return {
    name: input.name.trim() || 'Untitled',
    ...(plan ? { plan } : null),
    amount: Math.abs(Math.round(input.amount)),
    currency: input.currency,
    accountId: input.accountId,
    categoryId: input.categoryId,
    cycle: input.cycle,
    interval: Math.min(12, Math.max(1, Math.round(input.interval))),
    remindersEnabled: input.remindersEnabled,
    remindDaysBefore: input.remindDaysBefore,
    ...(email ? { email } : null),
    ...(note ? { note } : null),
  };
}

/** A payment rate from an older version, with no record of the app currency it was learned in. */
function isUntaggedRate(sub: Subscription): boolean {
  return sub.homeRate !== undefined && sub.homeRateCurrency === undefined;
}

/** Older payment rates of unknown currency are dropped rather than guessed; the next payment relearns it. */
function dropUntaggedRate(sub: Subscription): Subscription {
  if (!isUntaggedRate(sub)) return sub;
  const { homeRate: _drop, ...rest } = sub;
  return rest;
}

export function subscriptionsUsingAccount(subs: readonly Subscription[], accountId: string): Subscription[] {
  return subs.filter((s) => s.accountId === accountId);
}

export const useSubscriptionsStore = create<SubscriptionsState>()(
  persist(
    (set, get) => ({
      subscriptions: [],

      addSubscription: (input) => {
        const ts = nowISO();
        const anchorDate = billingDayKey(input.nextChargeDate);
        const sub: Subscription = {
          ...clean(input),
          id: newId(),
          anchorDate,
          nextIndex: 0,
          status: 'active',
          ...(input.isTrial ? { trialEndsAt: anchorDate } : null),
          createdAt: ts,
          updatedAt: ts,
        };
        set((s) => ({ subscriptions: [...s.subscriptions, sub] }));
        return sub;
      },

      updateSubscription: (id, input) =>
        set((s) => ({
          subscriptions: s.subscriptions.map((sub) => {
            if (sub.id !== id) return sub;
            const base = clean(input);
            const scheduleChanged =
              base.cycle !== sub.cycle || base.interval !== sub.interval || !isSameDay(input.nextChargeDate, chargeDate(sub, sub.nextIndex));
            // A new schedule starts over from the chosen next billing date.
            const schedule = scheduleChanged
              ? { anchorDate: billingDayKey(input.nextChargeDate), nextIndex: 0 }
              : { anchorDate: sub.anchorDate, nextIndex: sub.nextIndex };
            const trialEndsAt = input.isTrial
              ? scheduleChanged || !sub.trialEndsAt
                ? billingDayKey(input.nextChargeDate)
                : sub.trialEndsAt
              : undefined;
            // A rate learned for another currency no longer applies.
            const keepRate = base.currency === subscriptionCurrency(sub, base.currency) && sub.homeRate !== undefined;
            const next: Subscription = {
              ...base,
              ...schedule,
              ...(sub.reopenedChargeDates?.length ? { reopenedChargeDates: sub.reopenedChargeDates } : null),
              ...(keepRate ? { homeRate: sub.homeRate, ...(sub.homeRateCurrency ? { homeRateCurrency: sub.homeRateCurrency } : null) } : null),
              id: sub.id,
              status: sub.status,
              createdAt: sub.createdAt,
              updatedAt: nowISO(),
              ...(trialEndsAt ? { trialEndsAt } : null),
            };
            return next;
          }),
        })),

      setStatus: (id, status) =>
        set((s) => ({
          subscriptions: s.subscriptions.map((sub) => {
            if (sub.id !== id || sub.status === status) return sub;
            const nextIndex = status === 'active' ? Math.max(sub.nextIndex, firstIndexOnOrAfter(sub, new Date())) : sub.nextIndex;
            return { ...sub, status, nextIndex, updatedAt: nowISO() };
          }),
        })),

      markPaid: (id, payment) => {
        const sub = get().subscriptions.find((s) => s.id === id);
        if (!sub || sub.status !== 'active') return undefined;
        const billingDate = billingDayKey(nextChargeDate(sub));
        if (payment.expectedChargeDate !== undefined && payment.expectedChargeDate !== billingDate) return undefined;
        const resolution = payment.advance === false ? {} : resolveNextCharge(sub);
        const home = useSettingsStore.getState().currency;
        const foreign = isForeign(sub, home);
        const amount = Math.abs(Math.round(payment.amount));
        const price = foreign ? Math.abs(Math.round(payment.price ?? sub.amount)) : amount;
        const tx = useTransactionsStore.getState().addTransaction({
          type: 'expense',
          amount,
          accountId: payment.accountId,
          categoryId: sub.categoryId,
          date: payment.date,
          // Keep the original price in the history, e.g. "Netflix · $15.49".
          note: foreign
            ? `${subscriptionTitle(sub)} · ${formatMoney(price, { currency: subscriptionCurrency(sub, home) })}`
            : subscriptionTitle(sub),
          subscriptionId: sub.id,
          ...(payment.advance === false ? null : { subscriptionChargeDate: billingDate }),
          subscriptionPrice: price,
        });
        // Teach Tally how much this card adds over the market rate.
        if (foreign) useFxStore.getState().learnMarkup(payment.accountId, subscriptionCurrency(sub, home), home, amount, price);
        set((s) => ({
          subscriptions: s.subscriptions.map((x) =>
            x.id === id
              ? {
                  ...x,
                  ...resolution,
                  // Remember the card used; it's usually where the next charge lands too.
                  accountId: payment.accountId,
                  ...(payment.updatePrice ? { amount: price } : null),
                  ...(foreign && price > 0 ? { homeRate: amount / price, homeRateCurrency: home } : null),
                  updatedAt: nowISO(),
                }
              : x,
          ),
        }));
        return tx;
      },

      skipCharge: (id, expectedChargeDate) => {
        const sub = get().subscriptions.find((s) => s.id === id);
        if (!sub || sub.status !== 'active' || billingDayKey(nextChargeDate(sub)) !== expectedChargeDate) return false;
        const resolution = resolveNextCharge(sub);
        set((s) => ({
          subscriptions: s.subscriptions.map((x) => (x.id === id ? { ...x, ...resolution, updatedAt: nowISO() } : x)),
        }));
        return true;
      },

      reopenCharge: (id, date) => {
        const sub = get().subscriptions.find((s) => s.id === id);
        if (!sub || !Number.isFinite(date.getTime())) return undefined;
        const reopened = sub.reopenedChargeDates ?? [];
        const value = billingDayKey(date);
        if (reopened.includes(value)) return undefined;
        const reopenedChargeDates = [...reopened, value].sort();
        set((s) => ({
          subscriptions: s.subscriptions.map((x) => (x.id === id ? { ...x, reopenedChargeDates, updatedAt: nowISO() } : x)),
        }));
        return value;
      },

      removeReopenedCharge: (id, date) => {
        const sub = get().subscriptions.find((s) => s.id === id);
        if (!sub?.reopenedChargeDates?.includes(date)) return false;
        const reopenedChargeDates = sub.reopenedChargeDates.filter((value) => value !== date);
        set((s) => ({
          subscriptions: s.subscriptions.map((x) => (x.id === id ? { ...x, reopenedChargeDates, updatedAt: nowISO() } : x)),
        }));
        return true;
      },

      deleteSubscription: (id) => set((s) => ({ subscriptions: s.subscriptions.filter((x) => x.id !== id) })),

      stopByAccount: (accountId) => {
        const affected = subscriptionsUsingAccount(get().subscriptions, accountId).filter((x) => x.status === 'active');
        if (affected.length === 0) return 0;
        const ids = new Set(affected.map((x) => x.id));
        set((s) => ({
          subscriptions: s.subscriptions.map((x) => (ids.has(x.id) ? { ...x, status: 'stopped', updatedAt: nowISO() } : x)),
        }));
        return affected.length;
      },

      reassignCategory: (fromCategoryId, toCategoryId) =>
        set((s) => ({
          subscriptions: s.subscriptions.map((x) =>
            x.categoryId === fromCategoryId ? { ...x, categoryId: toCategoryId, updatedAt: nowISO() } : x,
          ),
        })),

      replaceAll: (subscriptions) => {
        // A payment rate with no recorded app currency (older backups) can't be trusted: drop it.
        // The next payment teaches it again; market and manual rates still give estimates.
        set({ subscriptions: subscriptions.map((x) => dropUntaggedRate(migrateBillingDates(migrateSubscription(x)))) });
      },

      dropLegacyHomeRates: () => {
        const subs = get().subscriptions;
        if (!subs.some(isUntaggedRate)) return;
        set({ subscriptions: subs.map(dropUntaggedRate) });
      },
    }),
    {
      name: STORAGE_KEYS.subscriptions,
      version: 3,
      skipHydration: true,
      storage: asyncJSONStorage<Pick<SubscriptionsState, 'subscriptions'>>(),
      // v2: old statuses merge into stopped. v3: billing dates use local calendar-day keys.
      migrate: (persisted) => {
        const s = persisted as Partial<Pick<SubscriptionsState, 'subscriptions'>> | undefined;
        return { subscriptions: (s?.subscriptions ?? []).map((sub) => migrateBillingDates(migrateSubscription(sub))) };
      },
      partialize: (s) => ({ subscriptions: s.subscriptions }),
    },
  ),
);

