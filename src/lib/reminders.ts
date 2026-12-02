/**
 * Local (on-device) reminders via expo-notifications: subscription charges, loans that are due,
 * the month-end "update your interest" nudge and the backup reminder. No server, no push. Each one matches an
 * item in the Overview bell (RemindersButton), which lists the same things in the app.
 *
 * The whole schedule is rebuilt from the subscriptions store whenever it changes and when the
 * app comes to the foreground. Only the next few reminders per subscription are scheduled, so
 * the total stays well under the OS limits (iOS keeps at most 64 pending notifications).
 */
import { AppState, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { router } from 'expo-router';
import { format } from 'date-fns';
import { useAccountsStore } from '../store/accountsStore';
import { useBackupStore } from '../store/backupStore';
import { getFxSnapshot, useFxStore } from '../store/fxStore';
import { useLoansStore } from '../store/loansStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { useTransactionsStore } from '../store/transactionsStore';
import { backupDueFrom, backupNotifyAt } from './backupReminder';
import { interestReminderTimes, interestScheduleOf } from './interest';
import { loanTotals, plannedLoanReminders, summarizeLoans, OVERDUE_REMINDER_DAYS } from './loans';
import { formatMoney } from './money';
import {
  diffReminders,
  executeReconcile,
  isScheduleSynced,
  nextRetryDelayMs,
  snapshotFromScheduled,
  type PlannedNotification,
} from './reminderSync';
import { estimatedHomeAmount, isForeign, plannedReminders, subscriptionCurrency, subscriptionTitle, type PlannedReminder } from './subscriptions';
import type { Account, Subscription } from '../types/models';
import { accountLabel } from './pockets';

const CHANNEL_ID = 'subscriptions';
const INTEREST_CHANNEL_ID = 'interest';
const BACKUP_CHANNEL_ID = 'backup';
const LOAN_CHANNEL_ID = 'loans';
/** Most loan reminders kept scheduled at once (two per loan with a due date). */
const LOANS_AHEAD = 12;
/** How many interest nudges to keep scheduled ahead (weekly needs more than monthly). */
/** Monthly interest reminders kept scheduled ahead. */
const INTEREST_AHEAD = 2;
const MAX_SCHEDULED = 48;
const DEBOUNCE_MS = 800;

let configured = false;

/** Notification handler + Android channel. Safe to call more than once. */
export async function configureNotifications(): Promise<void> {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Subscription reminders',
      description: 'Upcoming renewals, due charges and free trials ending',
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
    await Notifications.setNotificationChannelAsync(INTEREST_CHANNEL_ID, {
      name: 'Interest reminders',
      description: 'Monthly reminder to match the balance of accounts that earn interest',
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
    await Notifications.setNotificationChannelAsync(LOAN_CHANNEL_ID, {
      name: 'Loan reminders',
      description: 'When money you lent is due, and a follow-up if it is still unpaid',
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
    await Notifications.setNotificationChannelAsync(BACKUP_CHANNEL_ID, {
      name: 'Backup reminders',
      description: 'When your data has gone a while without a backup off this phone',
      importance: AndroidImportance.DEFAULT,
    }).catch(() => undefined);
  }
}

export type ReminderPermission = 'granted' | 'denied' | 'undetermined';

export async function getReminderPermission(): Promise<ReminderPermission> {
  try {
    const p = await Notifications.getPermissionsAsync();
    if (p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL) return 'granted';
    return p.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'denied';
  }
}

/** Asks for permission if it hasn't been decided yet. Returns the result. */
export async function ensureReminderPermission(): Promise<ReminderPermission> {
  const current = await getReminderPermission();
  if (current !== 'undetermined') return current;
  try {
    // Android 13+ only shows the prompt once a channel exists.
    await configureNotifications();
    const p = await Notifications.requestPermissionsAsync();
    const granted = p.granted || p.ios?.status === IosAuthorizationStatus.PROVISIONAL;
    if (granted) scheduleSync();
    return granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export function openNotificationSettings(): void {
  Linking.openSettings().catch(() => undefined);
}

// ───────────────────────── Content ─────────────────────────

function describe(r: PlannedReminder, sub: Subscription): { title: string; body: string } {
  const home = useSettingsStore.getState().currency;
  const estimate = isForeign(sub, home) ? estimatedHomeAmount(sub, home, getFxSnapshot()) : null;
  const price =
    formatMoney(sub.amount, { currency: subscriptionCurrency(sub, home) }) +
    (estimate !== null ? ` (about ${formatMoney(estimate, { currency: home })})` : '');
  const day = format(r.chargeDate, 'EEE, MMM d');
  switch (r.kind) {
    case 'trial':
      return {
        title: `${subscriptionTitle(sub)} trial ends tomorrow`,
        body: `You'll be charged ${price} on ${day}. Cancel before then if you don't want to keep it.`,
      };
    case 'advance':
      return { title: `${subscriptionTitle(sub)} renews soon`, body: `${price} on ${day}.` };
    case 'due':
      return { title: `${subscriptionTitle(sub)} is due today`, body: `${price}. Tap to confirm the payment in Tally.` };
  }
}

/** Where tapping the notification goes. */
function urlFor(r: PlannedReminder): string {
  return r.kind === 'due' ? `/subscription/pay?id=${r.subscriptionId}` : `/subscription/${r.subscriptionId}`;
}

interface InterestNudge {
  id: string;
  fireAt: Date;
  title: string;
  body: string;
  url: string;
}

/** Monthly reminders (last day or 1st, at the reminder time) while any account tracks interest. */
function interestNudges(now: Date): InterestNudge[] {
  const all = useAccountsStore.getState().accounts;
  const accounts = all.filter((a) => !a.archived && a.interest);
  if (accounts.length === 0) return [];
  const name = (a: Account) => accountLabel(a, all);
  const names =
    accounts.length <= 3
      ? accounts.map(name).join(', ').replace(/, ([^,]*)$/, ' and $1')
      : `${accounts.slice(0, 2).map(name).join(', ')} and ${accounts.length - 2} more`;
  const url = accounts.length === 1 ? `/card/balance?id=${accounts[0]!.id}` : '/card/balance';
  const sch = interestScheduleOf(useSettingsStore.getState());
  return interestReminderTimes(sch, now, INTEREST_AHEAD).map((fireAt) => ({
    id: `interest:${format(fireAt, 'yyyy-MM-dd')}`,
    fireAt,
    title: 'Time to update your interest',
    body: `Check ${names} in your bank app and match the balance to record your interest.`,
    url,
  }));
}

/** One notification when the backup reminder next starts (once per stale period, not daily). */
function backupNudge(now: Date): InterestNudge | null {
  const { lastExportAt, reminderSnoozedUntil } = useBackupStore.getState();
  const createdAt = useTransactionsStore.getState().transactions.map((t) => t.createdAt);
  const from = backupDueFrom(lastExportAt, reminderSnoozedUntil, createdAt);
  if (!from) return null;
  const fireAt = backupNotifyAt(from, useSettingsStore.getState().reminderHour);
  if (fireAt <= now) return null;
  return {
    id: 'backup',
    fireAt,
    title: 'Back up your Tally data',
    body: lastExportAt
      ? 'Your last backup is 2 weeks old. Save a fresh copy off this phone.'
      : 'Your data lives only on this phone. Save a backup so you never lose it.',
    url: '/?reminders=1',
  };
}

/** Open loans with a due date: on the day, and again a few days later if still unpaid. */
function loanNudges(now: Date, hour: number): InterestNudge[] {
  const loans = useLoansStore.getState().loans;
  if (loans.length === 0) return [];
  const summaries = summarizeLoans(loans, useTransactionsStore.getState().transactions, now);
  const byId = new Map(summaries.map((s) => [s.loan.id, s]));
  const currency = useSettingsStore.getState().currency;
  return plannedLoanReminders(summaries, now, hour)
    .slice(0, LOANS_AHEAD)
    .flatMap((r) => {
      const s = byId.get(r.loanId);
      if (!s || !s.due) return [];
      const owed = formatMoney(s.remaining, { currency });
      return [{
        id: r.id,
        fireAt: r.fireAt,
        title: r.kind === 'due' ? `Loan to ${s.loan.person} is due today` : `Loan to ${s.loan.person} is ${OVERDUE_REMINDER_DAYS} days overdue`,
        body: r.kind === 'due'
          ? `${owed} still owed. Tap to record a repayment in Tally.`
          : `${owed} still owed (was due ${format(s.due, 'MMM d')}). Tap to review or record a payment.`,
        url: `/loan/${s.loan.id}`,
      }];
    });
}

// ───────────────────────── Sync ─────────────────────────

let syncing: Promise<void> | null = null;
let again = false;
/** Signature of the last schedule written to the OS; an identical plan skips the native calls. */
let lastSignature: string | null = null;
let retryAttempt = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function resetRetries(): void {
  retryAttempt = 0;
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function scheduleRetry(): void {
  if (retryTimer) return;
  const delay = nextRetryDelayMs(retryAttempt);
  if (delay === null) return;
  retryAttempt += 1;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    scheduleSync({ preserveRetries: true });
  }, delay);
}

type Planned = PlannedNotification;

/** Everything that should be scheduled right now, soonest subscription reminders first. */
function buildSchedule(now: Date): Planned[] {
  const subs = useSubscriptionsStore.getState().subscriptions;
  const byId = new Map(subs.map((s) => [s.id, s]));
  const hour = useSettingsStore.getState().reminderHour;
  const out: Planned[] = [];
  const loans = loanNudges(now, hour);
  const planned = subs
    .flatMap((s) => plannedReminders(s, now, undefined, hour))
    .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime())
    .slice(0, MAX_SCHEDULED - INTEREST_AHEAD - 1 - loans.length);
  for (const r of planned) {
    const sub = byId.get(r.subscriptionId);
    if (sub) out.push({ id: r.id, fireAt: r.fireAt, ...describe(r, sub), url: urlFor(r), channelId: CHANNEL_ID });
  }
  for (const n of loans) out.push({ ...n, channelId: LOAN_CHANNEL_ID });
  for (const n of interestNudges(now)) out.push({ ...n, channelId: INTEREST_CHANNEL_ID });
  const backup = backupNudge(now);
  if (backup) out.push({ ...backup, channelId: BACKUP_CHANNEL_ID });
  return out;
}

function signatureOf(schedule: Planned[]): string {
  return JSON.stringify(schedule.map((p) => [p.id, p.fireAt.getTime(), p.title, p.body, p.url, p.channelId]));
}

async function syncNow(): Promise<void> {
  if (Platform.OS === 'web') return;
  await configureNotifications();
  if ((await getReminderPermission()) !== 'granted') {
    lastSignature = null;
    resetRetries();
    return;
  }

  const schedule = buildSchedule(new Date());
  const signature = signatureOf(schedule);
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const snapshots = scheduled.map(snapshotFromScheduled);

  // Same plan as the last successful sync and normalized OS snapshots match in full: nothing to do.
  if (signature === lastSignature && isScheduleSynced(schedule, snapshots)) {
    resetRetries();
    return;
  }

  const diff = diffReminders(schedule, snapshots);
  if (diff.toCancel.length === 0 && diff.toSchedule.length === 0) {
    lastSignature = signature;
    resetRetries();
    return;
  }

  lastSignature = null;
  const result = await executeReconcile(diff, {
    cancel: (id) => Notifications.cancelScheduledNotificationAsync(id),
    schedule: (p) =>
      Notifications.scheduleNotificationAsync({
        identifier: p.id,
        content: {
          title: p.title,
          body: p.body,
          data: { url: p.url, fireAt: p.fireAt.getTime(), channelId: p.channelId },
          sound: true,
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: p.fireAt, channelId: p.channelId },
      }).then(() => undefined),
    now: () => Date.now(),
  });
  if (result.allSucceeded) {
    lastSignature = signature;
    resetRetries();
  } else if (result.failed > 0) {
    scheduleRetry();
  } else {
    resetRetries();
  }
}

/** Rebuilds the reminder schedule (coalesces overlapping calls). Never throws. */
export function syncReminders(): Promise<void> {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = syncNow()
    .catch(() => {
      scheduleRetry();
    })
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncReminders();
      }
    });
  return syncing;
}

/** Whether a ledger change moved what's owed on any loan (only checked while loans exist). */
function loanOwedChanged(next: Parameters<typeof loanTotals>[0], prev: Parameters<typeof loanTotals>[0]): boolean {
  if (useLoansStore.getState().loans.length === 0) return false;
  const a = loanTotals(next);
  const b = loanTotals(prev);
  if (a.size !== b.size) return true;
  for (const [id, t] of a) {
    const o = b.get(id);
    if (!o || o.lent !== t.lent || o.repaid !== t.repaid) return true;
  }
  return false;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync(options?: { preserveRetries?: boolean }): void {
  if (!options?.preserveRetries) resetRetries();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void syncReminders();
  }, DEBOUNCE_MS);
}

