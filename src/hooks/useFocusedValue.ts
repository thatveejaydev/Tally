import { useState } from 'react';
import { useIsFocused } from 'expo-router';

/**
 * Returns `value`, but holds the value from the moment the screen lost focus (a hidden tab, or
 * a screen under a pushed screen or modal). Expo Router keeps visited tabs mounted and ignores
 * `freezeOnBlur`, so without this every store change re-runs their heavy memos off-screen.
 * Coming back into focus re-renders with the live value.
 */
export function useFocusedValue<T>(value: T): T {
  const focused = useIsFocused();
  const [held, setHeld] = useState<{ value: T } | null>(null);
  // Adjusting state while rendering, only on focus changes (React's "previous renders" pattern).
  if (!focused && held === null) setHeld({ value });
  if (focused && held !== null) setHeld(null);
  return focused || held === null ? value : held.value;
}
