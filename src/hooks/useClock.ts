import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { nextClockBoundary } from '../lib/clock';

/**
 * The current time, refreshed only when a boundary passes (midnight, plus `hour`:00 if given):
 * by a timer while the app is open and on returning to the foreground. Between boundaries the
 * same Date is returned, so memos keyed on it don't recompute.
 */
export function useClock(hour?: number): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const boundary = nextClockBoundary(now, hour);
    // Timers don't run in the background; the AppState check below covers that.
    const timer = setTimeout(() => setNow(new Date()), Math.max(1000, boundary.getTime() - Date.now() + 500));
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() >= boundary.getTime()) setNow(new Date());
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [now, hour]);

  return now;
}
