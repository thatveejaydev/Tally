import { setHours, startOfDay } from 'date-fns';
import { useSubscriptionsStore, type PaymentInput } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { useUIStore } from '../store/uiStore';
import type { Subscription } from '../types/models';
import { haptic } from './haptics';
import { nextChargeDate } from './subscriptions';

/** Puts a subscription back exactly as it was (Undo). */
function restore(prev: Subscription): void {
  useSubscriptionsStore.setState((s) => ({ subscriptions: s.subscriptions.map((x) => (x.id === prev.id ? prev : x)) }));
}

/** Default payment date: the billing day itself, or today when paying ahead of time. */
export function defaultPaymentDate(sub: Subscription, now: Date = new Date()): Date {
  const due = nextChargeDate(sub);
  return due.getTime() > now.getTime() ? now : setHours(startOfDay(due), 12);
}

/** Records the oldest unresolved charge and offers Undo. */
export function payWithUndo(sub: Subscription, payment: PaymentInput, opts: { quiet?: boolean } = {}): void {
  const tx = useSubscriptionsStore.getState().markPaid(sub.id, payment);
  if (!tx) return;
  haptic.success();
  if (opts.quiet) return;
  useUIStore.getState().showToast({
    message: `${sub.name} marked as paid`,
    tone: 'success',
    actionLabel: 'Undo',
    onAction: () => {
      useTransactionsStore.getState().removeTransaction(tx.id);
      restore(sub);
    },
  });
}

/** One-tap "Mark paid" with the subscription's usual amount and card. */
export function quickPay(sub: Subscription): void {
  payWithUndo(sub, { amount: sub.amount, accountId: sub.accountId, date: defaultPaymentDate(sub).toISOString() });
}

export function skipWithUndo(sub: Subscription): void {
  useSubscriptionsStore.getState().skipCharge(sub.id);
  haptic.light();
  useUIStore.getState().showToast({
    message: `Skipped this ${sub.name} charge`,
    actionLabel: 'Undo',
    onAction: () => restore(sub),
  });
}
