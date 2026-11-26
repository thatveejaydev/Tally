import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';
import { useSettingsStore } from '../store/settingsStore';

function enabled(): boolean {
  return Platform.OS !== 'web' && useSettingsStore.getState().hapticsEnabled;
}

function safe(p: Promise<void>): void {
  p.catch(() => undefined);
}

/** Haptic feedback helpers that respect the user's setting and never throw. */
export const haptic = {
  selection(): void {
    if (enabled()) safe(Haptics.selectionAsync());
  },
  light(): void {
    if (enabled()) safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
  },
  medium(): void {
    if (enabled()) safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
  },
  success(): void {
    if (enabled()) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
  },
  warning(): void {
    if (enabled()) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
  },
  error(): void {
    if (enabled()) safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
  },
};
