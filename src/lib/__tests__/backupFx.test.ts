import assert from 'node:assert/strict';
import test from 'node:test';
import type { BackupFile } from '../../types/models.ts';
import { DEFAULT_SETTINGS } from '../../constants/settings.ts';
import { validateBackup } from '../backupSchema.ts';

const valid: BackupFile = {
  app: 'tally',
  schemaVersion: 4,
  exportedAt: '2026-10-01T09:00:00.000Z',
  accounts: [],
  transactions: [],
  categories: [],
  subscriptions: [],
  loans: [],
  settings: DEFAULT_SETTINGS,
};

function restored(input: unknown): BackupFile {
  const result = validateBackup(input);
  assert.ok('backup' in result);
  return result.backup;
}

function expectInvalid(input: unknown, reason: RegExp) {
  const result = validateBackup(input);
  assert.ok('error' in result);
  assert.match(result.error, reason);
}

test('v3 restores only validated FX preferences and older backups have no FX block', () => {
  const fx = { manual: { 'USD:PHP': 56, 'legacy:SGD': 40 }, markups: { 'card-id:USD:PHP': -0.05 } };
  assert.deepEqual(restored({ ...valid, fx: { ...fx, market: { USD: 56 }, base: 'PHP' } }).fx, fx);
  assert.equal(restored({ ...valid, schemaVersion: 2 }).fx, undefined);
  expectInvalid({ ...valid, fx: { ...fx, manual: { USD: 56 } } }, /invalid exchange rates/);
  expectInvalid({ ...valid, fx: { ...fx, manual: { 'USD:USD': 1 } } }, /invalid exchange rates/);
  expectInvalid({ ...valid, fx: { ...fx, manual: { 'USD:PHP': NaN } } }, /invalid exchange rates/);
  expectInvalid({ ...valid, fx: { ...fx, markups: { 'USD:PHP': 0 } } }, /invalid exchange rates/);
  expectInvalid({ ...valid, fx: { ...fx, markups: { 'card-id:USD:PHP': 0.21 } } }, /invalid exchange rates/);
});
