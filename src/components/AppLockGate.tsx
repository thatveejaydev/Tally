import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, StyleSheet, View, type AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import Animated from 'react-native-reanimated';
import { radius, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { haptic } from '../lib/haptics';
import { withLockSuppressed } from '../lib/lockSuppression';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { AppText } from './ui/AppText';
import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { FADE_IN } from '../constants/motion';

export { withLockSuppressed };

/** Ignore very short trips to the background (e.g. notification shade). */
const BACKGROUND_GRACE_MS = 3000;

export type DeviceAuthStatus =
  | { status: 'ready' }
  | { status: 'not-enrolled'; reason: string }
  | { status: 'error'; reason: string };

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

export async function canUseDeviceAuth(): Promise<DeviceAuthStatus> {
  try {
    const [hasHardware, enrolled, level] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.getEnrolledLevelAsync(),
    ]);
    if (enrolled === true || (typeof level === 'number' && level !== LocalAuthentication.SecurityLevel.NONE)) {
      return { status: 'ready' };
    }
    if (enrolled === false && level === LocalAuthentication.SecurityLevel.NONE) {
      return {
        status: 'not-enrolled',
        reason: hasHardware
          ? 'Set up Face ID, fingerprint or a device PIN in your phone settings first.'
          : 'Set up a device passcode or PIN first.',
      };
    }
    return {
      status: 'error',
      reason: 'Could not check device authentication right now. Please try again.',
    };
  } catch {
    return {
      status: 'error',
      reason: 'Could not check device authentication right now. Please try again.',
    };
  }
}

/** Covers the app with a lock screen when App Lock is on (cold start + returning from background). */
export function AppLockGate({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const enabled = useSettingsStore((s) => s.appLockEnabled);
  const lockOnBackground = useSettingsStore((s) => s.lockOnBackground);
  const [locked, setLocked] = useState(() => useSettingsStore.getState().appLockEnabled);
  /** Instant opaque cover shown while inactive/backgrounded, independent of the re-lock grace period. */
  const [covered, setCovered] = useState(() => useSettingsStore.getState().appLockEnabled && AppState.currentState !== 'active');
  /** Tri-state device auth check used on unlock failure and foreground rechecks. */
  const [authState, setAuthState] = useState<DeviceAuthStatus>({ status: 'ready' });
  const authenticating = useRef(false);
  const backgroundedAt = useRef<number | null>(null);
  const enabledRef = useRef(enabled);
  const lockedRef = useRef(locked);
  const authStateRef = useRef(authState);
  const recheckSeq = useRef(0);

  useEffect(() => {
    enabledRef.current = enabled;
    if (!enabled) {
      recheckSeq.current += 1;
      lockedRef.current = false;
      authStateRef.current = { status: 'ready' };
    }
  }, [enabled]);

  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  useEffect(() => {
    authStateRef.current = authState;
  }, [authState]);

  const unlock = useCallback(async () => {
    if (authenticating.current) return;
    authenticating.current = true;
    recheckSeq.current += 1;
    const ok = await authenticate();
    if (ok) {
      authenticating.current = false;
      lockedRef.current = false;
      authStateRef.current = { status: 'ready' };
      haptic.success();
      setAuthState({ status: 'ready' });
      setLocked(false);
      // AppState owns the cover: only lift it here if the app is already in the foreground.
      if (AppState.currentState === 'active') setCovered(false);
      return;
    }
    const check = await canUseDeviceAuth();
    authenticating.current = false;
    haptic.error();
    authStateRef.current = check;
    setAuthState(check);
  }, []);

  /**
   * Rechecks device auth whenever the app returns to 'active' while locked, so a user who
   * re-enrolls a PIN/biometric (or recovers from a transient OS error) can authenticate normally.
   */
  const recheckDeviceAuth = useCallback(async () => {
    if (!enabledRef.current || !lockedRef.current || authenticating.current) return;
    const seq = ++recheckSeq.current;
    const check = await canUseDeviceAuth();
    if (
      seq !== recheckSeq.current ||
      !enabledRef.current ||
      !lockedRef.current ||
      authenticating.current
    ) {
      return;
    }
    const prevStatus = authStateRef.current.status;
    authStateRef.current = check;
    setAuthState(check);
    if (prevStatus !== 'ready' && check.status === 'ready') {
      void unlock();
    }
  }, [unlock]);

  /**
   * Recovery path offered ONLY on a definite 'not-enrolled' result: removing the OS screen lock
   * already requires the current device credential, so 'not-enrolled' implies the holder knew it
   * and nothing remains to authenticate against. Never offered on transient 'error'.
   */
  const disabling = useRef(false);
  const disableAndContinue = useCallback(async () => {
    if (authStateRef.current.status !== 'not-enrolled' || disabling.current) return;
    // The cached status may be stale (the user may have just re-enrolled): check again now.
    disabling.current = true;
    recheckSeq.current += 1;
    const fresh = await canUseDeviceAuth();
    disabling.current = false;
    if (fresh.status !== 'not-enrolled') {
      authStateRef.current = fresh;
      setAuthState(fresh);
      if (fresh.status === 'ready') void unlock();
      return;
    }
    recheckSeq.current += 1;
    useSettingsStore.getState().update({ appLockEnabled: false });
    backgroundedAt.current = null;
    lockedRef.current = false;
    authStateRef.current = { status: 'ready' };
    setAuthState({ status: 'ready' });
    setLocked(false);
    setCovered(false);
    haptic.warning();
    useUIStore.getState().showToast({ message: 'App Lock turned off' });
  }, [unlock]);

  // Reset transient lock/cover state whenever App Lock is turned off.
  const [prevEnabled, setPrevEnabled] = useState(enabled);
  if (prevEnabled !== enabled) {
    setPrevEnabled(enabled);
    if (!enabled) {
      setLocked(false);
      setCovered(false);
      setAuthState({ status: 'ready' });
    }
  }

  // Prompt as soon as the lock screen appears (short delay lets the app finish foregrounding).
  useEffect(() => {
    if (!locked || !enabled) return;
    const t = setTimeout(() => void unlock(), 350);
    return () => clearTimeout(t);
  }, [locked, enabled, unlock]);

  useEffect(() => {
    if (!enabled) {
      backgroundedAt.current = null;
      return;
    }
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      // The privacy cover tracks EVERY inactive/background/active transition while App Lock is on,
      // including during lockSuppressed flows and when lockOnBackground is off.
      if (state === 'inactive' || state === 'background') {
        setCovered(true);
        const suppressed = authenticating.current || useUIStore.getState().lockSuppressed;
        if (state === 'background' && !suppressed && lockOnBackground && backgroundedAt.current === null) {
          backgroundedAt.current = Date.now();
        }
        return;
      }
      if (state === 'active') {
        const suppressed = authenticating.current || useUIStore.getState().lockSuppressed;
        const away = backgroundedAt.current !== null ? Date.now() - backgroundedAt.current : 0;
        backgroundedAt.current = null;
        const wasLocked = lockedRef.current;
        if (!wasLocked && !suppressed && lockOnBackground && away > BACKGROUND_GRACE_MS) {
          lockedRef.current = true;
          setLocked(true);
        }
        setCovered(false);
        if (wasLocked && !authenticating.current) {
          void recheckDeviceAuth();
        }
      }
    });
    return () => sub.remove();
  }, [enabled, lockOnBackground, recheckDeviceAuth]);

  const showOverlay = enabled && (locked || covered);

  return (
    <View style={styles.flex}>
      {children}
      {/* In-tree opaque cover renders into the main Activity window (for Android app-switcher thumbnails). */}
      {showOverlay ? (
        <View
          style={[StyleSheet.absoluteFill, styles.activityCover, { backgroundColor: colors.background }]}
          pointerEvents="auto"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : null}
      {/* A RN Modal sits above native modal screens too (e.g. an open Add Transaction sheet). */}
      <Modal
        visible={showOverlay}
        animationType="none"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => undefined}
      >
        <View style={[styles.flex, { backgroundColor: colors.background }]}>
          {locked ? (
            <LockScreen
              onUnlock={unlock}
              authState={authState}
              onDisableAndContinue={disableAndContinue}
            />
          ) : (
            <PrivacyCover />
          )}
        </View>
      </Modal>
    </View>
  );
}

