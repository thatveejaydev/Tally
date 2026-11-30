import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Settings } from '../types/models';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_SETTINGS } from '../constants/settings';

export { DEFAULT_SETTINGS };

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
      skipHydration: true,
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
