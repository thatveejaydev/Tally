import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';

/** Backup bookkeeping. Kept out of Settings so importing a backup never overwrites it. */
interface BackupMeta {
  /** Last time a JSON backup was exported (shared) off the device. ISO string. */
  lastExportAt: string | null;
  /** The Overview reminder stays hidden until this time. ISO string. */
  reminderSnoozedUntil: string | null;
}

interface BackupState extends BackupMeta {
  markExported: () => void;
  snoozeReminder: (days: number) => void;
}

export const useBackupStore = create<BackupState>()(
  persist(
    (set) => ({
      lastExportAt: null,
      reminderSnoozedUntil: null,
      markExported: () => set({ lastExportAt: new Date().toISOString(), reminderSnoozedUntil: null }),
      snoozeReminder: (days) => set({ reminderSnoozedUntil: new Date(Date.now() + days * 86_400_000).toISOString() }),
    }),
    {
      name: STORAGE_KEYS.backup,
      version: 1,
      skipHydration: true,
      storage: asyncJSONStorage<BackupMeta>(),
      partialize: (s) => ({ lastExportAt: s.lastExportAt, reminderSnoozedUntil: s.reminderSnoozedUntil }),
    },
  ),
);
