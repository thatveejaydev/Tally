import { useUIStore } from '../store/uiStore';

/**
 * Grace window kept after a suppressed native flow (system auth prompt, share/picker sheet)
 * resolves, so the OS transition back into the app does not trigger an App Lock re-lock.
 */
const SUPPRESS_GRACE_MS = 1500;

let suppressTimer: ReturnType<typeof setTimeout> | null = null;
let suppressDepth = 0;

/**
 * Suppresses App Lock re-lock handling while a system auth or picker flow is active.
 * Ref-counted so nested or overlapping flows keep suppression active until the last one
 * completes (plus a short grace window). This suppresses re-lock timing and decisions only;
 * the privacy cover still tracks every inactive/background/active transition.
 */
export async function withLockSuppressed<T>(fn: () => Promise<T>): Promise<T> {
  if (suppressTimer) {
    clearTimeout(suppressTimer);
    suppressTimer = null;
  }
  suppressDepth += 1;
  useUIStore.getState().setLockSuppressed(true);
  try {
    return await fn();
  } finally {
    suppressDepth = Math.max(0, suppressDepth - 1);
    if (suppressDepth === 0) {
      suppressTimer = setTimeout(() => {
        suppressTimer = null;
        if (suppressDepth === 0) useUIStore.getState().setLockSuppressed(false);
      }, SUPPRESS_GRACE_MS);
    }
  }
}
