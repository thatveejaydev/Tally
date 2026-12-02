import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../../constants/settings.ts';
import { FEE_CATEGORY_ID } from '../../constants/categories.ts';
import type { BackupFile, Loan, Transaction } from '../../types/models.ts';
import { validateBackup } from '../backupSchema.ts';
import {
  groupLoans,
  LENT_CATEGORY_ID,
  LOAN_REPAID_CATEGORY_ID,
  loansAfterAccountDeletion,
  loansNeedingAttention,
  loanStatusText,
  owedTotals,
  pastPeople,
  planRepayment,
  plannedLoanReminders,
  renameInNote,
  summarizeLoans,
  topBorrowers,
} from '../loans.ts';
import { monthRange, summarize, totalsByCategory, totalsByMonth } from '../selectors.ts';

const today = new Date(2026, 11, 2, 10, 0); // Dec 2, 2026
const iso = (d: number, m = 11) => new Date(2026, m, d, 12).toISOString();

const loan = (id: string, extra: Partial<Loan> = {}): Loan => ({
  id,
  person: id === 'l1' ? 'Marco' : id === 'l2' ? 'Jules' : 'Kevin',
  createdAt: iso(1, 10),
  updatedAt: iso(1, 10),
  ...extra,
});

let n = 0;
const tx = (t: Partial<Transaction> & Pick<Transaction, 'type' | 'amount'>): Transaction => ({
  id: `t${++n}`,
  accountId: 'card',
  date: iso(1),
  createdAt: iso(1),
  updatedAt: iso(1),
  ...t,
});
const lend = (loanId: string, amount: number, extra: Partial<Transaction> = {}) =>
  tx({ type: 'expense', amount, categoryId: LENT_CATEGORY_ID, loanId, ...extra });
const repay = (loanId: string, amount: number, extra: Partial<Transaction> = {}) =>
  tx({ type: 'income', amount, categoryId: LOAN_REPAID_CATEGORY_ID, loanId, ...extra });

test('derives what is owed and the status from the ledger', () => {
  const loans = [
    loan('l1', { dueDate: '2026-11-29' }), // overdue
    loan('l2', { dueDate: '2026-12-02', openingAmount: 1000 }), // due today, before tracking
    loan('l3', { dueDate: '2027-01-15' }), // paid
    loan('l4', { writtenOffAt: iso(1) }),
  ];
  const ledger = [lend('l1', 3000_00), repay('l1', 1000_00), lend('l3', 500_00), repay('l3', 500_00), lend('l4', 950_00)];
  const [a, b, c, d] = summarizeLoans(loans, ledger, today);
  assert.deepEqual([a!.lent, a!.repaid, a!.remaining, a!.status], [3000_00, 1000_00, 2000_00, 'overdue']);
  assert.deepEqual([b!.remaining, b!.status], [1000, 'dueSoon']);
  assert.equal(c!.status, 'paid');
  assert.deepEqual([d!.remaining, d!.writtenOff, d!.status], [0, 950_00, 'writtenOff']);

  assert.equal(loanStatusText(a!), '3 days overdue');
  assert.equal(loanStatusText(b!), 'Due today');

  const totals = owedTotals([a!, b!, c!, d!]);
  assert.deepEqual(totals, { outstanding: 2000_00 + 1000, overdue: 2000_00, openCount: 2, overdueCount: 1, writtenOff: 950_00 });

  const groups = groupLoans([a!, b!, c!, d!]);
  assert.deepEqual([groups.overdue, groups.dueSoon, groups.open].map((g) => g.map((s) => s.loan.id)), [['l1'], ['l2'], []]);
  assert.equal(groups.closed.length, 2);
  // The bell counts overdue and due today.
  assert.deepEqual(loansNeedingAttention([a!, b!, c!, d!]).map((s) => s.loan.id), ['l1', 'l2']);
  assert.deepEqual(topBorrowers([a!, b!, c!, d!]).map((t) => t.person), ['Marco', 'Jules']);
});

test('loans are neither income nor spending, but a lending fee is', () => {
  const ledger = [
    lend('l1', 3000_00, { transferFee: 15_00 }),
    repay('l1', 1000_00),
    tx({ type: 'income', amount: 500_00, categoryId: 'inc-others', loanId: 'l1' }), // extra on top
    tx({ type: 'expense', amount: 200_00, categoryId: 'exp-food' }),
  ];
  const s = summarize(ledger, monthRange(today));
  assert.deepEqual(s, { income: 500_00, expenses: 200_00 + 15_00, net: 500_00 - 215_00 });
  const byCat = totalsByCategory(ledger, 'expense', monthRange(today));
  assert.deepEqual(byCat.map((c) => [c.categoryId, c.total]), [['exp-food', 200_00], [FEE_CATEGORY_ID, 15_00]]);
  assert.deepEqual(totalsByCategory(ledger, 'income', monthRange(today)).map((c) => c.categoryId), ['inc-others']);
  const month = totalsByMonth(ledger, 1, today)[0]!;
  assert.deepEqual([month.income, month.expenses], [500_00, 215_00]);
});

