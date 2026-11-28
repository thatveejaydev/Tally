/**
 * Pockets: separate balances inside one bank/e-wallet (e.g. Maya Wallet + Maya Savings).
 *
 * A pocket is an ordinary account with `parentId`, so balances, transfers, interest and
 * "Match bank balance" work on it unchanged. The parent account is itself the main pocket.
 * Pockets are one level deep: a pocket can't have pockets. Pure, no React Native imports.
 */
import type { Account } from '../types/models';

/** Providers whose accounts can't hold pockets. */
const NO_POCKET_PROVIDERS = new Set(['cash']);

export const DEFAULT_MAIN_POCKET_NAME = 'Main';

export function isPocket(a: Pick<Account, 'parentId'>): boolean {
  return a.parentId !== undefined;
}

/** Pockets of `parentId`, in manual order. */
export function pocketsOf<T extends Pick<Account, 'parentId' | 'order' | 'createdAt'>>(accounts: readonly T[], parentId: string): T[] {
  return accounts
    .filter((a) => a.parentId === parentId)
    .sort((a, b) => a.order - b.order || (a.createdAt < b.createdAt ? -1 : 1));
}

/** Whether `a` can have pockets added to it. */
export function canHavePockets(a: Pick<Account, 'parentId' | 'providerId'>): boolean {
  return !isPocket(a) && !NO_POCKET_PROVIDERS.has(a.providerId);
}

/** Whether the card shows pockets: the "Has pockets" toggle is on, or it already has some. */
export function pocketsEnabled(a: Account, accounts: readonly Account[]): boolean {
  return canHavePockets(a) && (a.pocketsEnabled === true || accounts.some((p) => p.parentId === a.id));
}

/** Name of the parent's own balance once it has pockets ("Wallet", "Main"…). */
export function mainPocketName(parent: Pick<Account, 'mainPocketName'>): string {
  return parent.mainPocketName?.trim() || DEFAULT_MAIN_POCKET_NAME;
}

/**
 * Accounts that can become a pocket of `parent`: other top-level cards from the same provider
 * that don't have pockets of their own.
 */
export function movableIntoPockets(accounts: readonly Account[], parent: Account): Account[] {
  if (!canHavePockets(parent)) return [];
  const parents = new Set(accounts.map((a) => a.parentId).filter((id): id is string => id !== undefined));
  return accounts.filter(
    (a) => a.id !== parent.id && !isPocket(a) && !parents.has(a.id) && !a.archived && a.providerId === parent.providerId,
  );
}

/**
 * Sorted accounts regrouped so each parent is directly followed by its pockets
 * (cards keep their manual order; pockets follow their own order).
 * Pockets whose parent is missing are kept as top-level entries.
 */
export function withPocketsGrouped(sorted: readonly Account[]): Account[] {
  const ids = new Set(sorted.map((a) => a.id));
  const byParent = new Map<string, Account[]>();
  for (const a of sorted) {
    if (a.parentId !== undefined && ids.has(a.parentId)) {
      const list = byParent.get(a.parentId) ?? [];
      list.push(a);
      byParent.set(a.parentId, list);
    }
  }
  const out: Account[] = [];
  for (const a of sorted) {
    if (a.parentId !== undefined && ids.has(a.parentId)) continue;
    out.push(a);
    const kids = byParent.get(a.id);
    if (kids) out.push(...kids);
  }
  return out;
}

/**
 * Display name for pickers and transaction rows: "Maya · Savings" for a pocket,
 * "Maya · Wallet" for a parent that has active pockets, otherwise the plain name.
 */
export function accountLabel(a: Account, accounts: readonly Account[]): string {
  if (a.parentId !== undefined) {
    const parent = accounts.find((p) => p.id === a.parentId);
    return parent ? `${parent.name} · ${a.name}` : a.name;
  }
  const hasPockets = accounts.some((p) => p.parentId === a.id && !p.archived);
  return hasPockets ? `${a.name} · ${mainPocketName(a)}` : a.name;
}

/** The parent's own balance plus every non-archived pocket. */
export function groupBalance(parentId: string, accounts: readonly Account[], balances: Readonly<Record<string, number>>): number {
  let total = balances[parentId] ?? 0;
  for (const a of accounts) if (a.parentId === parentId && !a.archived) total += balances[a.id] ?? 0;
  return total;
}

/** Whether an account counts toward the spendable total (pockets can opt out, e.g. savings). */
export function isSpendable(a: Pick<Account, 'spendable'>): boolean {
  return a.spendable !== false;
}

/** Spendable vs. set-aside totals over non-archived accounts. */
export function spendableSplit(
  accounts: readonly Account[],
  balances: Readonly<Record<string, number>>,
): { spendable: number; saved: number } {
  let spendable = 0;
  let saved = 0;
  for (const a of accounts) {
    if (a.archived) continue;
    if (isSpendable(a)) spendable += balances[a.id] ?? 0;
    else saved += balances[a.id] ?? 0;
  }
  return { spendable, saved };
}

/**
 * Drops `parentId` links that can't be honored (missing parent, parent that is itself a
 * pocket, or a self-link), e.g. after importing a hand-edited backup.
 */
export function sanitizePocketLinks(accounts: readonly Account[]): Account[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  return accounts.map((a) => {
    if (a.parentId === undefined) return a;
    const parent = byId.get(a.parentId);
    if (parent && parent.id !== a.id && parent.parentId === undefined && canHavePockets(parent)) return a;
    const { parentId: _drop, ...rest } = a;
    return rest;
  });
}
