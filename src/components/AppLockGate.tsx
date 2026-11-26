import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, StyleSheet, View, type AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import Animated from 'react-native-reanimated';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { haptic } from '../lib/haptics';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { FADE_IN } from '../constants/motion';

/** Ignore very short trips to the background (e.g. notification shade). */
const BACKGROUND_GRACE_MS = 3000;

export async function authenticate(promptMessage = 'Unlock Tally'): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false, // allow device PIN / passcode
    });
    return result.success;
  } catch {
    return false;
  }
}

export async function canUseDeviceAuth(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const [hasHardware, enrolled, level] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.getEnrolledLevelAsync(),
    ]);
    if (enrolled || level !== LocalAuthentication.SecurityLevel.NONE) return { ok: true };
    if (!hasHardware) return { ok: false, reason: 'Set up a device passcode or PIN first.' };
    return { ok: false, reason: 'Set up Face ID, fingerprint or a device PIN in your phone settings first.' };
  } catch {
    return { ok: false, reason: 'Device authentication is not available.' };
  }
}

/** Covers the app with a lock screen when App Lock is on (cold start + returning from background). */
export function AppLockGate({ children }: { children: ReactNode }) {
  const enabled = useSettingsStore((s) => s.appLockEnabled);
  const lockOnBackground = useSettingsStore((s) => s.lockOnBackground);
  const [locked, setLocked] = useState(() => useSettingsStore.getState().appLockEnabled);
  const authenticating = useRef(false);
  const backgroundedAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    if (authenticating.current) return;
    authenticating.current = true;
    const ok = await authenticate();
    authenticating.current = false;
    if (ok) {
      haptic.success();
      setLocked(false);
    } else {
      haptic.error();
    }
  }, []);

  // Prompt as soon as the lock screen appears (short delay lets the app finish foregrounding).
  useEffect(() => {
    if (!locked || !enabled) return;
    const t = setTimeout(() => void unlock(), 350);
    return () => clearTimeout(t);
  }, [locked, enabled, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (!enabled || !lockOnBackground) return;
      if (authenticating.current || useUIStore.getState().lockSuppressed) return;
      if (state === 'background') backgroundedAt.current = Date.now();
      if (state === 'active' && backgroundedAt.current !== null) {
        const away = Date.now() - backgroundedAt.current;
        backgroundedAt.current = null;
        if (away > BACKGROUND_GRACE_MS) setLocked(true);
      }
    });
    return () => sub.remove();
  }, [enabled, lockOnBackground]);

  return (
    <View style={styles.flex}>
      {children}
      {/* A RN Modal sits above native modal screens too (e.g. an open Add Transaction sheet). */}
      <Modal
        visible={enabled && locked}
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => undefined}
      >
        <LockScreen onUnlock={unlock} />
      </Modal>
    </View>
  );
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { colors } = useTheme();
  return (
    <Animated.View
      entering={FADE_IN}
      style={[styles.flex, styles.lock, { backgroundColor: colors.background }]}
      accessibilityViewIsModal
    >
      <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
        <Icon name="lock-closed" size={36} color={colors.accent} />
      </View>
      <AppText variant="title" align="center">
        Tally is locked
      </AppText>
      <AppText variant="body" tone="muted" align="center">
        Unlock with Face ID, fingerprint or your device PIN.
      </AppText>
      <Button label="Unlock" icon="finger-print" onPress={onUnlock} size="lg" style={styles.button} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lock: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  badge: { width: 88, height: 88, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  button: { marginTop: spacing.xl, alignSelf: 'stretch' },
});
