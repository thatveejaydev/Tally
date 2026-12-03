import { parseISO } from 'date-fns';
import { DEFAULT_CATEGORIES, ensureFeeCategory, isSystemCategory, TRANSFER_CATEGORY_ID, withSystemCategories } from '../constants/categories.ts';
import { DEFAULT_SETTINGS } from '../constants/settings.ts';
import type { Account, AccountKind, BackupFile, BackupFx, BillingCycle, Category, CategoryType, Loan, Settings, Subscription, Transaction } from '../types/models.ts';
import { confirmEstimate, migrateLegacyAdjustment, INTEREST_CATEGORY_ID } from './interest.ts';
import { sanitizeTree } from './categoryTree.ts';
import { isLoanCategory } from './loans.ts';
import { CURRENCIES } from './money.ts';
import { sanitizePocketLinks } from './pockets.ts';
import { chargeDate, migrateBillingDates, migrateSubscription } from './subscriptions.ts';
import { billingDayKey } from './dates.ts';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const optStr = (v: unknown) => v === undefined || isStr(v);
const isDateString = (v: unknown): v is string =>
  isStr(v) && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(v) && Number.isFinite(parseISO(v).getTime()) && Number.isFinite(Date.parse(v));
const optDate = (v: unknown) => v === undefined || isDateString(v);
const isCurrency = (v: unknown): v is string => CURRENCIES.some((currency) => currency.code === v);
const isId = (v: unknown): v is string => isStr(v) && v.length > 0 && !Object.hasOwn(Object.prototype, v) && v !== 'prototype';
const KINDS: AccountKind[] = ['bank', 'ewallet', 'cash', 'credit', 'savings'];

function validAccount(v: unknown): v is Account {
  return (
    isObj(v) &&
    isId(v.id) &&
    isStr(v.providerId) &&
    isStr(v.name) &&
    isStr(v.kind) &&
    KINDS.includes(v.kind as AccountKind) &&
    isInt(v.startingBalance) &&
    optStr(v.last4) &&
    isCurrency(v.currency) &&
    isInt(v.order) &&
    v.order >= 0 &&
    typeof v.archived === 'boolean' &&
    isDateString(v.createdAt) &&
    optStr(v.customProviderName) &&
    (v.customGradient === undefined ||
      (Array.isArray(v.customGradient) && v.customGradient.length === 2 && v.customGradient.every(isStr))) &&
    optStr(v.customPattern) &&
    optStr(v.parentId) &&
    optStr(v.mainPocketName) &&
    (v.pocketsEnabled === undefined || typeof v.pocketsEnabled === 'boolean') &&
    (v.spendable === undefined || typeof v.spendable === 'boolean') &&
    (v.interest === undefined ||
      (isObj(v.interest) &&
        typeof v.interest.rate === 'number' &&
        v.interest.rate >= 0 &&
        v.interest.rate <= 100 &&
        isDateString(v.interest.since) &&
        optDate(v.interest.checkedAt)))
  );
}

function validTransaction(v: unknown): v is Transaction {
  if (!isObj(v)) return false;
  const typeOk = v.type === 'expense' || v.type === 'income' || v.type === 'transfer';
  return (
    typeOk &&
    isId(v.id) &&
    isInt(v.amount) &&
    (v.amount > 0 || (v.amount === 0 && v.type === 'expense' && isId(v.subscriptionId))) &&
    isStr(v.accountId) &&
    optStr(v.toAccountId) &&
    (v.transferFee === undefined || (isInt(v.transferFee) && v.transferFee >= 0)) &&
    optStr(v.categoryId) &&
    isDateString(v.date) &&
    optStr(v.note) &&
    optStr(v.subscriptionId) &&
    (v.subscriptionChargeDate === undefined ||
      (v.type === 'expense' && isStr(v.subscriptionId) && isDateString(v.subscriptionChargeDate))) &&
    (v.subscriptionPrice === undefined || (isInt(v.subscriptionPrice) && v.subscriptionPrice >= 0)) &&
    optStr(v.interestMonth) &&
    (v.loanId === undefined || (isId(v.loanId) && v.type !== 'transfer')) &&
    (v.estimated === undefined || typeof v.estimated === 'boolean') && // older versions; cleared on import
    isDateString(v.createdAt) &&
    isDateString(v.updatedAt) &&
    (v.type !== 'transfer' || (isStr(v.toAccountId) && v.toAccountId !== v.accountId))
  );
}

