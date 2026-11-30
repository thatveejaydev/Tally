import type { Settings } from '../types/models.ts';
import { DEFAULT_CURRENCY } from '../lib/money.ts';

export const DEFAULT_SETTINGS: Settings = {
  themeMode: 'system',
  currency: DEFAULT_CURRENCY,
  defaultAccountId: null,
  lastUsedAccountId: null,
  weekStartsOn: 0,
  hapticsEnabled: true,
  hideBalancesByDefault: false,
  appLockEnabled: false,
  lockOnBackground: true,
  showSubscriptionTotalPaid: false,
  interestReminder: 'monthly',
  interestReminderMonthDay: 'last',
  reminderHour: 9,
};
