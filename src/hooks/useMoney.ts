import { useCallback } from 'react';
import { formatMoney, type FormatOptions } from '../lib/money';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';

/**
 * Returns a formatter bound to the user's currency and the global "hide balances" toggle.
 * Pass `{ reveal: true }` for values that should never be masked (e.g. form previews).
 */
export function useMoney() {
  const currency = useSettingsStore((s) => s.currency);
  const hidden = useUIStore((s) => s.balancesHidden);
  return useCallback(
    (centavos: number, opts: Omit<FormatOptions, 'currency' | 'hidden'> & { reveal?: boolean } = {}) =>
      formatMoney(centavos, { ...opts, currency, hidden: hidden && !opts.reveal }),
    [currency, hidden],
  );
}
