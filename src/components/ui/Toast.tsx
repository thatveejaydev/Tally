import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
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

/** Global toast host (mounted once in the root layout). Supports an action like "Undo". */
export function ToastHost() {
  const toast = useUIStore((s) => s.toast);
  const hide = useUIStore((s) => s.hideToast);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(hide, DURATION_MS);
    return () => clearTimeout(t);
  }, [toast, hide]);

  if (!toast) return null;
  const iconName = toast.tone === 'danger' ? 'trash' : toast.tone === 'success' ? 'checkmark-circle' : 'information-circle';

  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, styles.host, { paddingBottom: insets.bottom + 96 }]}>
      <Animated.View
        key={toast.id}
        entering={enterUp()}
        exiting={FadeOutDown.duration(DURATION.fast)}
        accessibilityLiveRegion="polite"
        accessibilityRole="alert"
        style={[styles.toast, shadow(colors, 3), { backgroundColor: colors.toastBackground }]}
      >
        <Icon name={iconName} size={20} color={colors.toastText} />
        <AppText variant="bodyStrong" color={colors.toastText} style={styles.msg} numberOfLines={2}>
          {toast.message}
        </AppText>
        {toast.actionLabel && toast.onAction ? (
          <Pressable
            onPress={() => {
              haptic.medium();
              toast.onAction?.();
              hide();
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