const optAmount = (v: unknown) => v === undefined || (isInt(v) && v >= 0);

function validLoan(v: unknown): v is Loan {
  return (
    isObj(v) &&
    isId(v.id) &&
    isStr(v.person) &&
    optDate(v.dueDate) &&
    optStr(v.note) &&
    optAmount(v.openingAmount) &&
    optAmount(v.openingRepaid) &&
    optDate(v.writtenOffAt) &&
    isDateString(v.createdAt) &&
    isDateString(v.updatedAt)
  );
}

function validCategory(v: unknown): v is Category {
  return (
    isObj(v) &&
    isId(v.id) &&
    v.id !== TRANSFER_CATEGORY_ID &&
    isStr(v.name) &&
    (v.type === 'expense' || v.type === 'income') &&
    isStr(v.icon) &&
    isStr(v.color) &&
    optStr(v.parentId)
  );
}

const CYCLES: BillingCycle[] = ['weekly', 'monthly', 'quarterly', 'yearly'];
const LEADS = [0, 1, 3, 7];

function validSubscription(v: unknown): v is Subscription {
  return (
    isObj(v) &&
    isId(v.id) &&
    isStr(v.name) &&
    isInt(v.amount) &&
    v.amount >= 0 &&
    (v.currency === undefined || isCurrency(v.currency)) &&
    (v.homeRate === undefined || (typeof v.homeRate === 'number' && Number.isFinite(v.homeRate) && v.homeRate > 0)) &&
    (v.homeRateCurrency === undefined || isCurrency(v.homeRateCurrency)) &&
    isStr(v.accountId) &&
    isStr(v.categoryId) &&
    CYCLES.includes(v.cycle as BillingCycle) &&
    isInt(v.interval) &&
    v.interval >= 1 &&
    v.interval <= 12 &&
    isDateString(v.anchorDate) &&
    isInt(v.nextIndex) &&
    v.nextIndex >= 0 &&
    (v.reopenedChargeDates === undefined ||
      (Array.isArray(v.reopenedChargeDates) &&
        v.reopenedChargeDates.every((date, i, dates) => isDateString(date) && (i === 0 || Date.parse(dates[i - 1]) < Date.parse(date))))) &&
    // 'paused' / 'cancelled' come from older backups; migrateSubscription maps them to 'stopped'.
    (v.status === 'active' || v.status === 'stopped' || v.status === 'paused' || v.status === 'cancelled') &&
    typeof v.remindersEnabled === 'boolean' &&
    LEADS.includes(v.remindDaysBefore as number) &&
    optDate(v.trialEndsAt) &&
    optStr(v.email) &&
    optStr(v.plan) &&
    optStr(v.note) &&
    isDateString(v.createdAt) &&
    isDateString(v.updatedAt) &&
    validNextCharge(v as unknown as Subscription)
  );
}

function validNextCharge(sub: Subscription): boolean {
  // The next charge and the following two must fit within calendar arithmetic used by reminders.
  const year = chargeDate(sub, sub.nextIndex + 2).getFullYear();
  return Number.isFinite(year) && year <= 9999;
}

