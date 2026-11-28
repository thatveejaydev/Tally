import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Account, AccountInterest, AccountKind } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_CURRENCY } from '../lib/money';
import { reorderSubset } from '../lib/reorder';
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
  customPattern?: string;
  /** Interest settings; null turns interest tracking off. */
  interest?: InterestInput | null;
}

export interface InterestInput {
  rate: number;
}

interface AccountsState {
  accounts: Account[];
  addAccount: (input: AccountInput) => Account;
  updateAccount: (id: string, patch: Partial<AccountInput>) => void;
  setArchived: (id: string, archived: boolean) => void;
  /** Records the last month that has an interest entry. */
  setInterestPostedThrough: (id: string, month: string) => void;
  /** Records that the balance was just matched against the bank (clears the interest reminder). */
  setInterestCheckedAt: (id: string, at: string) => void;
  /** Deletes the account AND every transaction that references it. Its subscriptions are paused. */
  deleteAccount: (id: string) => void;
  /**
   * Puts the given accounts in this order, within the slots they already hold (e.g. only the
   * active ones; archived accounts keep their place). Orders are renumbered 0…n-1.
   */
  reorderAccounts: (orderedIds: string[]) => void;
  replaceAll: (accounts: Account[]) => void;
}

function cleanLast4(v: string | undefined): string | undefined {
  const digits = (v ?? '').replace(/\D/g, '').slice(-4);
  return digits.length > 0 ? digits : undefined;
}

function cleanRate(rate: number): number {
  return Number.isFinite(rate) ? Math.min(100, Math.max(0, Math.round(rate * 1000) / 1000)) : 0;
}

/** Keeps the tracking start and progress when only the rate changes. */
function nextInterest(current: AccountInterest | undefined, input: InterestInput): AccountInterest {
  return {
    rate: cleanRate(input.rate),
    since: current?.since ?? nowISO(),
    ...(current?.postedThrough ? { postedThrough: current.postedThrough } : null),
  };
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
          ...(input.customPattern ? { customPattern: input.customPattern } : null),
          ...(input.interest ? { interest: nextInterest(undefined, input.interest) } : null),
        };
        set((s) => ({ accounts: [...s.accounts, account] }));
        return account;
      },

      updateAccount: (id, patch) =>
        set((s) => ({
          accounts: s.accounts.map((a) => {
            if (a.id !== id) return a;
            const { interest, ...rest } = patch;
            const next: Account = { ...a, ...rest };
            if (interest === null) delete next.interest;
            else if (interest) next.interest = nextInterest(a.interest, interest);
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

      setInterestPostedThrough: (id, month) =>
        set((s) => ({
          accounts: s.accounts.map((a) =>
            a.id === id && a.interest && (a.interest.postedThrough ?? '') < month
              ? { ...a, interest: { ...a.interest, postedThrough: month } }
              : a,
          ),
        })),

      setInterestCheckedAt: (id, at) =>
        set((s) => ({
          accounts: s.accounts.map((a) => (a.id === id && a.interest ? { ...a, interest: { ...a.interest, checkedAt: at } } : a)),
        })),

      deleteAccount: (id) => {
        useTransactionsStore.getState().removeByAccount(id);
        useSubscriptionsStore.getState().pauseByAccount(id);
        set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id) }));
        clearAccountReferences(id);
      },

      reorderAccounts: (orderedIds) => {
        const next = reorderSubset(sortAccounts(get().accounts), orderedIds);
        const order = new Map(next.map((a, i) => [a.id, i]));
        set((s) => ({ accounts: s.accounts.map((a) => ({ ...a, order: order.get(a.id) ?? a.order })) }));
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
