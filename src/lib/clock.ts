import { addDays, setHours, startOfDay } from 'date-fns';

/**
 * The next time something date-dependent on screen can change: local midnight, or `hour`:00
 * today when that's still ahead (e.g. the reminder hour, when the bell starts listing items).
 */
export function nextClockBoundary(now: Date, hour?: number): Date {
  const midnight = startOfDay(addDays(now, 1));
  if (hour === undefined) return midnight;
  const atHour = setHours(startOfDay(now), hour);
  return atHour > now ? atHour : midnight;
}