function readSettings(value: unknown, accounts: readonly Account[]): Settings | null {
  if (value === undefined) return { ...DEFAULT_SETTINGS };
  if (!isObj(value)) return null;
  const s = { ...DEFAULT_SETTINGS, ...value };
  if (
    !['light', 'dark', 'system'].includes(s.themeMode) ||
    !isCurrency(s.currency) ||
    !(s.defaultAccountId === null || isId(s.defaultAccountId)) ||
    !(s.lastUsedAccountId === null || isId(s.lastUsedAccountId)) ||
    (s.weekStartsOn !== 0 && s.weekStartsOn !== 1) ||
    typeof s.hapticsEnabled !== 'boolean' ||
    typeof s.hideBalancesByDefault !== 'boolean' ||
    typeof s.appLockEnabled !== 'boolean' ||
    typeof s.lockOnBackground !== 'boolean' ||
    typeof s.showSubscriptionTotalPaid !== 'boolean' ||
    !['off', 'weekly', 'monthly'].includes(s.interestReminder) ||
    !['last', 'first'].includes(s.interestReminderMonthDay) ||
    !isInt(s.reminderHour) || s.reminderHour < 0 || s.reminderHour > 23
  ) return null;
  const activeIds = new Set(accounts.filter((a) => !a.archived).map((a) => a.id));
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(settings) as (keyof Settings)[]) Object.assign(settings, { [key]: s[key] });
  if (settings.defaultAccountId && !activeIds.has(settings.defaultAccountId)) settings.defaultAccountId = null;
  if (settings.lastUsedAccountId && !activeIds.has(settings.lastUsedAccountId)) settings.lastUsedAccountId = null;
  if (settings.interestReminder === 'weekly') settings.interestReminder = 'monthly';
  return settings;
}

function fallbackCategory(categories: Category[], type: CategoryType): Category {
  const template = DEFAULT_CATEGORIES.find((category) => category.id === (type === 'income' ? 'inc-others' : 'exp-others'))!;
  const available = categories.filter((category) => category.type === type && !isSystemCategory(category.id));
  const existing = available.find((category) => category.id === template.id) ?? available[0];
  if (existing) return existing;
  const usedIds = new Set(categories.map((category) => category.id));
  let id = template.id;
  for (let suffix = 1; usedIds.has(id); suffix++) id = `${template.id}-${suffix}`;
  const category = { ...template, id };
  categories.push(category);
  return category;
}

export interface BackupSummary {
  backup: BackupFile;
  counts: { accounts: number; transactions: number; categories: number; subscriptions: number; loans: number };
}

