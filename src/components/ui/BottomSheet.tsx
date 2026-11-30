import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';
import { SheetModal } from './SheetModal';

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  onClose: () => void;
  children: ReactNode;
}

/** Bottom sheet with free-form content (OptionSheet is the single-choice version). */
export function BottomSheet({ visible, title, message, onClose, children }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <SheetModal visible={visible} onClose={onClose} keyboardAvoiding>
      <View style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: insets.bottom + spacing.lg }]}>
        <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        <AppText variant="heading" accessibilityRole="header">
          {title}
        </AppText>
        {message ? (
          <AppText variant="caption" tone="muted">
            {message}
          </AppText>
        ) : null}
        <View style={styles.body}>{children}</View>
      </View>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    paddingTop: spacing.sm,
    paddingHorizontal: spacing.xl,
    gap: spacing.xs,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: spacing.sm },
  body: { marginTop: spacing.md, gap: spacing.md },
});
