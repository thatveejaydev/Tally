import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { format } from 'date-fns';
import { haptic } from '../lib/haptics';
import { flushStorage } from '../lib/storage';
import { useUIStore } from '../store/uiStore';

export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'upToDate' | 'error';

export interface AppVersionInfo {
  version: string;
  /** e.g. "Update · Nov 28, 2026 3:14 PM" or "Built-in". */
  detail: string;
}

/** Describes what the app is currently running. */
export function getVersionInfo(): AppVersionInfo {
  const version = Constants.expoConfig?.version ?? '1.0.0';
  if (!Updates.isEnabled) return { version, detail: 'Development (Expo Go)' };
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return { version, detail: 'Built-in version' };
  return { version, detail: `Update · ${format(Updates.createdAt, 'MMM d, yyyy h:mm a')}` };
}

function restart(): void {
  // Writes are batched (lib/storage); save anything still queued before the JS reloads.
  flushStorage().then(() => Updates.reloadAsync()).catch((e: unknown) => {
    Alert.alert('Restart failed', e instanceof Error ? e.message : 'Close and reopen the app to apply the update.');
  });
}

function promptRestart(): void {
  Alert.alert('Update ready', 'Restart Tally now to apply it? Your data is safe.', [
    { text: 'Later', style: 'cancel' },
    { text: 'Restart now', onPress: restart },
  ]);
}

/** Manual "Check for updates" flow backed by EAS Update. */
export function useAppUpdates() {
  const [status, setStatus] = useState<UpdateStatus>('idle');

  const check = useCallback(async () => {
    if (status === 'ready') {
      promptRestart();
      return;
    }
    if (!Updates.isEnabled) {
      Alert.alert('Not available here', 'Updates work in the installed app (APK), not in Expo Go or development mode.');
      return;
    }
    try {
      setStatus('checking');
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable && !result.isRollBackToEmbedded) {
        setStatus('upToDate');
        useUIStore.getState().showToast({ message: "You're on the latest version", tone: 'success' });
        return;
      }
      setStatus('downloading');
      await Updates.fetchUpdateAsync();
      setStatus('ready');
      haptic.success();
      promptRestart();
    } catch (e) {
      setStatus('error');
      haptic.error();
      Alert.alert(
        "Couldn't check for updates",
        e instanceof Error ? e.message : 'Check your internet connection and try again.',
      );
    }
  }, [status]);

  return { status, check, restart };
}
