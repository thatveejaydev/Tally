/**
 * Local (on-device) reminders via expo-notifications: subscription charges and the month-end
 * "update your interest" nudge. No server, no push.
 *
 * The whole schedule is rebuilt from the subscriptions store whenever it changes and when the
 * app comes to the foreground. Only the next few reminders per subscription are scheduled, so
 * the total stays well under the OS limits (iOS keeps at most 64 pending notifications).
 */
import { AppState, Linking, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, IosAuthorizationStatus } from 'expo-notifications';
import { router } from 'expo-router';
import { addMonths, endOfMonth, format, setHours, startOfDay } from 'date-fns';
import { useAccountsStore } from '../store/accountsStore';
import { getFxSnapshot } from '../store/fxStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { formatMoney } from './money';
import { estimatedHomeAmount, isForeign, plannedReminders, REMINDER_HOUR, subscriptionCurrency, subscriptionTitle, type PlannedReminder } from './subscriptions';
import type { Subscription } from '../types/models';

const CHANNEL_ID = 'subscriptions';
const INTEREST_CHANNEL_ID = 'interest';
/** How many month-end interest nudges to keep scheduled ahead. */
const INTEREST_MONTHS_AHEAD = 2;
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
      description: 'Month-end reminder to update the balance of accounts that earn interest',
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

/** A reminder on the last day of each month, 9 AM, while any account tracks interest. */
function interestNudges(now: Date): InterestNudge[] {
  const accounts = useAccountsStore.getState().accounts.filter((a) => !a.archived && a.interest);
  if (accounts.length === 0) return [];
  const names =
    accounts.length <= 3
      ? accounts.map((a) => a.name).join(', ').replace(/, ([^,]*)$/, ' and $1')
      : `${accounts.slice(0, 2).map((a) => a.name).join(', ')} and ${accounts.length - 2} more`;
  const url = accounts.length === 1 ? `/card/balance?id=${accounts[0]!.id}` : '/card/balance';
  const out: InterestNudge[] = [];
  for (let k = 0; k <= INTEREST_MONTHS_AHEAD; k++) {
    const fireAt = setHours(startOfDay(endOfMonth(addMonths(now, k))), REMINDER_HOUR);
    if (fireAt <= now || out.length >= INTEREST_MONTHS_AHEAD) continue;
    out.push({
      id: `interest:${format(fireAt, 'yyyy-MM')}`,
      fireAt,
      title: 'Time to update your interest',
      body: `Check ${names} in your bank app and update the balance so this month's interest is exact.`,
      url,
    });
  }
  return out;
}

// ───────────────────────── Sync ─────────────────────────

let syncing: Promise<void> | null = null;
let again = false;

async function syncNow(): Promise<void> {
  if (Platform.OS === 'web') return;
  await configureNotifications();
  if ((await getReminderPermission()) !== 'granted') return;

  const now = new Date();
  const subs = useSubscriptionsStore.getState().subscriptions;
  const byId = new Map(subs.map((s) => [s.id, s]));
  const planned = subs
    .flatMap((s) => plannedReminders(s, now))
    .sort((a, b) => a.fireAt.getTime() - b.fireAt.getTime())
    .slice(0, MAX_SCHEDULED - INTEREST_MONTHS_AHEAD);

  // Tally schedules nothing else, so replacing everything keeps it simple and never leaves stale reminders.
  await Notifications.cancelAllScheduledNotificationsAsync();
  for (const r of planned) {
    const sub = byId.get(r.subscriptionId);
    if (!sub) continue;
    await Notifications.scheduleNotificationAsync({
      identifier: r.id,
      content: { ...describe(r, sub), data: { url: urlFor(r) }, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.fireAt, channelId: CHANNEL_ID },
    });
  }
  for (const n of interestNudges(now)) {
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: { title: n.title, body: n.body, data: { url: n.url }, sound: true },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.fireAt, channelId: INTEREST_CHANNEL_ID },
    });
  }
}

/** Rebuilds the reminder schedule (coalesces overlapping calls). Never throws. */
export function syncReminders(): Promise<void> {
  if (syncing) {
    again = true;
    return syncing;
  }
  syncing = syncNow()
    .catch(() => undefined)
    .finally(() => {
      syncing = null;
      if (again) {
        again = false;
        void syncReminders();
      }
    });
  return syncing;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function scheduleSync(): void {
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
      if (s.currency !== prev.currency) scheduleSync();
    }),
    useAccountsStore.subscribe((s, prev) => {
      if (s.accounts !== prev.accounts) scheduleSync();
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
    if (timer) clearTimeout(timer);
  };
}
