/** "Back up now": the one off-device backup flow, shared by Settings and the reminders sheet. */
import { Alert } from 'react-native';
import { askExportDestination, exportJSONBackup } from './export';
import { haptic } from './haptics';
import { useUIStore } from '../store/uiStore';

/** Asks where to send the backup, exports it and shows the outcome. Resolves true when a backup was made. */
export async function backUpNow(onStart?: () => void): Promise<boolean> {
  const destination = await askExportDestination('Back up your data');
  if (!destination) return false;
  onStart?.();
  try {
    if ((await exportJSONBackup(destination)) === 'cancelled') return false;
    haptic.success();
    useUIStore.getState().showToast({ message: destination === 'save' ? 'Backup saved' : 'Backup ready to share', tone: 'success' });
    return true;
  } catch (e) {
    Alert.alert('Backup failed', e instanceof Error ? e.message : 'Something went wrong.');
    return false;
  }
}
