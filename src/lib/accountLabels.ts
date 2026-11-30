/**
 * Precomputed O(1) lookup map for account display labels. Pure module (no React Native imports)
 * so it can be unit tested alongside `accountLabel` in `pockets.ts`.
 */
import type { Account } from '../types/models.ts';
import { mainPocketName } from './pockets.ts';

/**
 * Builds a `Map<accountId, label>` in a single O(N) pass per accounts change, matching
 * `accountLabel`: "Maya · Savings" for a pocket, "Maya · Wallet" for a parent with active
 * pockets, otherwise the plain name.
 */
export function buildAccountLabelMap(accounts: readonly Account[]): ReadonlyMap<string, string> {
  const byId = new Map<string, Account>();
  const parentsWithActivePockets = new Set<string>();
  for (const a of accounts) {
    byId.set(a.id, a);
    if (a.parentId !== undefined && !a.archived) {
      parentsWithActivePockets.add(a.parentId);
    }
  }
  const labels = new Map<string, string>();
  for (const a of accounts) {
    if (a.parentId !== undefined) {
      const parent = byId.get(a.parentId);
      labels.set(a.id, parent ? `${parent.name} · ${a.name}` : a.name);
    } else {
      labels.set(a.id, parentsWithActivePockets.has(a.id) ? `${a.name} · ${mainPocketName(a)}` : a.name);
    }
  }
  return labels;
}
