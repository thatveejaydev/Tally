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
  /** Only for providerId === 'custom': card art pattern (a CardPattern id; unknown values fall back to the default). */
  customPattern?: string;
  /** Set when the account earns interest (savings, digital banks, e-wallet savings). */
  interest?: AccountInterest;
  /**
   * Pocket of another account (e.g. Maya Savings inside Maya). Pockets are drawn inside the
   * parent's card and use its look; one level deep only.
   */
  parentId?: string;
  /** The card holds pockets ("Has pockets" toggle). A card that already has pockets counts as on. */
  pocketsEnabled?: boolean;
  /** Parent accounts only: name of its own balance once it has pockets, e.g. "Wallet". */
  mainPocketName?: string;
  /** false = set aside (not counted as spendable money). Missing = spendable. */
  spendable?: boolean;
}

export interface AccountInterest {
  /** Yearly rate in percent, e.g. 3.5. Only used for estimates. */
  rate: number;
  /** When tracking started (ISO). The first month's estimate counts from this day. */
  since: string;
  /** Last month ('yyyy-MM') that already has an interest entry, estimated or actual. */
  postedThrough?: string;
  /** Last time the balance was matched against the bank app (ISO). Clears the interest reminder. */
  checkedAt?: string;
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
  /** Set when this expense was recorded as a payment of a subscription. */
  subscriptionId?: string;
  /** Original billing day for this payment, independent of when it was paid. */
  subscriptionChargeDate?: string;
  /**
   * Subscription payments: the provider's price for this charge, in the subscription's
   * currency (e.g. 2000 = $20.00). `amount` is what the card was charged in the app currency.
   */
  subscriptionPrice?: number;
  /** Income only: the month ('yyyy-MM') this interest entry covers. */
  interestMonth?: string;
  /** With interestMonth: an automatic estimate that hasn't been checked against the bank yet. */
  estimated?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type BillingCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
export type SubscriptionStatus = 'active' | 'paused' | 'cancelled';
/** Extra reminder this many days before a charge (0 = only on the day). */
export type ReminderLead = 0 | 1 | 3 | 7;

export interface Subscription {
  id: string;
  name: string;
  /** Tier or plan name, e.g. "Plus" (optional). */
  plan?: string;
  /** Current price, in minor units of `currency`. */
  amount: number;
  /**
   * Currency the price is quoted in (e.g. 'USD' for Netflix billed in dollars).
   * Missing = the app's currency. Payments are always recorded in the app's currency.
   */
  currency?: string;
  /**
   * For foreign-currency subscriptions: app-currency minor units per 1 minor unit of `currency`,
   * learned from the last payment (what the card was actually charged ÷ the price).
   */
  homeRate?: number;
  /** Card it's charged to. May point at a deleted card (the subscription is then paused). */
  accountId: string;
  /** Expense category used for its payments. */
  categoryId: string;
  cycle: BillingCycle;
  /** Every `interval` cycles (1 = every month, 2 = every other month…). */
  interval: number;
  /**
   * Billing date that charge #0 falls on (ISO). Charge #n is computed from this, never from the
   * previous charge, so a subscription billed on the 31st returns to the 31st after short months.
   */
  anchorDate: string;
  /** Index of the next unresolved charge on the regular schedule. */
  nextIndex: number;
  /** Billing days reopened from payment history, in chronological order. */
  reopenedChargeDates?: string[];
  status: SubscriptionStatus;
  remindersEnabled: boolean;
  remindDaysBefore: ReminderLead;
  /** When the free trial ends (ISO), if this started as a trial. */
  trialEndsAt?: string;
  /** Account the subscription is registered to, for reference (optional). */
  email?: string;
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
}

export type ThemeMode = 'light' | 'dark' | 'system';
/** How often to remind the user to check interest-earning accounts against the bank. */
export type InterestReminder = 'off' | 'weekly' | 'monthly';
/** Monthly interest reminder: on the last day of the month, or the 1st of the next. */
export type InterestReminderMonthDay = 'last' | 'first';
export type WeekStart = 0 | 1; // 0 = Sunday, 1 = Monday

export interface Settings {
  themeMode: ThemeMode;
  currency: string;
  defaultAccountId: string | null;
  lastUsedAccountId: string | null;
  weekStartsOn: WeekStart;
  hapticsEnabled: boolean;
  hideBalancesByDefault: boolean;
  appLockEnabled: boolean;
  lockOnBackground: boolean;
  /** Subscriptions tab: the summary card shows "All time" instead of "Month". */
  showSubscriptionTotalPaid: boolean;
  /** "Update your interest" reminder frequency. */
  interestReminder: InterestReminder;
  /** Weekly reminder day, 0 = Sunday … 6 = Saturday. */
  interestReminderWeekday: number;
  /** Monthly reminder day. */
  interestReminderMonthDay: InterestReminderMonthDay;
  /** Reminder time, minutes after midnight (540 = 9:00 AM). */
  interestReminderMinutes: number;
}

/** Shape of a JSON backup file. */
export interface BackupFile {
  app: 'tally';
  /** 1 = before subscriptions (still importable), 2 = adds `subscriptions`. */
  schemaVersion: 2;
  exportedAt: string;
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  subscriptions: Subscription[];
  settings: Settings;
}
