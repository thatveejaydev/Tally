import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Settings } from '../types/models';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_CURRENCY } from '../lib/money';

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

interface SettingsState extends Settings {
  update: (patch: Partial<Settings>) => void;
  replaceAll: (settings: Settings) => void;
}

function pickSettings(s: Settings): Settings {
  return {
    themeMode: s.themeMode,
    currency: s.currency,
    defaultAccountId: s.defaultAccountId,
    lastUsedAccountId: s.lastUsedAccountId,
    weekStartsOn: s.weekStartsOn,
    hapticsEnabled: s.hapticsEnabled,
    hideBalancesByDefault: s.hideBalancesByDefault,
    appLockEnabled: s.appLockEnabled,
    lockOnBackground: s.lockOnBackground,
    showSubscriptionTotalPaid: s.showSubscriptionTotalPaid,
    // Weekly reminders are gone; they become monthly.
    interestReminder: s.interestReminder === 'off' ? 'off' : 'monthly',
    interestReminderMonthDay: s.interestReminderMonthDay,
    reminderHour: Number.isInteger(s.reminderHour) && s.reminderHour >= 0 && s.reminderHour <= 23 ? s.reminderHour : DEFAULT_SETTINGS.reminderHour,
  };
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (patch) => set(patch),
      replaceAll: (settings) => set({ ...DEFAULT_SETTINGS, ...pickSettings(settings) }),
    }),
    {
      name: STORAGE_KEYS.settings,
      version: 1,
      storage: asyncJSONStorage<Settings>(),
      partialize: (s) => pickSettings(s),
      // Fill in any settings added in later versions.
      merge: (persisted, current) => ({ ...current, ...(persisted as Partial<Settings>) }),
    },
  ),
);

export function getSettingsSnapshot(): Settings {
  return pickSettings(useSettingsStore.getState());
}
