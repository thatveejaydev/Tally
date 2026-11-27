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
 * Keeps market rates fresh: on launch, when the app returns to the foreground, when the app
 * currency changes and when a foreign-currency subscription is added. The store itself skips
 * the request if rates are less than 12 hours old. Returns a stop function.
 */
export function startFxSync(): () => void {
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
