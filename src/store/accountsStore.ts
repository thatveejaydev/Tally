import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Account, AccountInterest, AccountKind } from '../types/models';
import { newId, nowISO } from '../lib/id';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { DEFAULT_CURRENCY } from '../lib/money';
import { reorderSubset } from '../lib/reorder';
import { canHavePockets, isPocket } from '../lib/pockets';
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
  mainPocketName?: string;
  spendable?: boolean;
  pocketsEnabled?: boolean;
}

export interface PocketInput {
  name: string;
  startingBalance: number;
  spendable: boolean;
  interest?: InterestInput | null;
}

export interface InterestInput {
  rate: number;
}

interface AccountsState {
  accounts: Account[];
  addAccount: (input: AccountInput) => Account;
  updateAccount: (id: string, patch: Partial<AccountInput>) => void;
  /** Archiving a card archives its pockets too; restoring a pocket restores its card. */
  setArchived: (id: string, archived: boolean) => void;
  /** Adds a pocket inside `parentId`. Returns undefined if that account can't hold pockets. */
  addPocket: (parentId: string, input: PocketInput) => Account | undefined;
  /** Turns an existing top-level card into a pocket of `parentId` (history is kept). */
  moveIntoPocket: (id: string, parentId: string) => void;
  /** Turns a pocket back into its own card, named "<card> <pocket>" with the card's look. */
  detachPocket: (id: string) => void;
  /** Records the last month that has an interest entry. */
  setInterestPostedThrough: (id: string, month: string) => void;
  /** Records that the balance was just matched against the bank (clears the interest reminder). */
  setInterestCheckedAt: (id: string, at: string) => void;
  /** Deletes the account (and its pockets) AND every transaction that references them. Their subscriptions are paused. */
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
          ...(input.mainPocketName?.trim() ? { mainPocketName: input.mainPocketName.trim() } : null),
          ...(input.spendable === false ? { spendable: false } : null),
          ...(input.pocketsEnabled ? { pocketsEnabled: true } : null),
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
            if ('mainPocketName' in patch) {
              const m = patch.mainPocketName?.trim();
              if (m) next.mainPocketName = m;
              else delete next.mainPocketName;
            }
            if ('pocketsEnabled' in patch) {
              if (patch.pocketsEnabled) next.pocketsEnabled = true;
              else delete next.pocketsEnabled;
            }
            if ('spendable' in patch) {
              if (patch.spendable === false) next.spendable = false;
              else delete next.spendable;
            }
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
        const target = get().accounts.find((a) => a.id === id);
        if (!target) return;
        // A card's pockets follow it; restoring a pocket of an archived card restores the card.
        const affected = new Set([id]);
        if (!isPocket(target)) {
          for (const a of get().accounts) if (a.parentId === id) affected.add(a.id);
        } else if (!archived && target.parentId) {
          affected.add(target.parentId);
        }
        set((s) => ({ accounts: s.accounts.map((a) => (affected.has(a.id) ? { ...a, archived } : a)) }));
        if (archived) for (const a of affected) clearAccountReferences(a);
      },

      addPocket: (parentId, input) => {
        const parent = get().accounts.find((a) => a.id === parentId);
        if (!parent || !canHavePockets(parent)) return undefined;
        const pocket = get().addAccount({
          providerId: parent.providerId,
          name: input.name,
          kind: input.spendable ? parent.kind : 'savings',
          startingBalance: input.startingBalance,
          interest: input.interest,
          spendable: input.spendable,
        });
        set((s) => ({
          accounts: s.accounts.map((a) =>
            a.id === pocket.id ? { ...a, parentId } : a.id === parentId ? { ...a, pocketsEnabled: true } : a,
          ),
        }));
        return { ...pocket, parentId };
      },

      moveIntoPocket: (id, parentId) => {
        const accounts = get().accounts;
        const parent = accounts.find((a) => a.id === parentId);
        const target = accounts.find((a) => a.id === id);
        if (!parent || !target || id === parentId || !canHavePockets(parent) || isPocket(target)) return;
        if (accounts.some((a) => a.parentId === id)) return; // one level only
        set((s) => ({
          accounts: s.accounts.map((a) => {
            if (a.id === parentId) return { ...a, pocketsEnabled: true };
            if (a.id !== id) return a;
            const { mainPocketName: _m, pocketsEnabled: _e, ...rest } = a;
            return { ...rest, name: pocketNameFrom(a.name, parent.name), parentId, archived: parent.archived };
          }),
        }));
      },

      detachPocket: (id) => {
        const accounts = get().accounts;
        const pocket = accounts.find((a) => a.id === id);
        const parent = pocket?.parentId ? accounts.find((a) => a.id === pocket.parentId) : undefined;
        const maxOrder = accounts.reduce((m, a) => Math.max(m, a.order), -1);
        set((s) => ({
          accounts: s.accounts.map((a) => {
            if (a.id !== id) return a;
            const { parentId: _p, ...rest } = a;
            if (!parent) return rest;
            return {
              ...rest,
              providerId: parent.providerId,
              name: `${parent.name} ${a.name}`.slice(0, 28),
              order: maxOrder + 1,
              ...(parent.customGradient ? { customGradient: parent.customGradient } : null),
              ...(parent.customPattern ? { customPattern: parent.customPattern } : null),
            };
          }),
        }));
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
        // Deleting a card deletes its pockets as well.
        const ids = [id, ...get().accounts.filter((a) => a.parentId === id).map((a) => a.id)];
        for (const x of ids) {
          useTransactionsStore.getState().removeByAccount(x);
          useSubscriptionsStore.getState().pauseByAccount(x);
        }
        const gone = new Set(ids);
        set((s) => ({ accounts: s.accounts.filter((a) => !gone.has(a.id)) }));
        for (const x of ids) clearAccountReferences(x);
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

/** "Maya savings" moved into "Maya" → "Savings" (the card name is shown next to it anyway). */
function pocketNameFrom(name: string, parentName: string): string {
  const n = name.trim();
  const p = parentName.trim();
  if (p && n.toLowerCase().startsWith(`${p.toLowerCase()} `)) {
    const rest = n.slice(p.length).trim();
    if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return n;
}

/** Clears settings that point at an account that is no longer usable. */
function clearAccountReferences(id: string): void {
  const settings = useSettingsStore.getState();
  const patch: { defaultAccountId?: null; lastUsedAccountId?: null } = {};
  if (settings.defaultAccountId === id) patch.defaultAccountId = null;
  if (settings.lastUsedAccountId === id) patch.lastUsedAccountId = null;
  if (Object.keys(patch).length > 0) settings.update(patch);
}
