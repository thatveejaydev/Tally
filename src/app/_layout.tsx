import { useEffect, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider } from 'expo-router';
import { useTheme } from '../hooks/useTheme';
import { useHydration } from '../hooks/useHydration';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { ToastHost } from '../components/ui/Toast';
import { TransactionDetailsHost } from '../components/transactions/TransactionDetailsSheet';
import { AppLockGate } from '../components/AppLockGate';
import { StorageRecovery } from '../components/StorageRecovery';
import { startAutoBackup } from '../lib/autoBackup';
import { cleanSharedExportCache } from '../lib/export';
import { startReminders } from '../lib/reminders';
import { startFxSync } from '../lib/fxSync';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Deep links (widget, app shortcuts) open modals on top of the tabs, so closing them lands on Overview. */
export const unstable_settings = { initialRouteName: '(tabs)' };

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const hydration = useHydration();
  const hydrated = hydration === 'ready';

  // Once persisted state is loaded: apply "hide balances by default" and hide the splash.
  useEffect(() => {
    if (hydration === 'loading') return;
    if (hydrated) useUIStore.getState().setBalancesHidden(useSettingsStore.getState().hideBalancesByDefault);
    SplashScreen.hideAsync().catch(() => undefined);
  }, [hydration, hydrated]);

  // Daily on-device snapshots, only once real data is loaded (never snapshot an empty pre-load state).
  useEffect(() => {
    if (!hydrated) return;
    cleanSharedExportCache();
    return startAutoBackup();
  }, [hydrated]);

  // Subscription and loan reminders (local notifications) + routing notification taps.
  useEffect(() => {
    if (!hydrated) return;
    return startReminders();
  }, [hydrated]);

  // Daily market exchange rates for foreign-currency subscriptions (estimates only).
  useEffect(() => {
    if (!hydrated) return;
    return startFxSync();
  }, [hydrated]);

  // Keep the native root background in sync with the theme (avoids white flashes).
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
  }, [colors.background]);

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.accent,
        background: colors.background,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
        notification: colors.expense,
      },
    };
  }, [isDark, colors]);

  if (hydration === 'loading') {
    return <View style={[styles.flex, { backgroundColor: colors.background }]} />;
  }

  const modal = {
    presentation: 'modal' as const,
    // Android: fade_from_bottom is the quick native open (decelerating, ~210 ms to visible);
    // slide_from_bottom uses the slower 400 ms system default.
    animation: Platform.OS === 'android' ? ('fade_from_bottom' as const) : ('default' as const),
    contentStyle: { backgroundColor: colors.background },
  };
  // Routes drawn as a bottom sheet over the current screen (RouteSheet animates them).
  const routeSheet = {
    presentation: 'transparentModal' as const,
    animation: 'none' as const,
    contentStyle: { backgroundColor: colors.transparent },
  };

  return (
    <GestureHandlerRootView style={[styles.flex, { backgroundColor: colors.background }]}>
      <ThemeProvider value={navTheme}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <AppLockGate key={hydration}>
          {hydration === 'failed' ? (
            <StorageRecovery />
          ) : (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.background },
              }}
            >
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="transaction/new" options={routeSheet} />
              <Stack.Screen name="transaction/[id]" options={routeSheet} />
              <Stack.Screen name="card/new" options={modal} />
              <Stack.Screen name="card/[id]" />
              <Stack.Screen name="card/edit" options={modal} />
              <Stack.Screen name="card/balance" options={modal} />
              <Stack.Screen name="card/pocket" options={modal} />
              <Stack.Screen name="categories" />
              <Stack.Screen name="settings/index" />
              <Stack.Screen name="settings/preferences" />
              <Stack.Screen name="settings/money" />
              <Stack.Screen name="settings/rates" />
              <Stack.Screen name="settings/reminders" />
              <Stack.Screen name="settings/privacy" />
              <Stack.Screen name="settings/data" />
              <Stack.Screen name="settings/about" />
              <Stack.Screen name="cards" />
              <Stack.Screen name="subscriptions" />
              <Stack.Screen name="subscription/new" options={modal} />
              <Stack.Screen name="subscription/edit" options={modal} />
              <Stack.Screen name="subscription/pay" options={modal} />
              <Stack.Screen name="subscription/[id]" />
              <Stack.Screen name="loans" />
              <Stack.Screen name="loan/new" options={modal} />
              <Stack.Screen name="loan/edit" options={modal} />
              <Stack.Screen name="loan/repay" options={modal} />
              <Stack.Screen name="loan/[id]" />
            </Stack>
          )}
          {hydration === 'failed' ? null : <TransactionDetailsHost />}
        </AppLockGate>
        <ToastHost />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
