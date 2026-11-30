import { isSameDay, setHours, startOfDay } from 'date-fns';
import { useAccountsStore } from '../store/accountsStore';
import { useFxStore } from '../store/fxStore';
import { useSubscriptionsStore, type PaymentInput } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Subscription, SubscriptionStatus } from '../types/models';
import { billingDayKey, parseBillingDay } from './dates';
import { haptic } from './haptics';
import { nextChargeDate } from './subscriptions';

function currentSubscription(id: string): Subscription | undefined {
  return useSubscriptionsStore.getState().subscriptions.find((sub) => sub.id === id);
}

/** Restores the last operation only if the subscription has not changed since. */
function restore(prev: Subscription, updated: Subscription | undefined): boolean {
  if (!updated || currentSubscription(prev.id) !== updated) return false;
  useSubscriptionsStore.setState((s) => ({ subscriptions: s.subscriptions.map((x) => (x === updated ? prev : x)) }));
  return true;
}

function chargeChanged(): void {
  useUIStore.getState().showToast({ message: 'This charge changed. Open the subscription to review it.' });
}

/**
 * Puts back the learned card markups from before a payment, unless something else has changed
 * them since (then the newer learning wins). Only the keys the payment changed are touched.
 */
function restoreMarkups(before: Record<string, number>, after: Record<string, number>): void {
  if (before === after) return;
  useFxStore.setState((s) => {
    if (s.markups !== after) return s;
    const markups = { ...s.markups };
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (before[key] === after[key]) continue;
      if (before[key] === undefined) delete markups[key];
      else markups[key] = before[key];
    }
    return { markups };
  });
}

/** Default payment date: the billing day itself, or today when paying ahead of time. */
export function defaultPaymentDate(sub: Subscription, now: Date = new Date()): Date {
  const due = nextChargeDate(sub);
  return due.getTime() > now.getTime() ? now : setHours(startOfDay(due), 12);
}

/** Records the oldest unresolved charge and offers Undo. */
export function payWithUndo(sub: Subscription, payment: PaymentInput, opts: { quiet?: boolean } = {}): void {
  const prev = currentSubscription(sub.id);
  // A foreign payment teaches the card's markup; Undo must take that lesson back too.
  const markupsBefore = useFxStore.getState().markups;
  const tx = useSubscriptionsStore.getState().markPaid(sub.id, {
    ...payment,
    expectedChargeDate: billingDayKey(nextChargeDate(sub)),
  });
  if (!tx || !prev) return chargeChanged();
  const updated = currentSubscription(sub.id);
  const markupsAfter = useFxStore.getState().markups;
  haptic.success();
  if (opts.quiet) return;
  useUIStore.getState().showToast({
    message: `${sub.name} marked as paid`,
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      const ledger = useTransactionsStore.getState();
      if (ledger.transactions.includes(tx) && restore(prev, updated)) {
        ledger.removeTransaction(tx.id);
        restoreMarkups(markupsBefore, markupsAfter);
      } else chargeChanged();
    },
  });
}

/** One-tap "Mark paid" with the subscription's usual amount and card. */
export function quickPay(sub: Subscription): void {
  payWithUndo(sub, { amount: sub.amount, accountId: sub.accountId, date: defaultPaymentDate(sub).toISOString() });
}

export function skipWithUndo(sub: Subscription): void {
  const prev = currentSubscription(sub.id);
  if (!prev || !useSubscriptionsStore.getState().skipCharge(sub.id, billingDayKey(nextChargeDate(sub)))) return chargeChanged();
  const updated = currentSubscription(sub.id);
  haptic.light();
  useUIStore.getState().showToast({
    message: `Skipped this ${sub.name} charge`,
    actionLabel: 'Undo',
    onAction: () => {
      if (!restore(prev, updated)) chargeChanged();
    },
  });
}

/** Removes a mistaken expense and puts its billing day back into the queue. */
export function reopenPaymentWithUndo(id: string, legacyBillingDate: Date): boolean {
  const ledger = useTransactionsStore.getState();
  const tx = ledger.transactions.find((item) => item.id === id);
  if (tx?.type !== 'expense' || !tx.subscriptionId) return false;
  const sub = currentSubscription(tx.subscriptionId);
  if (!sub) return false;
  const billingDate = tx.subscriptionChargeDate ? parseBillingDay(tx.subscriptionChargeDate) : legacyBillingDate;
  if (ledger.transactions.some((item) =>
    item.id !== id &&
    item.subscriptionId === sub.id &&
    item.subscriptionChargeDate !== undefined &&
    isSameDay(parseBillingDay(item.subscriptionChargeDate), billingDate)
  )) return false;

  const store = useSubscriptionsStore.getState();
  const reopened = store.reopenCharge(sub.id, billingDate);
  if (!reopened) return false;
  if (!ledger.removeTransaction(id)) {
    store.removeReopenedCharge(sub.id, reopened);
    return false;
  }

  haptic.success();
  useUIStore.getState().showToast({
    message: sub.status === 'active' ? 'Charge reopened' : 'Charge reopened. It will appear when the subscription is active.',
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      if (useAccountsStore.getState().accounts.some((account) => account.id === tx.accountId) &&
        store.removeReopenedCharge(sub.id, reopened)) {
        ledger.restoreTransaction(tx);
      } else chargeChanged();
    },
  });
  return true;
}

export function setSubscriptionStatusWithUndo(id: string, status: SubscriptionStatus): void {
  const previous = currentSubscription(id);
  if (!previous || previous.status === status) return;
  useSubscriptionsStore.getState().setStatus(id, status);
  const updated = currentSubscription(id);
  haptic.success();
  useUIStore.getState().showToast({
    message: status === 'stopped' ? `Stopped tracking ${previous.name}` : `Tracking ${previous.name} again`,
    actionLabel: 'Undo',
    onAction: () => {
      if (!restore(previous, updated)) chargeChanged();
    },
  });
}
