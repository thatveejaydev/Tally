import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEE_CATEGORY_ID } from '../../constants/categories.ts';
import {
  categoryPathName,
  descendantIds,
  parentError,
  rollupTotals,
  sanitizeTree,
  totalsWithin,
  treeOrder,
} from '../categoryTree.ts';
import { ADJUST_OUT_CATEGORY_ID } from '../interest.ts';
import { buildTransactionsCSV } from '../transactionsCSV.ts';
import type { Category, Transaction } from '../../types/models.ts';

const cat = (id: string, parentId?: string, type: Category['type'] = 'expense'): Category => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  type,
  icon: 'pricetag',
  color: '#F97316',
  ...(parentId ? { parentId } : null),
});

const tree: Category[] = [
  cat('food'),
  cat('bills'),
  cat('groceries', 'food'),
  cat('coffee', 'food'),
  cat('salary', undefined, 'income'),
  cat(FEE_CATEGORY_ID),
];

test('parentError enforces one level, same type, and no built-ins', () => {
  assert.equal(parentError(tree, { type: 'expense' }, 'food'), null);
  assert.equal(parentError(tree, { id: 'bills', type: 'expense' }, 'food'), null);
  assert.equal(parentError(tree, { id: 'bills', type: 'expense' }, undefined), null);
  assert.match(parentError(tree, { type: 'expense' }, 'groceries')!, /own sub-categories/);
  assert.match(parentError(tree, { id: 'food', type: 'expense' }, 'bills')!, /sub-categories out first/);
  assert.match(parentError(tree, { id: 'food', type: 'expense' }, 'food')!, /own parent/);
  assert.match(parentError(tree, { type: 'income' }, 'food')!, /income/);
  assert.match(parentError(tree, { type: 'expense' }, FEE_CATEGORY_ID)!, /Built-in/);
  assert.match(parentError(tree, { id: FEE_CATEGORY_ID, type: 'expense' }, 'bills')!, /Built-in/);
  assert.match(parentError(tree, { type: 'expense' }, 'missing')!, /no longer exists/);
});

test('sanitizeTree drops broken links and keeps valid ones', () => {
  assert.equal(sanitizeTree(tree), tree, 'unchanged input is returned as is');
  const broken = [
    cat('a'),
    cat('b', 'a'),
    cat('c', 'b'), // grandchild
    cat('x', 'y'),
    cat('y', 'x'), // cycle
    cat('orphan', 'gone'),
    cat('inc', 'a', 'income'), // other type
    cat('fee-child', FEE_CATEGORY_ID),
    cat(FEE_CATEGORY_ID, 'a'),
    cat(ADJUST_OUT_CATEGORY_ID, 'a'),
  ];
  const out = sanitizeTree(broken);
  assert.deepEqual(
    out.filter((c) => c.parentId).map((c) => [c.id, c.parentId]),
    [['b', 'a']],
  );
  assert.ok(out.every((c) => !('parentId' in c) || c.parentId));
});

test('treeOrder puts children right after their parent', () => {
  assert.deepEqual(treeOrder(tree).map((c) => c.id), ['food', 'groceries', 'coffee', 'bills', 'salary', FEE_CATEGORY_ID]);
});

test('descendantIds and path names', () => {
  assert.deepEqual([...descendantIds(tree, 'food')].sort(), ['coffee', 'food', 'groceries']);
  assert.deepEqual([...descendantIds(tree, 'groceries')], ['groceries']);
  const byId = new Map(tree.map((c) => [c.id, c]));
  assert.equal(categoryPathName(byId, 'groceries'), 'Food › Groceries');
  assert.equal(categoryPathName(byId, 'food'), 'Food');
  assert.equal(categoryPathName(byId, 'missing'), '');
});

test('rollupTotals sums children into parents; totalsWithin breaks a parent down', () => {
  const totals = [
    { categoryId: 'groceries', total: 500, count: 2 },
    { categoryId: 'bills', total: 900, count: 1 },
    { categoryId: 'food', total: 100, count: 1 },
    { categoryId: 'coffee', total: 450, count: 3 },
    { categoryId: 'deleted', total: 10, count: 1 },
  ];
  assert.deepEqual(rollupTotals(totals, tree), [
    { categoryId: 'food', total: 1050, count: 6 },
    { categoryId: 'bills', total: 900, count: 1 },
    { categoryId: 'deleted', total: 10, count: 1 },
  ]);
  assert.deepEqual(totalsWithin(totals, tree, 'food').map((t) => t.categoryId), ['groceries', 'coffee', 'food']);
});

test('CSV exports the parent category next to the category', () => {
  const t: Transaction = {
    id: 't1',
    type: 'expense',
    amount: 1250,
    accountId: 'main',
    categoryId: 'groceries',
    date: new Date(2026, 0, 10, 10, 5).toISOString(),
    createdAt: new Date(2026, 0, 10, 10, 5).toISOString(),
  } as Transaction;
  const csv = buildTransactionsCSV({ accounts: [], categories: tree, subscriptions: [], transactions: [t], currency: 'PHP' });
  const [header, row] = csv.split('\r\n');
  assert.ok(header?.includes(',Category,Parent Category,Note,'));
  assert.ok(row?.includes(',Groceries,Food,'));
});
