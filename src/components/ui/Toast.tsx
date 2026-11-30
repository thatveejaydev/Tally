import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, shadow, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { haptic } from '../../lib/haptics';
import { useUIStore } from '../../store/uiStore';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { DURATION, enterUp } from '../../constants/motion';

const DURATION_MS = 4500;
/** Extra time for screen-reader users to locate and activate a toast action (e.g. Undo). */
const ACTION_SR_DURATION_MS = 12000;

/** Global toast host (mounted once in the root layout). Supports an action like "Undo". */
export function ToastHost() {
  const toast = useUIStore((s) => s.toast);
  const hide = useUIStore((s) => s.hideToast);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [screenReaderEnabled, setScreenReaderEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((enabled) => {
        if (active) setScreenReaderEnabled(enabled);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReaderEnabled);
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const toastId = toast.id;
    const hasAction = Boolean(toast.actionLabel && toast.onAction);
    const duration = screenReaderEnabled && hasAction ? ACTION_SR_DURATION_MS : DURATION_MS;
    // Android announces via the polite live region below; use announceForAccessibility only on non-Android
    // so TalkBack does not speak the same toast twice.
    if (screenReaderEnabled && Platform.OS !== 'android') {
      const announcement = hasAction ? `${toast.message}. ${toast.actionLabel} button available.` : toast.message;
      AccessibilityInfo.announceForAccessibility(announcement);
    }
    const t = setTimeout(() => {
      if (useUIStore.getState().toast?.id === toastId) hide();
    }, duration);
    return () => clearTimeout(t);
  }, [toast, hide, screenReaderEnabled]);

  if (!toast) return null;
  const hasAction = Boolean(toast.actionLabel && toast.onAction);
  const announcement = hasAction ? `${toast.message}. ${toast.actionLabel} button available.` : toast.message;
  const iconName = toast.tone === 'danger' ? 'trash' : toast.tone === 'success' ? 'checkmark-circle' : 'information-circle';

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: insets.bottom + 96 }]}>
      <Animated.View
        key={toast.id}
        entering={enterUp()}
        exiting={FadeOutDown.duration(DURATION.fast)}
        accessibilityRole="alert"
        style={[styles.toast, shadow(colors, 3), { backgroundColor: colors.toastBackground }]}
      >
        <Icon name={iconName} size={20} color={colors.toastText} />
        <AppText
          variant="bodyStrong"
          color={colors.toastText}
          style={styles.msg}
          numberOfLines={2}
          accessibilityLiveRegion={Platform.OS === 'android' ? 'polite' : undefined}
          accessibilityLabel={announcement}
        >
          {toast.message}
        </AppText>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            onPress={() => {
              const action = toast.onAction;
              haptic.medium();
              // Hide before running onAction so a failure/follow-up toast raised inside onAction survives.
              hide();
              action?.();
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={toast.actionLabel}
            style={styles.action}
          >
            <AppText variant="bodyStrong" color={colors.accent}>
              {toast.actionLabel}
            </AppText>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { justifyContent: 'flex-end', paddingHorizontal: spacing.lg },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    minHeight: 52,
  },
  msg: { flex: 1, paddingVertical: spacing.md },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
});