/**
 * Keeps reminders in step with the data and routes notification taps. Call once after the
 * stores have hydrated. Returns a stop function.
 */
export function startReminders(): () => void {
  if (Platform.OS === 'web') return () => undefined;

  const unsubs = [
    useSubscriptionsStore.subscribe((s, prev) => {
      if (s.subscriptions !== prev.subscriptions) scheduleSync();
    }),
    useSettingsStore.subscribe((s, prev) => {
      if (
        s.currency !== prev.currency ||
        s.interestReminder !== prev.interestReminder ||
        s.interestReminderMonthDay !== prev.interestReminderMonthDay ||
        s.reminderHour !== prev.reminderHour
      )
        scheduleSync();
    }),
    useAccountsStore.subscribe((s, prev) => {
      if (s.accounts !== prev.accounts) scheduleSync();
    }),
    useBackupStore.subscribe((s, prev) => {
      if (s.lastExportAt !== prev.lastExportAt || s.reminderSnoozedUntil !== prev.reminderSnoozedUntil) scheduleSync();
    }),
    useLoansStore.subscribe((s, prev) => {
      if (s.loans !== prev.loans) scheduleSync();
    }),
    // The count matters for the backup reminder (it starts at the 5th transaction); with loans,
    // a repayment added or edited changes what's owed, and paying in full ends the reminders.
    useTransactionsStore.subscribe((s, prev) => {
      if (s.transactions === prev.transactions) return;
      if (s.transactions.length !== prev.transactions.length || loanOwedChanged(s.transactions, prev.transactions)) scheduleSync();
    }),
    // Foreign-subscription notification bodies include FX-converted estimates.
    useFxStore.subscribe((s, prev) => {
      if (s.market !== prev.market || s.manual !== prev.manual || s.markups !== prev.markups) scheduleSync();
    }),
  ];
  // Rolling window: top the schedule up whenever the app is opened.
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') scheduleSync();
  });
  scheduleSync();

  const open = (response: Notifications.NotificationResponse | null) => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const url = response.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as never);
    Notifications.clearLastNotificationResponseAsync().catch(() => undefined);
  };
  // App launched from a notification tap.
  Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
  const tapSub = Notifications.addNotificationResponseReceivedListener(open);

  return () => {
    unsubs.forEach((u) => u());
    appState.remove();
    tapSub.remove();
    resetRetries();
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
}
