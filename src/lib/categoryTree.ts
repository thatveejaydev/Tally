/**
 * Sub-categories: one level of nesting (parent → children). Pure helpers, unit-tested.
 *
 * A transaction stores a single `categoryId`, which may be a parent or a child. Totals roll
 * children up into their parent; filtering by a parent also matches its children.
 */
import { FEE_CATEGORY_ID, isSystemCategory } from '../constants/categories.ts';
import type { Category, CategoryType } from '../types/models.ts';

type Cat = Pick<Category, 'id' | 'type' | 'parentId'>;

/** Built-in categories (Fees, balance adjustments, loans) can't be a parent or a child. */
export function canNest(id: string): boolean {
  return id !== FEE_CATEGORY_ID && !isSystemCategory(id);
}

export function childrenOf<C extends Cat>(categories: readonly C[], parentId: string): C[] {
  return categories.filter((c) => c.parentId === parentId);
}

export function hasChildren(categories: readonly Cat[], id: string): boolean {
  return categories.some((c) => c.parentId === id);
}

/** The id totals roll up to: a child's parent, otherwise the id itself. */
export function rollupId(byId: ReadonlyMap<string, Cat>, id: string): string {
  const parentId = byId.get(id)?.parentId;
  return parentId && byId.has(parentId) ? parentId : id;
}

/** The id plus its children's ids (what a category filter matches). */
export function descendantIds(categories: readonly Cat[], id: string): Set<string> {
  return new Set([id, ...childrenOf(categories, id).map((c) => c.id)]);
}

/**
 * Why `cat` can't go under `parentId`, or null if it can (or `parentId` is empty: top level).
 * `cat.id` is missing for a category that doesn't exist yet.
 */
export function parentError(
  categories: readonly Cat[],
  cat: { id?: string; type: CategoryType },
  parentId: string | null | undefined,
): string | null {
  if (!parentId) return null;
  const parent = categories.find((c) => c.id === parentId);
  if (!parent) return 'That parent category no longer exists.';
  if (parent.id === cat.id) return "A category can't be its own parent.";
  if (parent.type !== cat.type) return `The parent must also be an ${cat.type} category.`;
  if (!canNest(parent.id) || (cat.id !== undefined && !canNest(cat.id))) return "Built-in categories can't be nested.";
  if (parent.parentId) return "Sub-categories can't have their own sub-categories.";
  if (cat.id !== undefined && hasChildren(categories, cat.id)) return 'Move its sub-categories out first.';
  return null;
}

/**
 * Drops every `parentId` that breaks the rules (missing parent, other type, built-in, or a parent
 * that is itself a child, including cycles). Returns the input unchanged when nothing is wrong.
 */
export function sanitizeTree<C extends Cat>(categories: readonly C[]): C[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const okLink = (c: C): boolean => {
    if (!c.parentId) return false;
    const p = byId.get(c.parentId);
    return !!p && p.id !== c.id && p.type === c.type && canNest(p.id) && canNest(c.id);
  };
  // A link only stands if the parent has no (valid) parent of its own.
  const keep = (c: C): boolean => okLink(c) && !okLink(byId.get(c.parentId!)!);
  let changed = false;
  const out = categories.map((c) => {
    if (c.parentId === undefined || keep(c)) return c;
    changed = true;
    const { parentId: _drop, ...rest } = c;
    return rest as C;
  });
  return changed ? out : (categories as C[]);
}

/** Display order: each top-level category followed by its children (both in list order). */
export function treeOrder<C extends Cat>(categories: readonly C[]): C[] {
  const ids = new Set(categories.map((c) => c.id));
  const out: C[] = [];
  for (const c of categories) {
    if (c.parentId && ids.has(c.parentId)) continue;
    out.push(c);
    for (const k of categories) if (k.parentId === c.id) out.push(k);
  }
  return out;
}

/** "Food › Groceries" for a child, the plain name otherwise. */
export function categoryPathName(byId: ReadonlyMap<string, Pick<Category, 'name' | 'parentId'>>, id: string): string {
  const c = byId.get(id);
  if (!c) return '';
  const parent = c.parentId ? byId.get(c.parentId) : undefined;
  return parent ? `${parent.name} › ${c.name}` : c.name;
}

export interface Total {
  categoryId: string;
  total: number;
  count: number;
}

/** Per-category totals rolled up into parents, sorted by total descending. */
export function rollupTotals(totals: readonly Total[], categories: readonly Cat[]): Total[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const map = new Map<string, Total>();
  for (const t of totals) {
    const id = rollupId(byId, t.categoryId);
    const cur = map.get(id) ?? { categoryId: id, total: 0, count: 0 };
    cur.total += t.total;
    cur.count += t.count;
    map.set(id, cur);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

/** The totals of a parent's children plus the parent itself ("<Parent> (general)"), sorted by total descending. */
export function totalsWithin(totals: readonly Total[], categories: readonly Cat[], parentId: string): Total[] {
  const ids = descendantIds(categories, parentId);
  return totals.filter((t) => ids.has(t.categoryId)).sort((a, b) => b.total - a.total);
}
