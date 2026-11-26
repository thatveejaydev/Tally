import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { radius, spacing } from '../../constants/theme';
import { useTheme } from '../../hooks/useTheme';
import { AppText } from './AppText';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { FADE_IN } from '../../constants/motion';

interface Props {
  icon: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Designed empty state: icon + message + call-to-action. */
export function EmptyState({ icon, title, message, actionLabel, onAction, compact, style }: Props) {
  const { colors } = useTheme();
  return (
    <Animated.View entering={FADE_IN} style={[styles.wrap, compact && styles.compact, style]}>
      <View style={[styles.iconWrap, { backgroundColor: colors.accentSoft }]}>
        <Icon name={icon} size={compact ? 26 : 34} color={colors.accent} />
      </View>
      <AppText variant={compact ? 'bodyStrong' : 'heading'} align="center">
        {title}
      </AppText>
      {message ? (
        <AppText variant="body" tone="muted" align="center" style={styles.message}>
          {message}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} icon="add" style={styles.button} size={compact ? 'sm' : 'md'} />
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
    paddingHorizontal: spacing.xxl,
    gap: spacing.sm,
  },
  compact: { paddingVertical: spacing.xxl },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  message: { maxWidth: 300 },
  button: { marginTop: spacing.md },
});
