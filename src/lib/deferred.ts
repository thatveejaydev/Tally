import { AppState } from 'react-native';
import { flushStorage } from './storage';

/** Pending store writes, run early (and saved) if the app leaves the foreground first. */
const queue = new Set<() => void>();
let listening = false;

/**
 * Runs `fn` after `ms`, for store writes that would otherwise re-render the screens underneath a
 * closing modal mid-animation. If the app is backgrounded first, it runs right away and storage
 * is flushed, so a write is never lost to a suspended timer.
 */
export function afterDismiss(fn: () => void, ms: number): void {
  if (!listening) {
    listening = true;
    AppState.addEventListener('change', (state) => {
      if (state === 'active' || queue.size === 0) return;
      for (const run of [...queue]) run();
      void flushStorage();
    });
  }
  const run = () => {
    if (!queue.delete(run)) return;
    fn();
  };
  queue.add(run);
  setTimeout(run, ms);
}
