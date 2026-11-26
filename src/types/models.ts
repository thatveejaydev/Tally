/**
 * Core domain models. All money values are integers in centavos (minor units).
 */

export type AccountKind = 'bank' | 'ewallet' | 'cash' | 'credit' | 'savings';

export interface Account {
  id: string;
  /** Key into the provider registry, e.g. 'gcash', 'maya', 'cash', 'custom'. */
  providerId: string;
  /** User nickname, e.g. "GCash Main". */
  name: string;
  kind: AccountKind;
  /** Centavos. May be negative (e.g. a credit card that already has a balance owed). */
  startingBalance: number;
  /** Optional, display only. */
  last4?: string;
  currency: string;
  order: number;
  archived: boolean;
  createdAt: string;
  /** Only for providerId === 'custom': the bank/brand name shown as the wordmark. */
  customProviderName?: string;
  /** Only for providerId === 'custom': two gradient stops. */
  customGradient?: [string, string];
}

export type TransactionType = 'expense' | 'income' | 'transfer';

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Centavos, always positive. */
  amount: number;
  /** Source account (for transfers: "from"). */
  accountId: string;
  /** Transfer only. */
  toAccountId?: string;
  /** Transfer only, centavos, default 0. */
  transferFee?: number;
  /** Required for expense/income; optional for transfer. */
  categoryId?: string;
  /** ISO date-time. */
  date: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export type CategoryType = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  /** Ionicons glyph name. */
  icon: string;
  color: string;
  isDefault: boolean;
}

export type ThemeMode = 'light' | 'dark' | 'system';
export type WeekStart = 0 | 1; // 0 = Sunday, 1 = Monday

export interface Settings {
  themeMode: ThemeMode;
  accent: string;
  currency: string;
  defaultAccountId: string | null;
  lastUsedAccountId: string | null;
  weekStartsOn: WeekStart;
  hapticsEnabled: boolean;
  hideBalancesByDefault: boolean;
  appLockEnabled: boolean;
  lockOnBackground: boolean;
}

/** Shape of a JSON backup file. */
export interface BackupFile {
  app: 'peso-tracker';
  schemaVersion: 1;
  exportedAt: string;
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  settings: Settings;
}
