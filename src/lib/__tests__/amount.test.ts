import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AMOUNT_TOO_LARGE, applyAmountEdit, parsePastedAmount } from '../money.ts';

test('pasted decimal commas are read as decimals, not thousands', () => {
  assert.deepEqual(parsePastedAmount('12,50'), { raw: '12.50', error: null });
  assert.deepEqual(parsePastedAmount('1.250,50'), { raw: '1250.50', error: null });
  assert.deepEqual(parsePastedAmount('1,250.00'), { raw: '1250.00', error: null });
  assert.deepEqual(parsePastedAmount('1,000'), { raw: '1000', error: null });
  assert.deepEqual(parsePastedAmount('1.234.567'), { raw: '1234567', error: null });
  assert.deepEqual(parsePastedAmount('₱ 1,250.75'), { raw: '1250.75', error: null });
  assert.deepEqual(parsePastedAmount('PHP 500'), { raw: '500', error: null });
});

test('ambiguous or invalid pastes are rejected, not rewritten', () => {
  assert.ok(parsePastedAmount('1.250').error, 'third decimal');
  assert.ok(parsePastedAmount('1,2345').error, 'bad grouping');
  assert.ok(parsePastedAmount('-500').error, 'negative');
  assert.ok(parsePastedAmount('abc').error);
  assert.equal(parsePastedAmount('1,000,000,000').error, AMOUNT_TOO_LARGE);
});

test('typing keeps working with grouping commas on screen', () => {
  // "1,250" on screen, type "0" → 12500.
  assert.deepEqual(applyAmountEdit('1250', '1,2500'), { raw: '12500', error: null });
  // Backspace from "1,250" leaves "1,25" on screen: that's 125, not 1.25.
  assert.deepEqual(applyAmountEdit('1250', '1,25'), { raw: '125', error: null });
  assert.deepEqual(applyAmountEdit('12', '12.5'), { raw: '12.5', error: null });
  // A typed comma is the decimal key on comma-locale keyboards.
  assert.deepEqual(applyAmountEdit('12', '12,'), { raw: '12.', error: null });
  assert.deepEqual(applyAmountEdit('1250', '1,250,'), { raw: '1250.', error: null });
  assert.deepEqual(applyAmountEdit('', '5'), { raw: '5', error: null });
  assert.deepEqual(applyAmountEdit('5', ''), { raw: '', error: null });
});

test('pastes replace the field or merge with what is there', () => {
  assert.deepEqual(applyAmountEdit('', '12,50'), { raw: '12.50', error: null });
  assert.deepEqual(applyAmountEdit('999', '12,50'), { raw: '12.50', error: null });
  // Digits pasted after "1,250" join the number.
  assert.deepEqual(applyAmountEdit('1250', '1,25000'), { raw: '125000', error: null });
});

test('too-large amounts are rejected with an error instead of clipped', () => {
  assert.deepEqual(applyAmountEdit('', '1000000000'), { raw: '', error: AMOUNT_TOO_LARGE });
  assert.deepEqual(applyAmountEdit('999999999', '999,999,9990'), { raw: '999999999', error: AMOUNT_TOO_LARGE });
  assert.deepEqual(applyAmountEdit('', '999999999.99'), { raw: '999999999.99', error: null });
});

test('review fixes: grouped pastes over an existing value, select-all pastes, minus signs', () => {
  assert.deepEqual(applyAmountEdit('1250', '1,250,000'), { raw: '1250000', error: null });
  assert.deepEqual(applyAmountEdit('1000', '1,000,500.25'), { raw: '1000500.25', error: null });
  assert.deepEqual(applyAmountEdit('1000', '2,000,000'), { raw: '2000000', error: null });
  // "1,25" pasted over "1,000" shares the "1," prefix but is still 1.25.
  assert.deepEqual(applyAmountEdit('1000', '1,25'), { raw: '1.25', error: null });
  // "-500" pasted over "500".
  assert.ok(applyAmountEdit('500', '-500').error);
  assert.equal(applyAmountEdit('500', '-500').raw, '500');
});

test('review fixes: no gluing digits across text, backspace over a grouping comma', () => {
  assert.ok(parsePastedAmount('2026-11-30').error);
  assert.ok(parsePastedAmount('₱ 12-34').error);
  assert.ok(parsePastedAmount('Invoice #42: ₱50.00').error);
  assert.deepEqual(parsePastedAmount('500 PHP'), { raw: '500', error: null });
  // "1,250" with the cursor after the comma: backspace removes the "1".
  assert.deepEqual(applyAmountEdit('1250', '1250'), { raw: '250', error: null });
});

test('select-all paste over a value is a replacement, not a backspace', () => {
  // "1,250" fully selected, "1,25" pasted: 1.25. Without the selection it's a backspace: 125.
  assert.deepEqual(applyAmountEdit('1250', '1,25', { start: 0, end: 5 }), { raw: '1.25', error: null });
  assert.deepEqual(applyAmountEdit('1250', '1,25'), { raw: '125', error: null });
  // A collapsed caret is ordinary typing.
  assert.deepEqual(applyAmountEdit('1250', '1,25', { start: 5, end: 5 }), { raw: '125', error: null });
  // Typing a digit over a selection just replaces it.
  assert.deepEqual(applyAmountEdit('1250', '7', { start: 0, end: 5 }), { raw: '7', error: null });
});

test('unicode minus, accounting parentheses and stray inner spaces are rejected', () => {
  assert.ok(applyAmountEdit('', '−500').error);
  assert.ok(parsePastedAmount('−500').error);
  assert.ok(parsePastedAmount('(500.00)').error);
  assert.ok(parsePastedAmount('₱ (1,250)').error);
  assert.ok(parsePastedAmount('12 34').error);
  // Genuine space grouping still works.
  assert.deepEqual(parsePastedAmount('1 250 000'), { raw: '1250000', error: null });
  assert.deepEqual(parsePastedAmount('1 250,50'), { raw: '1250.50', error: null });
});

test('typing "." or "," over a selection starts a decimal', () => {
  assert.deepEqual(applyAmountEdit('1250', '.', { start: 0, end: 5 }), { raw: '0.', error: null });
  assert.deepEqual(applyAmountEdit('1250', ',', { start: 0, end: 5 }), { raw: '0.', error: null });
});
