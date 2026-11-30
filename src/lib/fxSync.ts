import { AppState } from 'react-native';
import { useFxStore } from '../store/fxStore';
import { useSettingsStore } from '../store/settingsStore';
import { useSubscriptionsStore } from '../store/subscriptionsStore';
import { isForeign } from './subscriptions';

/** Only go online when there's something to convert. */
function needsRates(): boolean {
  const home = useSettingsStore.getState().currency;
  return useSubscriptionsStore.getState().subscriptions.some((s) => s.status === 'active' && isForeign(s, home));
}

function refreshIfNeeded(): void {
  if (needsRates()) void useFxStore.getState().refresh(useSettingsStore.getState().currency);
}

/**
 * Rates saved by older versions didn't record the app currency, and nothing on the device can
 * prove which one it was (the currency may have changed and changed back). So none is guessed:
 * manual rates are set aside for the user to confirm in Exchange rates, learned markups and
 * payment rates are dropped (the next payment teaches them again). A no-op once handled.
 */
function setAsideLegacyRates(): void {
  useFxStore.getState().setAsideLegacy();
  useSubscriptionsStore.getState().dropLegacyHomeRates();
}

/**
 * Keeps market rates fresh: on launch, when the app returns to the foreground, when the app
 * currency changes and when a foreign-currency subscription is added. The store itself skips
 * the request if rates are less than 12 hours old. Returns a stop function.
 */
export function startFxSync(): () => void {
  setAsideLegacyRates();
  refreshIfNeeded();
  const appState = AppState.addEventListener('change', (state) => {
    if (state === 'active') refreshIfNeeded();
  });
  const unsubs = [
    useSettingsStore.subscribe((s, prev) => {
      if (s.currency !== prev.currency) refreshIfNeeded();
    }),
    useSubscriptionsStore.subscribe((s, prev) => {
      if (s.subscriptions !== prev.subscriptions) refreshIfNeeded();
    }),
  ];
  return () => {
    appState.remove();
    unsubs.forEach((u) => u());
  };
}