function validFx(value: unknown): value is BackupFx {
  if (!isObj(value) || !isObj(value.manual) || !isObj(value.markups)) return false;
  const validPair = (from: unknown, to: unknown) => isCurrency(from) && isCurrency(to) && from !== to;
  for (const [key, rate] of Object.entries(value.manual)) {
    const [from, to, ...rest] = key.split(':');
    if (rest.length || !(from === 'legacy' ? isCurrency(to) : validPair(from, to)) ||
      typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return false;
  }
  for (const [key, markup] of Object.entries(value.markups)) {
    const parts = key.split(':');
    const to = parts.pop();
    const from = parts.pop();
    if (!isId(parts.join(':')) || !validPair(from, to) ||
      typeof markup !== 'number' || !Number.isFinite(markup) || markup < -0.05 || markup > 0.2) return false;
  }
  return true;
}

/** Validates parsed JSON. Returns the backup or a human-readable error. */
export function validateBackup(data: unknown): BackupSummary | { error: string } {
  if (!isObj(data)) return { error: 'This file is not a Tally backup.' };
  if (data.app !== 'tally') return { error: 'This file is not a Tally backup.' };
  if (data.schemaVersion !== 1 && data.schemaVersion !== 2 && data.schemaVersion !== 3 && data.schemaVersion !== 4) {
    return { error: `Unsupported backup version (${String(data.schemaVersion)}). Update Tally and try again.` };
  }
  const { accounts, transactions, categories, settings } = data;
  const fx = data.schemaVersion === 3 || data.schemaVersion === 4 ? data.fx : undefined;
  // Loans arrived in version 4.
  const loans = data.schemaVersion === 4 ? data.loans : [];
  if (fx !== undefined && !validFx(fx)) return { error: 'The backup has invalid exchange rates.' };
  // Version 1 backups predate subscriptions.
  const subscriptions = data.schemaVersion === 1 ? [] : data.subscriptions;
  if (!Array.isArray(accounts) || !Array.isArray(transactions) || !Array.isArray(categories) || !Array.isArray(subscriptions) || !Array.isArray(loans)) {
    return { error: 'The backup is missing data.' };
  }
  const badAccount = accounts.findIndex((a) => !validAccount(a));
  if (badAccount !== -1) return { error: `Card #${badAccount + 1} in the backup is invalid.` };
  const badTx = transactions.findIndex((t) => !validTransaction(t));
  if (badTx !== -1) return { error: `Transaction #${badTx + 1} in the backup is invalid.` };
  const badCat = categories.findIndex((c) => !validCategory(c));
  if (badCat !== -1) return { error: `Category #${badCat + 1} in the backup is invalid.` };
  const badSub = subscriptions.findIndex((s) => !validSubscription(s));
  if (badSub !== -1) return { error: `Subscription #${badSub + 1} in the backup is invalid.` };
  const badLoan = loans.findIndex((l) => !validLoan(l));
  if (badLoan !== -1) return { error: `Loan #${badLoan + 1} in the backup is invalid.` };

  for (const [label, items] of Object.entries({ card: accounts, transaction: transactions, category: categories, subscription: subscriptions, loan: loans })) {
    if (new Set(items.map((item) => item.id)).size !== items.length) return { error: `The backup has duplicate ${label} IDs.` };
  }

  const accountList = sanitizePocketLinks(accounts as Account[]);
  const accountIds = new Set(accountList.map((a) => a.id));
  const orphan = (transactions as Transaction[]).find(
    (t) => !accountIds.has(t.accountId) || (t.toAccountId !== undefined && !accountIds.has(t.toAccountId)),
  );
  if (orphan) return { error: 'The backup has transactions that point to missing cards.' };
  const loanIds = new Set((loans as Loan[]).map((l) => l.id));
  if ((transactions as Transaction[]).some((t) => t.loanId !== undefined && !loanIds.has(t.loanId))) {
    return { error: 'The backup has transactions that point to missing loans.' };
  }

  const mergedSettings = readSettings(settings, accountList);
  if (!mergedSettings) return { error: 'The backup has invalid settings.' };
  const cats = sanitizeTree(withSystemCategories(categories as Category[]));
  const fallback = { expense: fallbackCategory(cats, 'expense'), income: fallbackCategory(cats, 'income') };
  const categoryById = new Map(cats.map((category) => [category.id, category]));
  const ledger = (transactions as Transaction[]).map((raw) => {
    const migrated = confirmEstimate(migrateLegacyAdjustment(raw));
    const tx = migrated.subscriptionChargeDate
      ? { ...migrated, subscriptionChargeDate: billingDayKey(migrated.subscriptionChargeDate) }
      : migrated;
    if (tx.type === 'transfer') return tx;
    // Interest entries keep their ledger meaning even if the user deleted the visible category.
    if (tx.type === 'income' && tx.categoryId === INTEREST_CATEGORY_ID && tx.interestMonth) return tx;
    // A loan category only means something on an entry linked to a loan.
    if (isLoanCategory(tx.categoryId) && !tx.loanId) return { ...tx, categoryId: fallback[tx.type].id };
    const category = tx.categoryId ? categoryById.get(tx.categoryId) : undefined;
    return category?.type === tx.type ? tx : { ...tx, categoryId: fallback[tx.type].id };
  });
  const subscriptionList = (subscriptions as Subscription[]).map((raw) => {
    const sub = migrateBillingDates(migrateSubscription(raw));
    const category = categoryById.get(sub.categoryId);
    const categoryId = category?.type === 'expense' && !isSystemCategory(category.id) ? category.id : fallback.expense.id;
    return {
      ...sub,
      categoryId,
      status: accountIds.has(sub.accountId) ? sub.status : ('stopped' as const),
    };
  });

  const withFees = ensureFeeCategory({ categories: cats, transactions: ledger, subscriptions: subscriptionList });

  return {
    backup: {
      app: 'tally',
      schemaVersion: 4,
      exportedAt: isDateString(data.exportedAt) ? data.exportedAt : new Date().toISOString(),
      accounts: accountList,
      transactions: withFees.transactions,
      categories: withFees.categories,
      subscriptions: withFees.subscriptions,
      loans: loans as Loan[],
      settings: mergedSettings,
      ...(fx === undefined ? null : { fx: { manual: fx.manual, markups: fx.markups } }),
    },
    counts: {
      accounts: accounts.length,
      transactions: transactions.length,
      categories: categories.length,
      subscriptions: subscriptions.length,
      loans: loans.length,
    },
  };
}