test('repayments above what is owed split into principal and extra', () => {
  assert.deepEqual(planRepayment(3000, 3500), { principal: 3000, extra: 500 });
  assert.deepEqual(planRepayment(3000, 1000), { principal: 1000, extra: 0 });
  assert.deepEqual(planRepayment(0, 200), { principal: 0, extra: 200 });
});

test('reminders fire on the due day and three days later, only while unpaid', () => {
  const loans = [loan('l1', { dueDate: '2026-12-05' }), loan('l2', { dueDate: '2026-11-30' }), loan('l3', { dueDate: '2026-12-10' })];
  const ledger = [lend('l1', 100), lend('l2', 100), lend('l3', 100), repay('l3', 100)];
  const planned = plannedLoanReminders(summarizeLoans(loans, ledger, today), today, 9);
  assert.deepEqual(
    planned.map((p) => [p.loanId, p.kind, p.fireAt.getDate(), p.fireAt.getHours()]),
    [['l2', 'overdue', 3, 9], ['l1', 'due', 5, 9], ['l1', 'overdue', 8, 9]],
  );
});

test('deleting a card keeps what its loans are owed', () => {
  const loans = [loan('l1'), loan('l2')];
  const ledger = [lend('l1', 3000, { accountId: 'gone' }), repay('l1', 1000, { accountId: 'gone' }), lend('l2', 500, { accountId: 'kept' })];
  const next = loansAfterAccountDeletion(loans, ledger, new Set(['gone']), iso(2));
  assert.deepEqual([next[0]!.openingAmount, next[0]!.openingRepaid], [3000, 1000]);
  assert.equal(next[1], loans[1]);
  const remainingLedger = ledger.filter((t) => t.accountId !== 'gone');
  assert.equal(summarizeLoans(next, remainingLedger, today)[0]!.remaining, 2000);
});

test('names: suggestions and renamed notes', () => {
  const older = { ...loan('l3'), person: ' marco ', createdAt: iso(1, 9) };
  assert.deepEqual(pastPeople([loan('l1'), { ...loan('l2'), createdAt: iso(2) }, older]), ['Jules', 'Marco']);
  assert.equal(renameInNote('Lent to Marco · for rent', 'Marco', 'Marco R.'), 'Lent to Marco R. · for rent');
  assert.equal(renameInNote('Repayment from Marco', 'Marco', 'Mark'), 'Repayment from Mark');
  assert.equal(renameInNote('Lunch with Marco', 'Marco', 'Mark'), 'Lunch with Marco');
});

test('backups carry loans from version 4 and keep loan entries consistent', () => {
  const account = { id: 'card', name: 'Cash', kind: 'cash', providerId: 'cash', currency: 'PHP', startingBalance: 0, order: 0, archived: false, createdAt: iso(1) };
  const base: BackupFile = {
    app: 'tally',
    schemaVersion: 4,
    exportedAt: iso(2),
    accounts: [account as BackupFile['accounts'][number]],
    transactions: [lend('l1', 100)],
    categories: [],
    subscriptions: [],
    loans: [loan('l1', { dueDate: '2026-12-20' })],
    settings: DEFAULT_SETTINGS,
  };
  const ok = validateBackup(base);
  assert.ok('backup' in ok);
  assert.equal(ok.backup.loans.length, 1);
  assert.equal(ok.backup.transactions[0]!.categoryId, LENT_CATEGORY_ID);
  assert.ok(ok.backup.categories.some((c) => c.id === LENT_CATEGORY_ID));

  const orphan = validateBackup({ ...base, loans: [] });
  assert.ok('error' in orphan && /missing loans/.test(orphan.error));
  const badLoan = validateBackup({ ...base, loans: [{ ...base.loans[0], openingAmount: -1 }] });
  assert.ok('error' in badLoan && /Loan #1/.test(badLoan.error));

  // Older versions have no loans; a stray loan category without a loan falls back to a normal one.
  const v3 = validateBackup({ ...base, schemaVersion: 3, loans: undefined, transactions: [{ ...lend('l1', 100), loanId: undefined }] });
  assert.ok('backup' in v3);
  assert.deepEqual(v3.backup.loans, []);
  assert.notEqual(v3.backup.transactions[0]!.categoryId, LENT_CATEGORY_ID);
});
