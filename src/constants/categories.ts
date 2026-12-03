import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID, isAdjustmentCategory } from '../lib/interest.ts';
import { isLoanCategory, LENT_CATEGORY_ID, LOAN_REPAID_CATEGORY_ID } from '../lib/loans.ts';
import type { Category } from '../types/models';

/** Fixed ID used for the implicit "Transfer" pseudo-category. Not stored. */
export const TRANSFER_CATEGORY_ID = 'transfer';

/**
 * Built-in "Fees" category. Expense and transfer fees are counted here in spending totals.
 * It can be renamed or restyled but not deleted, and is restored on load if missing.
 */
export const FEE_CATEGORY_ID = 'exp-fees';

/** Palette offered when creating/editing a category. */
export const CATEGORY_COLORS = [
  '#F97316', '#EF4444', '#EC4899', '#D946EF', '#8B5CF6', '#6366F1',
  '#3B82F6', '#0EA5E9', '#06B6D4', '#14B8A6', '#10B981', '#22C55E',
  '#84CC16', '#EAB308', '#F59E0B', '#A16207', '#78716C', '#64748B',
] as const;

/** Ionicons glyphs offered when creating/editing a category. */
export const CATEGORY_ICONS = [
  'fast-food', 'restaurant', 'cafe', 'pizza', 'beer', 'cart', 'basket', 'bag-handle',
  'car', 'bus', 'train', 'airplane', 'bicycle', 'boat', 'flash', 'water', 'wifi',
  'phone-portrait', 'home', 'bed', 'shirt', 'diamond', 'game-controller', 'film',
  'musical-notes', 'tv', 'medkit', 'fitness', 'heart', 'school', 'book', 'cut',
  'sparkles', 'repeat', 'globe', 'gift', 'paw', 'receipt', 'card', 'cash', 'wallet',
  'briefcase', 'laptop', 'storefront', 'trending-up', 'pricetag', 'build', 'construct',
  'people', 'happy', 'umbrella', 'leaf', 'ellipsis-horizontal',
] as const;

const expense = (id: string, name: string, icon: string, color: string): Category => ({
  id: `exp-${id}`,
  name,
  type: 'expense',
  icon,
  color,
});

const income = (id: string, name: string, icon: string, color: string): Category => ({
  id: `inc-${id}`,
  name,
  type: 'income',
  icon,
  color,
});

/**
 * Created only by Tally itself ("Match bank balance", loans). Hidden from pickers and the
 * category manager, and left out of income and spending totals.
 */
export const SYSTEM_CATEGORIES: Category[] = [
  { id: ADJUST_IN_CATEGORY_ID, name: 'Balance adjustment', type: 'income', icon: 'sync', color: '#94A3B8' },
  { id: ADJUST_OUT_CATEGORY_ID, name: 'Balance adjustment', type: 'expense', icon: 'sync', color: '#94A3B8' },
  { id: LENT_CATEGORY_ID, name: 'Lent out', type: 'expense', icon: 'people', color: '#0EA5E9' },
  { id: LOAN_REPAID_CATEGORY_ID, name: 'Loan repayment', type: 'income', icon: 'people', color: '#0EA5E9' },
];

/** Balance adjustments and loan categories: never offered in pickers or the category manager. */
export function isSystemCategory(id: string | undefined): boolean {
  return isAdjustmentCategory(id) || isLoanCategory(id);
}

