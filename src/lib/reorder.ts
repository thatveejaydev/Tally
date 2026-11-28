/** Pure helpers for drag-to-reorder lists. */

/** Returns `items` with the one at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length || from === to) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved as T);
  return next;
}

/**
 * Position map (`id → index`) after moving whatever sits at `from` to `to`.
 * Runs on the UI thread during a drag, hence the worklet directive.
 */
export function movePositions(positions: Readonly<Record<string, number>>, from: number, to: number): Record<string, number> {
  'worklet';
  const next: Record<string, number> = {};
  for (const id in positions) {
    const p = positions[id]!;
    if (p === from) next[id] = to;
    else if (from < to && p > from && p <= to) next[id] = p - 1;
    else if (from > to && p >= to && p < from) next[id] = p + 1;
    else next[id] = p;
  }
  return next;
}

/**
 * Reorders the items whose ids are in `orderedIds` into that order, keeping them in the
 * slots they already occupy. Everything else (e.g. the other category type, hidden system
 * categories) stays exactly where it was. Unknown ids are ignored.
 */
export function reorderSubset<T extends { id: string }>(all: readonly T[], orderedIds: readonly string[]): T[] {
  const byId = new Map(all.map((x) => [x.id, x]));
  const wanted = orderedIds.filter((id, i) => byId.has(id) && orderedIds.indexOf(id) === i);
  const inSubset = new Set(wanted);
  const queue = wanted.map((id) => byId.get(id)!);
  let k = 0;
  return all.map((x) => (inSubset.has(x.id) ? queue[k++]! : x));
}
