import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Account, AccountKind } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_CURRENCY } from '../lib/money';
import { useTransactionsStore } from './transactionsStore';
import { useSettingsStore } from './settingsStore';
import { useSubscriptionsStore } from './subscriptionsStore';

export interface AccountInput {
  providerId: string;
  name: string;
  kind: AccountKind;
  startingBalance: number;
  last4?: string;
  customProviderName?: string;
  customGradient?: [string, string];
}

interface AccountsState {
  accounts: Account[];
  addAccount: (input: AccountInput) => Account;
  updateAccount: (id: string, patch: Partial<AccountInput>) => void;
  setArchived: (id: string, archived: boolean) => void;
  /** Deletes the account AND every transaction that references it. Its subscriptions are paused. */
  deleteAccount: (id: string) => void;
  /** Moves an account one slot up (-1) or down (+1) among accounts with the same archived state. */
  moveAccount: (id: string, direction: -1 | 1) => void;
  replaceAll: (accounts: Account[]) => void;
}

function cleanLast4(v: string | undefined): string | undefined {
  const digits = (v ?? '').replace(/\D/g, '').slice(-4);
  return digits.length > 0 ? digits : undefined;
}

/** Accounts sorted by manual order. */
export function sortAccounts(accounts: readonly Account[]): Account[] {
  return [...accounts].sort((a, b) => a.order - b.order || (a.createdAt < b.createdAt ? -1 : 1));
}

export const useAccountsStore = create<AccountsState>()(
  persist(
    (set, get) => ({
      accounts: [],

      addAccount: (input) => {
        const maxOrder = get().accounts.reduce((m, a) => Math.max(m, a.order), -1);
        const last4 = cleanLast4(input.last4);
        const account: Account = {
          id: newId(),
          providerId: input.providerId,
          name: input.name.trim() || 'Untitled',
          kind: input.kind,
          startingBalance: Math.round(input.startingBalance),
          currency: useSettingsStore.getState().currency || DEFAULT_CURRENCY,
          order: maxOrder + 1,
          archived: false,
          createdAt: nowISO(),
          ...(last4 ? { last4 } : null),
          ...(input.customProviderName ? { customProviderName: input.customProviderName.trim() } : null),
          ...(input.customGradient ? { customGradient: input.customGradient } : null),
        };
        set((s) => ({ accounts: [...s.accounts, account] }));
        return account;
      },

      updateAccount: (id, patch) =>
        set((s) => ({
          accounts: s.accounts.map((a) => {
            if (a.id !== id) return a;
            const next: Account = { ...a, ...patch };
            if (patch.name !== undefined) next.name = patch.name.trim() || a.name;
            if (patch.startingBalance !== undefined) next.startingBalance = Math.round(patch.startingBalance);
            if ('last4' in patch) {
              const l4 = cleanLast4(patch.last4);
              if (l4) next.last4 = l4;
              else delete next.last4;
            }
            return next;
          }),
        })),

      setArchived: (id, archived) => {
        set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, archived } : a)) }));
        if (archived) clearAccountReferences(id);
      },

      deleteAccount: (id) => {
        useTransactionsStore.getState().removeByAccount(id);
        useSubscriptionsStore.getState().pauseByAccount(id);
        set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id) }));
        clearAccountReferences(id);
      },

      moveAccount: (id, direction) => {
        const all = sortAccounts(get().accounts);
        const target = all.find((a) => a.id === id);
        if (!target) return;
        const peers = all.filter((a) => a.archived === target.archived);
        const idx = peers.findIndex((a) => a.id === id);
        const swapWith = peers[idx + direction];
        if (!swapWith) return;
        set((s) => ({
          accounts: s.accounts.map((a) => {
            if (a.id === target.id) return { ...a, order: swapWith.order };
            if (a.id === swapWith.id) return { ...a, order: target.order };
            return a;
          }),
        }));
      },

      replaceAll: (accounts) => set({ accounts }),
    }),
    {
      name: STORAGE_KEYS.accounts,
      version: 1,
      storage: asyncJSONStorage<Pick<AccountsState, 'accounts'>>(),
      partialize: (s) => ({ accounts: s.accounts }),
    },
  ),
);

/** Clears settings that point at an account that is no longer usable. */
function clearAccountReferences(id: string): void {
  const settings = useSettingsStore.getState();
  const patch: { defaultAccountId?: null; lastUsedAccountId?: null } = {};
  if (settings.defaultAccountId === id) patch.defaultAccountId = null;
  if (settings.lastUsedAccountId === id) patch.lastUsedAccountId = null;
  if (Object.keys(patch).length > 0) settings.update(patch);
}
