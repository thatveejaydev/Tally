import { useCallback } from 'react';
import { formatMoney, type FormatOptions } from '../lib/money';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';

/**
 * Returns a formatter bound to the user's currency and the global "hide balances" toggle.
 * Pass `{ reveal: true }` for values that should never be masked (e.g. form previews), and
 * `{ currency }` for amounts in another currency (e.g. a subscription priced in USD).
 */
export function useMoney() {
  const currency = useSettingsStore((s) => s.currency);
  const hidden = useUIStore((s) => s.balancesHidden);
  return useCallback(
    (centavos: number, opts: Omit<FormatOptions, 'hidden'> & { reveal?: boolean } = {}) =>
      formatMoney(centavos, { ...opts, currency: opts.currency ?? currency, hidden: hidden && !opts.reveal }),
    [currency, hidden],
  );
}
