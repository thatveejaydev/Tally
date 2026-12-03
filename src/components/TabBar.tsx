import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { HIT_TARGET, radius, shadow, spacing } from '../constants/theme';
import { useTheme } from '../hooks/useTheme';
import { useLoansNeedingAttention } from '../hooks/useLoans';
import { useDueCount } from '../hooks/useSubscriptions';
import { haptic } from '../lib/haptics';
import { AppText } from './ui/AppText';
import { Icon, type IconName } from './ui/Icon';
import { PressableScale } from './ui/PressableScale';

const TAB_META: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  index: { label: 'Overview', icon: 'home-outline', iconActive: 'home' },
  transactions: { label: 'Transactions', icon: 'receipt-outline', iconActive: 'receipt' },
  analytics: { label: 'Analytics', icon: 'pie-chart-outline', iconActive: 'pie-chart' },
  plan: { label: 'Plan', icon: 'calendar-outline', iconActive: 'calendar' },
};

const ADD_SIZE = 62;

/** Custom bottom tab bar: 4 tabs with a raised center "+" that opens the Add Transaction modal. */
export function TabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  /** Plan badge: subscription charges to confirm plus loans due today or overdue. */
  const planCount = useDueCount() + useLoansNeedingAttention().length;

  const renderTab = (index: number) => {
    const route = state.routes[index];
    if (!route) return null;
    const meta = TAB_META[route.name] ?? { label: route.name, icon: 'ellipse-outline', iconActive: 'ellipse' };
    const focused = state.index === index;
    const color = focused ? colors.accent : colors.textSubtle;
    const badge = route.name === 'plan' ? planCount : 0;

    const onPress = () => {
      haptic.selection();
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };

    return (
      <Pressable
        key={route.key}
        onPress={onPress}
        onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={`${meta.label}${badge > 0 ? `, ${badge} need attention` : ''}, tab ${index + 1} of ${state.routes.length}`}
        style={styles.tab}
      >
        <View>
          <Icon name={focused ? meta.iconActive : meta.icon} size={24} color={color} />
          {badge > 0 ? (
            <View style={[styles.badge, { backgroundColor: colors.expense, borderColor: colors.tabBar }]}>
              <AppText variant="micro" color={colors.white} maxFontSizeMultiplier={1} style={styles.badgeText}>
                {badge > 9 ? '9+' : badge}
              </AppText>
            </View>
          ) : null}
        </View>
        <AppText variant="micro" color={color} maxFontSizeMultiplier={1.2} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {meta.label}
        </AppText>
      </Pressable>
    );
  };

  const half = Math.ceil(state.routes.length / 2);

  return (
    <View
      style={[
        styles.bar,
        shadow(colors, 2),
        {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, spacing.sm),
        },
      ]}
    >
      {state.routes.slice(0, half).map((_, i) => renderTab(i))}
      <View style={styles.addSlot}>
        <PressableScale
          onPress={() => router.push('/transaction/new')}
          hapticFeedback="medium"
          pressOnTouch
          scaleTo={0.93}
          accessibilityRole="button"
          accessibilityLabel="Add transaction"
          style={[
            styles.add,
            shadow(colors, 3),
            { backgroundColor: colors.accent, borderColor: colors.tabBar, shadowColor: colors.accent },
          ]}
        >
          <Icon name="add" size={34} color={colors.accentContrast} />
        </PressableScale>
      </View>
      {state.routes.slice(half).map((_, i) => renderTab(i + half))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: HIT_TARGET + 6,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, letterSpacing: 0, lineHeight: 12 },
  addSlot: { width: ADD_SIZE + spacing.lg, alignItems: 'center' },
  add: {
    width: ADD_SIZE,
    height: ADD_SIZE,
    borderRadius: ADD_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -ADD_SIZE / 2 - 2,
    borderWidth: 4,
  },
});
