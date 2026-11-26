import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { buildColors, type ThemeColors } from '../constants/theme';
import { useSettingsStore } from '../store/settingsStore';

export interface AppTheme {
  colors: ThemeColors;
  isDark: boolean;
}

/** Resolves Light / Dark / System into concrete color tokens. Updates instantly. */
export function useTheme(): AppTheme {
  const system = useColorScheme();
  const mode = useSettingsStore((s) => s.themeMode);
  const isDark = mode === 'system' ? system === 'dark' : mode === 'dark';
  return useMemo(() => ({ colors: buildColors(isDark), isDark }), [isDark]);
}
