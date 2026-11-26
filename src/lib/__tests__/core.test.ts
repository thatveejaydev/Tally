/**
 * Unit tests for pure money/balance logic.
 * Run with: npm test   (uses Node's built-in test runner + type stripping)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeBalances, computeTotalBalance, transactionEffectOnAccount } from '../balance.ts';
import { parseToCentavos, sanitizeAmountInput, centavosToInput, formatCentavosPlain } from '../money.ts';
import type { Account, Transaction } from '../../types/models.ts';

const now = '2026-11-27T00:00:00.000Z';

function account(id: string, startingBalance: number, archived = false): Account {
  return {
    id,
    providerId: 'gcash',
    name: id,
    kind: 'ewallet',
    startingBalance,
    currency: 'PHP',
    order: 0,
    archived,
    createdAt: now,
  };
}

function tx(partial: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'accountId'>): Transaction {
  return { id: Math.random().toString(), date: now, createdAt: now, updatedAt: now, ...partial };
}

test('expense lowers and income raises the balance', () => {
  const b = computeBalances(
    [account('a', 100_00)],
    [tx({ type: 'expense', amount: 30_00, accountId: 'a' }), tx({ type: 'income', amount: 5_50, accountId: 'a' })],
  );
  assert.equal(b.a, 75_50);
});

test('transfer of ₱500 with ₱15 fee: source −₱515, destination +₱500', () => {
  const b = computeBalances(
    [account('gcash', 1000_00), account('bpi', 0)],
    [tx({ type: 'transfer', amount: 500_00, transferFee: 15_00, accountId: 'gcash', toAccountId: 'bpi' })],
  );
  assert.equal(b.gcash, 485_00);
  assert.equal(b.bpi, 500_00);
});

test('total excludes archived accounts', () => {
  const accounts = [account('a', 100_00), account('b', 50_00, true)];
  assert.equal(computeTotalBalance(accounts, computeBalances(accounts, [])), 100_00);
});

test('effect on account', () => {
  const t = tx({ type: 'transfer', amount: 100, transferFee: 10, accountId: 'a', toAccountId: 'b' });
  assert.equal(transactionEffectOnAccount(t, 'a'), -110);
  assert.equal(transactionEffectOnAccount(t, 'b'), 100);
  assert.equal(transactionEffectOnAccount(t, 'c'), 0);
});

test('parseToCentavos avoids float errors', () => {
  assert.equal(parseToCentavos('1,250.50'), 125050);
  assert.equal(parseToCentavos('0.1'), 10);
  assert.equal(parseToCentavos('19.99'), 1999);
  assert.equal(parseToCentavos('.5'), 50);
  assert.equal(parseToCentavos('0'), 0);
  assert.equal(parseToCentavos(''), null);
  assert.equal(parseToCentavos('1.234'), null);
  assert.equal(parseToCentavos('abc'), null);
});

test('sanitizeAmountInput', () => {
  assert.equal(sanitizeAmountInput('12.345'), '12.34');
  assert.equal(sanitizeAmountInput('1.2.3'), '1.23');
  assert.equal(sanitizeAmountInput('007'), '7');
  assert.equal(sanitizeAmountInput('.5'), '0.5');
  assert.equal(sanitizeAmountInput('1,000'), '1000');
});

test('centavosToInput / plain format', () => {
  assert.equal(centavosToInput(125050), '1250.50');
  assert.equal(centavosToInput(100000), '1000');
  assert.equal(formatCentavosPlain(125050), '₱1,250.50');
  assert.equal(formatCentavosPlain(-5), '-₱0.05');
});
