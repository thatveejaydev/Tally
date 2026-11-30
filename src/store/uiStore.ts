import { create } from 'zustand';

/** Ephemeral (non-persisted) UI state. */

export interface ToastData {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'default' | 'success' | 'danger';
}

interface UIState {
  balancesHidden: boolean;
  setBalancesHidden: (hidden: boolean) => void;
  toggleBalancesHidden: () => void;

  toast: ToastData | null;
  showToast: (toast: Omit<ToastData, 'id'>) => void;
  hideToast: () => void;

  /** The account currently in front of the Overview card stack. */
  focusedAccountId: string | null;
  setFocusedAccountId: (id: string | null) => void;

  /**
   * Temporarily suppress the background app-lock (e.g. while the share sheet or
   * document picker is open, which backgrounds the app on Android).
   */
  lockSuppressed: boolean;
  setLockSuppressed: (v: boolean) => void;

  /**
   * Transaction shown in the global details sheet (tap on a transaction row). `perspectiveAccountId`
   * is set when opened from one card's history, to show that card's side of a transfer.
   */
  transactionDetails: { id: string; perspectiveAccountId?: string } | null;
  showTransactionDetails: (details: { id: string; perspectiveAccountId?: string } | null) => void;
}

let toastSeq = 0;

export const useUIStore = create<UIState>()((set) => ({
  balancesHidden: false,
  setBalancesHidden: (balancesHidden) => set({ balancesHidden }),
  toggleBalancesHidden: () => set((s) => ({ balancesHidden: !s.balancesHidden })),

  toast: null,
  showToast: (toast) => set({ toast: { ...toast, id: ++toastSeq } }),
  hideToast: () => set({ toast: null }),

  focusedAccountId: null,
  setFocusedAccountId: (focusedAccountId) => set({ focusedAccountId }),

  lockSuppressed: false,
  setLockSuppressed: (lockSuppressed) => set({ lockSuppressed }),

  transactionDetails: null,
  showTransactionDetails: (transactionDetails) => set({ transactionDetails }),
}));
