/**
 * Unit tests for pure UI/accessibility/performance helpers (color names & account label map).
 * Run with: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_COLORS } from '../../constants/categories.ts';
import { buildAccountLabelMap } from '../accountLabels.ts';
import { CARD_GRADIENT_NAMES, cardGradientName, categoryColorName } from '../colorNames.ts';
import { accountLabel } from '../pockets.ts';
import type { Account } from '../../types/models.ts';

function acc(partial: Partial<Account> & Pick<Account, 'id' | 'name'>): Account {
  return {
    providerId: 'maya',
    kind: 'ewallet',
    startingBalance: 0,
    currency: 'PHP',
    order: 0,
    archived: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

test('categoryColorName returns a distinct human-readable name for every palette swatch', () => {
  const names = CATEGORY_COLORS.map((hex) => categoryColorName(hex));
  for (const name of names) {
    assert.ok(name.length > 0 && !name.includes('#'), `expected readable name, got "${name}"`);
    assert.notEqual(name, 'Custom color');
  }
  assert.equal(new Set(names).size, CATEGORY_COLORS.length);
  // Case-insensitive and safe fallback.
  assert.equal(categoryColorName('#f97316'), 'Orange');
  assert.equal(categoryColorName('#123456'), 'Custom color');
});

test('cardGradientName returns human-readable names for custom card presets without hex', () => {
  const entries = Object.entries(CARD_GRADIENT_NAMES);
  assert.ok(entries.length >= 12);
  for (const [key, expected] of entries) {
    const [a, b] = key.split('-') as [string, string];
    assert.equal(cardGradientName([a.toLowerCase(), b.toLowerCase()]), expected);
    assert.ok(!expected.includes('#'));
  }
  assert.equal(cardGradientName(['#123456', '#654321']), 'Custom color');
});

test('buildAccountLabelMap matches accountLabel for cards, pockets, archived pockets, and orphans', () => {
  const accounts: Account[] = [
    acc({ id: 'maya', name: 'Maya', mainPocketName: 'Wallet' }),
    acc({ id: 'maya-sav', name: 'Savings', parentId: 'maya' }),
    acc({ id: 'maya-old', name: 'Old Goal', parentId: 'maya', archived: true }),
    acc({ id: 'bdo', name: 'BDO', providerId: 'bdo', kind: 'bank' }),
    acc({ id: 'bpi', name: 'BPI', providerId: 'bpi', kind: 'bank' }),
    acc({ id: 'bpi-arch', name: 'Archived Pocket', parentId: 'bpi', archived: true }),
    acc({ id: 'orphan', name: 'Orphan', parentId: 'missing-parent' }),
  ];

  const map = buildAccountLabelMap(accounts);
  assert.equal(map.size, accounts.length);
  for (const a of accounts) {
    assert.equal(map.get(a.id), accountLabel(a, accounts), `mismatch for ${a.id}`);
  }
  assert.equal(map.get('maya'), 'Maya · Wallet');
  assert.equal(map.get('maya-sav'), 'Maya · Savings');
  assert.equal(map.get('bdo'), 'BDO');
  assert.equal(map.get('bpi'), 'BPI'); // only archived pocket -> plain name
  assert.equal(map.get('bpi-arch'), 'BPI · Archived Pocket');
  assert.equal(map.get('orphan'), 'Orphan');
});
