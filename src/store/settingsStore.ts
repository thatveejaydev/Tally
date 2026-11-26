import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Settings } from '../types/models';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_ACCENT } from '../constants/theme';
import { DEFAULT_CURRENCY } from '../lib/money';

export const DEFAULT_SETTINGS: Settings = {
  themeMode: 'system',
  accent: DEFAULT_ACCENT,
  currency: DEFAULT_CURRENCY,
  defaultAccountId: null,
  lastUsedAccountId: null,
  weekStartsOn: 0,
  hapticsEnabled: true,
  hideBalancesByDefault: false,
  appLockEnabled: false,
  lockOnBackground: true,
};

interface SettingsState extends Settings {
  update: (patch: Partial<Settings>) => void;
  replaceAll: (settings: Settings) => void;
}

function pickSettings(s: Settings): Settings {
  return {
    themeMode: s.themeMode,
    accent: s.accent,
    currency: s.currency,
    defaultAccountId: s.defaultAccountId,
    lastUsedAccountId: s.lastUsedAccountId,
    weekStartsOn: s.weekStartsOn,
    hapticsEnabled: s.hapticsEnabled,
    hideBalancesByDefault: s.hideBalancesByDefault,
    appLockEnabled: s.appLockEnabled,
    lockOnBackground: s.lockOnBackground,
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
