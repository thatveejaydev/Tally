import type { ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';
import { IconButton } from './IconButton';

interface Props {
  title: string;
  onClose?: () => void;
  /** 'close' (×, for modals) or 'back' (‹, for pushed screens). */
  leading?: 'close' | 'back';
  right?: ReactNode;
}

/** Header for modal / stack screens (native headers are disabled app-wide for full theming control). */
export function ModalHeader({ title, onClose, leading = 'close', right }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // iOS page-sheet modals don't sit under the status bar; everything else does.
  const top = leading === 'close' && Platform.OS === 'ios' ? spacing.md : insets.top + spacing.xs;
  const close = onClose ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));

  return (
    <View style={[styles.wrap, { paddingTop: top, backgroundColor: colors.background }]}>
      {leading === 'close' && Platform.OS === 'ios' ? (
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
      ) : null}
      <View style={styles.row}>
        <IconButton
          icon={leading === 'close' ? 'close' : 'chevron-back'}
          onPress={close}
          accessibilityLabel={leading === 'close' ? 'Close' : 'Go back'}
        />
        <AppText variant="subheading" numberOfLines={1} style={styles.title} accessibilityRole="header">
          {title}
        </AppText>
        <View style={styles.right}>{right}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  title: { flex: 1, textAlign: 'center' },
  right: { minWidth: 44, alignItems: 'flex-end' },
});
