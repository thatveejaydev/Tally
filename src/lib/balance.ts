import type { Account, Transaction } from '../types/models';

/**
 * Applies a single transaction's effect to a balance map (mutates `balances`).
 *
 * - expense:  source −(amount + fee)
 * - income:   source +amount
 * - transfer: source −(amount + fee), destination +amount
 */
function applyTransaction(balances: Record<string, number>, tx: Transaction): void {
  switch (tx.type) {
    case 'expense':
      if (tx.accountId in balances) balances[tx.accountId]! -= tx.amount + (tx.transferFee ?? 0);
      break;
    case 'income':
      if (tx.accountId in balances) balances[tx.accountId]! += tx.amount;
      break;
    case 'transfer': {
      const fee = tx.transferFee ?? 0;
      if (tx.accountId in balances) balances[tx.accountId]! -= tx.amount + fee;
      if (tx.toAccountId !== undefined && tx.toAccountId in balances) {
        balances[tx.toAccountId]! += tx.amount;
      }
      break;
    }
  }
}

/**
 * Derives the current balance of every account (centavos). Pure function.
 *
 * balance = starting + income − expenses − transfersOut − fees + transfersIn
 *
 * Archived accounts are included (their balance still exists); callers decide
 * whether to show them. Transactions referencing unknown accounts are ignored.
 */
export function computeBalances(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const a of accounts) balances[a.id] = a.startingBalance;
  for (const tx of transactions) applyTransaction(balances, tx);
  return balances;
}

/** Balance of a single account. */
export function computeAccountBalance(
  account: Account,
  transactions: readonly Transaction[],
): number {
  return computeBalances([account], transactions)[account.id] ?? account.startingBalance;
}

/** Sum of balances for non-archived accounts. */
export function computeTotalBalance(
  accounts: readonly Account[],
  balances: Readonly<Record<string, number>>,
): number {
  let total = 0;
  for (const a of accounts) if (!a.archived) total += balances[a.id] ?? 0;
  return total;
}

/**
 * Net effect (centavos) of one transaction on one account.
 * Useful for per-account history rows and "would go negative" warnings.
 */
export function transactionEffectOnAccount(tx: Transaction, accountId: string): number {
  let effect = 0;
  if (tx.type === 'expense' && tx.accountId === accountId) effect -= tx.amount + (tx.transferFee ?? 0);
  if (tx.type === 'income' && tx.accountId === accountId) effect += tx.amount;
  if (tx.type === 'transfer') {
    if (tx.accountId === accountId) effect -= tx.amount + (tx.transferFee ?? 0);
    if (tx.toAccountId === accountId) effect += tx.amount;
  }
  return effect;
}
