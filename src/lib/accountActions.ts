import { FEE_CATEGORY_ID, isSystemCategory } from '../constants/categories';
import { useAccountsStore } from '../store/accountsStore';
import { useUIStore } from '../store/uiStore';
import { ledgerAfterAccountDeletion } from './accountDeletion';
import { writePreOperationBackup } from './autoBackup';
import { buildBackup, prepareBackupReplacement } from './backupSnapshot';
import { haptic } from './haptics';
import { newId, nowISO } from './id';
import { loansAfterAccountDeletion } from './loans';
import { restoreStorage } from './storage';

export function toggleAccountArchived(id: string, title: string): void {
  const store = useAccountsStore.getState();
  const account = store.accounts.find((item) => item.id === id);
  if (!account) return;
  const archived = !account.archived;
  const hasPockets = store.accounts.some((item) => item.parentId === id);
  store.setArchived(id, archived);
  haptic.success();
  useUIStore.getState().showToast({
    message: archived ? `${title} archived${hasPockets ? ' with its pockets' : ''}` : `${title} restored`,
    actionLabel: 'Undo',
    onAction: () => {
      const current = useAccountsStore.getState();
      if (current.accounts.find((item) => item.id === id)?.archived === archived) current.setArchived(id, !archived);
    },
  });
}

export async function deleteAccountWithHistory(id: string): Promise<void> {
  await writePreOperationBackup('delete');
  const current = buildBackup();
  if (!current.accounts.some((account) => account.id === id)) return;
  const removedIds = new Set([id, ...current.accounts.filter((account) => account.parentId === id).map((account) => account.id)]);
  const expenseCategories = current.categories.filter((category) => category.type === 'expense' && !isSystemCategory(category.id));
  const feeCategory = expenseCategories.find((category) => category.id === FEE_CATEGORY_ID) ?? expenseCategories[0];
  const timestamp = nowISO();
  const settings = { ...current.settings };
  if (settings.defaultAccountId && removedIds.has(settings.defaultAccountId)) settings.defaultAccountId = null;
  if (settings.lastUsedAccountId && removedIds.has(settings.lastUsedAccountId)) settings.lastUsedAccountId = null;
  const { values, publish } = prepareBackupReplacement({
    ...current,
    accounts: current.accounts.filter((account) => !removedIds.has(account.id)),
    transactions: ledgerAfterAccountDeletion(current.transactions, current.accounts, removedIds, feeCategory?.id, newId),
    // Lending and repayments on the deleted card leave the ledger; their loans keep what's owed.
    loans: loansAfterAccountDeletion(current.loans, current.transactions, removedIds, timestamp),
    subscriptions: current.subscriptions.map((subscription) =>
      subscription.status === 'active' && removedIds.has(subscription.accountId)
        ? { ...subscription, status: 'stopped', updatedAt: timestamp }
        : subscription,
    ),
    settings,
  }, { replaceFx: false });
  await restoreStorage(values, [], publish);
  const ui = useUIStore.getState();
  if (ui.focusedAccountId && removedIds.has(ui.focusedAccountId)) ui.setFocusedAccountId(null);
}
