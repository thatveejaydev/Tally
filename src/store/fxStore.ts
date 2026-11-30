/**
 * Exchange rates for foreign-currency subscriptions.
 *
 * - Market rates come from ExchangeRate-API's free open endpoint (no key), fetched at most
 *   twice a day and kept on the device, so estimates still work offline.
 * - Each confirmed foreign payment teaches Tally how much that card adds over the market rate.
 * - The user can type a rate for a currency, which overrides both.
 *
 * Rates only drive estimates ("≈"). Recorded payments always use the amount the user entered.
 */
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CURRENCIES } from '../lib/money';
import { asyncJSONStorage, STORAGE_KEYS } from '../lib/storage';
import { impliedMarkup, legacyManualKey, markupKey, pairKey, setAsideLegacyFx, type FxSnapshot } from '../lib/subscriptions';

const SOURCE = 'https://open.er-api.com/v6/latest/';
export const FX_ATTRIBUTION = { label: 'Rates by Exchange Rate API', url: 'https://www.exchangerate-api.com' };
const REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;
let marketRequest: AbortController | undefined;

/** A data reset must not let an older request repopulate the market cache. */
export function cancelFxMarketRequest(): void {
  marketRequest?.abort();
  marketRequest = undefined;
}

export type RefreshResult = 'ok' | 'skipped' | 'error';

interface FxState extends FxSnapshot {
  refreshing: boolean;
  /** Fetches market rates for the app currency when they're missing or older than 12 hours. */
  refresh: (home: string, opts?: { force?: boolean }) => Promise<RefreshResult>;
  /** Sets the rate for `currency` in the app currency `home`; `null` goes back to the market rate. */
  setManual: (currency: string, home: string, rate: number | null) => void;
  /** Learns a card's markup from a confirmed payment (`charged` in app currency, `price` in `currency`). */
  learnMarkup: (accountId: string, currency: string, home: string, charged: number, price: number) => void;
  /**
   * Older rates and markups had no app currency. Manual ones are set aside (legacyManualKey) for
   * the user to confirm; markups are dropped. Scoped entries are untouched, so it's safe to repeat.
   */
  setAsideLegacy: () => void;
}

function snapshotOf(s: FxSnapshot): FxSnapshot {
  return { base: s.base, market: s.market, fetchedAt: s.fetchedAt, manual: s.manual, markups: s.markups };
}

export const useFxStore = create<FxState>()(
  persist(
    (set, get) => ({
      base: null,
      market: {},
      fetchedAt: null,
      manual: {},
      markups: {},
      refreshing: false,

      refresh: async (home, opts = {}) => {
        const s = get();
        if (s.refreshing) return 'skipped';
        const fresh = s.base === home && s.fetchedAt !== null && Date.now() - new Date(s.fetchedAt).getTime() < REFRESH_AFTER_MS;
        if (fresh && !opts.force) return 'skipped';
        set({ refreshing: true });
        const controller = new AbortController();
        marketRequest = controller;
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
          const res = await fetch(`${SOURCE}${encodeURIComponent(home)}`, { signal: controller.signal });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = (await res.json()) as { result?: string; rates?: Record<string, unknown> };
          if (data.result !== 'success' || !data.rates) throw new Error('Bad response');
          // The API gives foreign units per 1 app-currency unit; store the inverse.
          const market: Record<string, number> = {};
          for (const { code } of CURRENCIES) {
            const perHome = data.rates[code];
            if (code !== home && typeof perHome === 'number' && perHome > 0) market[code] = 1 / perHome;
          }
          if (marketRequest !== controller) return 'skipped';
          set({ base: home, market, fetchedAt: new Date().toISOString() });
          return 'ok';
        } catch {
          return 'error';
        } finally {
          clearTimeout(timer);
          if (marketRequest === controller) {
            marketRequest = undefined;
            set({ refreshing: false });
          }
        }
      },

      setManual: (currency, home, rate) =>
        set((s) => {
          const manual = { ...s.manual };
          const key = pairKey(currency, home);
          if (rate !== null && Number.isFinite(rate) && rate > 0) manual[key] = rate;
          else delete manual[key];
          // Saving or clearing a rate settles any set-aside older rate for this currency.
          delete manual[legacyManualKey(currency)];
          return { manual };
        }),

      learnMarkup: (accountId, currency, home, charged, price) => {
        const s = get();
        const market = s.base === home ? s.market[currency] : undefined;
        if (market === undefined) return;
        const m = impliedMarkup(charged, price, market);
        if (m === null) return;
        set({ markups: { ...s.markups, [markupKey(accountId, currency, home)]: m } });
      },

      setAsideLegacy: () => {
        const scoped = setAsideLegacyFx(get());
        if (scoped) set(scoped);
      },
    }),
    {
      name: STORAGE_KEYS.fx,
      version: 1,
      skipHydration: true,
      storage: asyncJSONStorage<FxSnapshot>(),
      partialize: (s) => snapshotOf(s),
    },
  ),
);

/** Plain snapshot for the pure helpers in lib/subscriptions. */
export function getFxSnapshot(): FxSnapshot {
  return snapshotOf(useFxStore.getState());
}