function PrivacyCover() {
  const { colors } = useTheme();
  return (
    <View style={[styles.flex, styles.lock]} accessibilityViewIsModal accessibilityLabel="Tally privacy screen">
      <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
        <Icon name="lock-closed" size={36} color={colors.accent} />
      </View>
    </View>
  );
}

function LockScreen({
  onUnlock,
  authState,
  onDisableAndContinue,
}: {
  onUnlock: () => void;
  authState: DeviceAuthStatus;
  onDisableAndContinue: () => void;
}) {
  const { colors } = useTheme();
  const isNotEnrolled = authState.status === 'not-enrolled';
  const isError = authState.status === 'error';
  const showWarning = isNotEnrolled || isError;

  const title = isNotEnrolled
    ? 'Device lock is off'
    : isError
      ? 'Authentication unavailable'
      : 'Tally is locked';

  const body = isNotEnrolled
    ? `App Lock uses your phone's screen lock, which is no longer set up. ${authState.reason} Or turn App Lock off to continue.`
    : isError
      ? authState.reason
      : 'Unlock with Face ID, fingerprint or your device PIN.';

  return (
    <Animated.View
      entering={FADE_IN}
      style={[styles.flex, styles.lock]}
      accessibilityViewIsModal
    >
      <View style={[styles.badge, { backgroundColor: showWarning ? colors.warningSoft : colors.accentSoft }]}>
        <Icon
          name={showWarning ? 'warning-outline' : 'lock-closed'}
          size={36}
          color={showWarning ? colors.warning : colors.accent}
        />
      </View>
      <AppText variant="title" align="center">
        {title}
      </AppText>
      <AppText variant="body" tone="muted" align="center">
        {body}
      </AppText>
      <Button
        label={showWarning ? 'Try again' : 'Unlock'}
        icon={showWarning ? 'refresh' : 'finger-print'}
        onPress={onUnlock}
        size="lg"
        style={styles.button}
      />
      {isNotEnrolled ? (
        <Button
          label="Turn off App Lock & continue"
          variant="secondary"
          onPress={onDisableAndContinue}
          size="lg"
          style={styles.secondaryButton}
        />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  activityCover: { zIndex: 9999, elevation: 9999 },
  lock: { alignItems: 'center', justifyContent: 'center', padding: spacing.xxxl, gap: spacing.md },
  badge: { width: 88, height: 88, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  button: { marginTop: spacing.xl, alignSelf: 'stretch' },
  secondaryButton: { alignSelf: 'stretch' },
});