/** Seeded on first launch and after a reset. All can be edited; all but Fees can be deleted. */
export const DEFAULT_CATEGORIES: Category[] = [
  expense('food', 'Food & Dining', 'fast-food', '#F97316'),
  expense('groceries', 'Groceries', 'cart', '#22C55E'),
  expense('transport', 'Transportation', 'car', '#3B82F6'),
  expense('bills', 'Bills & Utilities', 'flash', '#EAB308'),
  expense('rent', 'Rent', 'home', '#8B5CF6'),
  expense('shopping', 'Shopping', 'bag-handle', '#EC4899'),
  expense('entertainment', 'Entertainment', 'film', '#D946EF'),
  expense('health', 'Health', 'medkit', '#EF4444'),
  expense('education', 'Education', 'school', '#0EA5E9'),
  expense('personal', 'Personal Care', 'cut', '#14B8A6'),
  expense('subscriptions', 'Subscriptions', 'repeat', '#6366F1'),
  expense('travel', 'Travel', 'airplane', '#06B6D4'),
  expense('gifts', 'Gifts & Donations', 'gift', '#F59E0B'),
  expense('fees', 'Fees & Charges', 'receipt', '#78716C'),
  expense('others', 'Others', 'ellipsis-horizontal', '#64748B'),
  income('salary', 'Salary', 'briefcase', '#10B981'),
  income('freelance', 'Freelance', 'laptop', '#0EA5E9'),
  income('business', 'Business', 'storefront', '#F97316'),
  income('allowance', 'Allowance', 'wallet', '#8B5CF6'),
  income('gifts', 'Gifts', 'gift', '#EC4899'),
  income('interest', 'Interest', 'trending-up', '#22C55E'),
  income('refund', 'Refund', 'return-down-back', '#3B82F6'),
  income('others', 'Others', 'ellipsis-horizontal', '#64748B'),
  ...SYSTEM_CATEGORIES,
];

/** Category fields only (drops legacy keys such as the old `isDefault` flag). */
export function cleanCategory(c: Category): Category {
  return { id: c.id, name: c.name, type: c.type, icon: c.icon, color: c.color, ...(c.parentId ? { parentId: c.parentId } : null) };
}

/** Names treated as the user's own fees category when the built-in one is missing. */
const FEE_NAME = /^(bank |transfer |service )?(fees?|charges)( (&|and) charges)?$/i;

export interface FeeCategoryLedger<C extends { categoryId?: string }, S extends { categoryId: string }> {
  categories: Category[];
  transactions: C[];
  subscriptions: S[];
}

/**
 * Makes sure the built-in Fees category exists. If it was deleted (older versions allowed that)
 * and the user has an expense category with a fees-like name, that one is adopted: it takes the
 * built-in ID and everything using it follows. Otherwise the default Fees category is added.
 * Returns the input unchanged (same object) when nothing needs to change.
 */
export function ensureFeeCategory<C extends { categoryId?: string }, S extends { categoryId: string }>(
  ledger: FeeCategoryLedger<C, S>,
): FeeCategoryLedger<C, S> {
  const { categories, transactions, subscriptions } = ledger;
  if (categories.some((c) => c.id === FEE_CATEGORY_ID)) return ledger;
  const adopt = categories.find((c) => c.type === 'expense' && !SYSTEM_CATEGORIES.some((s) => s.id === c.id) && FEE_NAME.test(c.name.trim()));
  if (!adopt) {
    const fees = DEFAULT_CATEGORIES.find((c) => c.id === FEE_CATEGORY_ID)!;
    const firstSystem = categories.findIndex((c) => SYSTEM_CATEGORIES.some((s) => s.id === c.id));
    const at = firstSystem === -1 ? categories.length : firstSystem;
    return { ...ledger, categories: [...categories.slice(0, at), fees, ...categories.slice(at)] };
  }
  const from = adopt.id;
  return {
    categories: categories.map((c) => (c.id === from ? { ...c, id: FEE_CATEGORY_ID } : c)),
    transactions: transactions.map((t) => (t.categoryId === from ? { ...t, categoryId: FEE_CATEGORY_ID } : t)),
    subscriptions: subscriptions.map((s) => (s.categoryId === from ? { ...s, categoryId: FEE_CATEGORY_ID } : s)),
  };
}

/** Ensures the system categories exist (older installs and backups predate them). */
export function withSystemCategories(categories: readonly Category[]): Category[] {
  const have = new Set(categories.map((c) => c.id));
  return [...categories.map(cleanCategory), ...SYSTEM_CATEGORIES.filter((c) => !have.has(c.id))];
}
