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
  /** Yearly rate in percent, e.g. 3.5. Only used for the expected-interest figures. */
  rate: number;
  /** When tracking started (ISO). Expected interest counts from this day. */
  since: string;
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
  /**
   * Fee on a transfer or expense, centavos, default 0. Deducted from the source account on top of
   * `amount` and counted under the built-in Fees category. (Named before expenses had fees; kept
   * for backup compatibility.)
   */
  transferFee?: number;
  /** Required for expense/income; optional for transfer. */
  categoryId?: string;
  /** ISO date-time. */
  date: string;
  note?: string;
  /** Set when this expense was recorded as a payment of a subscription. */
  subscriptionId?: string;
  /** Original local billing day (yyyy-MM-dd), independent of when it was paid. */
  subscriptionChargeDate?: string;
  /**
   * Subscription payments: the provider's price for this charge, in the subscription's
   * currency (e.g. 2000 = $20.00). `amount` is what the card was charged in the app currency.
   */
  subscriptionPrice?: number;
  /** Income only: the month ('yyyy-MM') this interest entry covers. */
  interestMonth?: string;
  /**
   * Expense/income only: the loan this belongs to. Lending ("Lent out") and repayments
   * ("Loan repayment") are the loan's principal; extra paid on top is ordinary income that
   * keeps the link so it shows in the loan's history.
   */
  loanId?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Money lent to someone. What's still owed and the status are derived from the linked
 * transactions (see lib/loans.ts), never stored.
 */
export interface Loan {
  id: string;
  /** Who owes the money. */
  person: string;
  /** Local day it should be paid back by (yyyy-MM-dd). One per loan; optional. */
  dueDate?: string;
  note?: string;
  /**
   * Centavos owed without a lending transaction: lent before tracking in Tally, or lent from a
   * card that was deleted since.
   */
  openingAmount?: number;
  /** Centavos repaid without a repayment transaction (received into a card deleted since). */
  openingRepaid?: number;
  /** ISO time it was written off (forgiven). What was still owed then counts as written off. */
  writtenOffAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type BillingCycle = 'weekly' | 'monthly' | 'quarterly' | 'yearly';
/** 'stopped' = no charges or reminders, history kept. (Older data used 'paused' / 'cancelled'.) */
export type SubscriptionStatus = 'active' | 'stopped';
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
  /** App currency `homeRate` is in (older data: missing until tagged with the app currency on load). */
  homeRateCurrency?: string;
  /** Card it's charged to. May point at a deleted card (the subscription is then stopped). */
  accountId: string;
  /** Expense category used for its payments. */
  categoryId: string;
  cycle: BillingCycle;
  /** Every `interval` cycles (1 = every month, 2 = every other month…). */
  interval: number;
  /**
   * Local billing day that charge #0 falls on (yyyy-MM-dd). Charge #n is computed from this, never from the
   * previous charge, so a subscription billed on the 31st returns to the 31st after short months.
   */
  anchorDate: string;
  /** Index of the next unresolved charge on the regular schedule. */
  nextIndex: number;
  /** Local billing days (yyyy-MM-dd) reopened from payment history, in chronological order. */
  reopenedChargeDates?: string[];
  status: SubscriptionStatus;
  remindersEnabled: boolean;
  remindDaysBefore: ReminderLead;
  /** Local day the free trial ends (yyyy-MM-dd), if this started as a trial. */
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
  /** Parent category (one level of nesting). Same type; never a built-in category. */
  parentId?: string;
}

export type ThemeMode = 'light' | 'dark' | 'system';
/** How often to remind the user to check interest-earning accounts against the bank. */
/** 'weekly' is from older versions and counts as 'monthly'. */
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
  /** Monthly "match your balance" reminder for cards that earn interest. */
  interestReminder: InterestReminder;
  /** Which day of the month the interest reminder goes off. */
  interestReminderMonthDay: InterestReminderMonthDay;
  /** Hour of day (0-23) all reminders go off. Default 9 (9:00 AM). */
  reminderHour: number;
}

/** Shape of a JSON backup file. */
export interface BackupFx {
  manual: Record<string, number>;
  markups: Record<string, number>;
}

export interface BackupFile {
  app: 'tally';
  /** Older versions remain importable. Version 3 adds portable FX preferences, version 4 loans. */
  schemaVersion: 4;
  exportedAt: string;
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  subscriptions: Subscription[];
  loans: Loan[];
  settings: Settings;
  fx?: BackupFx;
}
