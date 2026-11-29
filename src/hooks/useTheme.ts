import { useColorScheme } from 'react-native';
import { buildColors, type ThemeColors } from '../constants/theme';
import { useSettingsStore } from '../store/settingsStore';

export interface AppTheme {
  colors: ThemeColors;
  isDark: boolean;
}

/** Built once: hundreds of components call useTheme, and the tokens only depend on light/dark. */
const LIGHT: AppTheme = { colors: buildColors(false), isDark: false };
const DARK: AppTheme = { colors: buildColors(true), isDark: true };

/** Resolves Light / Dark / System into concrete color tokens. Updates instantly. */
export function useTheme(): AppTheme {
  const system = useColorScheme();
  const mode = useSettingsStore((s) => s.themeMode);
  const isDark = mode === 'system' ? system === 'dark' : mode === 'dark';
  return isDark ? DARK : LIGHT;
}
