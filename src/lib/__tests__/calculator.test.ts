import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateExpression, formatExpression, hasPendingOperation, pressKey, type CalcKey } from '../calculator.ts';

const type = (keys: string, start = ''): string =>
  [...keys].reduce((expr, k) => pressKey(expr, (k === '<' ? 'back' : k) as CalcKey), start);

test('calculator: typing numbers', () => {
  assert.equal(type('0005'), '5');
  assert.equal(type('.5'), '0.5');
  assert.equal(type('12.345'), '12.34');
  assert.equal(type('1..2'), '1.2');
  assert.equal(type('1234567890'), '123456789');
  assert.equal(type('12<'), '1');
});

test('calculator: operators', () => {
  assert.equal(type('+'), '');
  assert.equal(type('5+×'), '5×');
  assert.equal(type('5.+3'), '5+3');
  assert.equal(type('5+.5'), '5+0.5');
  assert.equal(type('5+0.123'), '5+0.12');
});

test('calculator: evaluation and precedence', () => {
  assert.equal(evaluateExpression(''), null);
  assert.equal(evaluateExpression('1250.5'), 125050);
  assert.equal(evaluateExpression('100+20×3'), 16000);
  assert.equal(evaluateExpression('100-20÷4'), 9500);
  assert.equal(evaluateExpression('10÷3'), 333);
  assert.equal(evaluateExpression('10÷3×3'), 1000);
  assert.equal(evaluateExpression('0.1+0.2'), 30);
  assert.equal(evaluateExpression('5-10'), -500);
  assert.equal(evaluateExpression('5÷0'), null);
  assert.equal(evaluateExpression('12+'), 1200);
  assert.equal(evaluateExpression('999999999×999'), null);
});

test('calculator: equals replaces the expression with its result', () => {
  assert.equal(type('100+20×3='), '160');
  assert.equal(type('10÷4='), '2.50');
  assert.equal(type('5-10='), '5-10'); // negative: left as-is
  assert.equal(type('5÷0='), '5÷0');
  assert.equal(type('5-5='), '');
});

test('calculator: display and pending state', () => {
  assert.equal(formatExpression('1250.5+35-2'), '1,250.5 + 35 − 2');
  assert.equal(hasPendingOperation('12+'), false);
  assert.equal(hasPendingOperation('12+3'), true);
  assert.equal(hasPendingOperation('12'), false);
});
