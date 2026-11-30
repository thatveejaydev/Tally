import { ADJUST_IN_CATEGORY_ID, ADJUST_OUT_CATEGORY_ID } from '../lib/interest.ts';
import type { Category } from '../types/models';

/** Fixed ID used for the implicit "Transfer" pseudo-category. Not stored. */
export const TRANSFER_CATEGORY_ID = 'transfer';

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
 * Created only by "Match bank balance". Hidden from pickers and the category manager,
 * and left out of analytics totals.
 */
export const SYSTEM_CATEGORIES: Category[] = [
  { id: ADJUST_IN_CATEGORY_ID, name: 'Balance adjustment', type: 'income', icon: 'sync', color: '#94A3B8' },
  { id: ADJUST_OUT_CATEGORY_ID, name: 'Balance adjustment', type: 'expense', icon: 'sync', color: '#94A3B8' },
];

/** Seeded on first launch and after a reset. All of them can be edited or deleted. */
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
  return { id: c.id, name: c.name, type: c.type, icon: c.icon, color: c.color };
}

/** Ensures the system categories exist (older installs and backups predate them). */
export function withSystemCategories(categories: readonly Category[]): Category[] {
  const have = new Set(categories.map((c) => c.id));
  return [...categories.map(cleanCategory), ...SYSTEM_CATEGORIES.filter((c) => !have.has(c.id))];
}
