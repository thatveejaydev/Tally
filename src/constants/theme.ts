/**
 * Design tokens. Every color used by a component must come from here
 * (bank card brand colors in providers.ts are the only exception).
 */

export interface AccentPreset {
  key: string;
  label: string;
  light: string;
  dark: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  { key: 'indigo', label: 'Indigo', light: '#4F46E5', dark: '#818CF8' },
  { key: 'blue', label: 'Blue', light: '#2563EB', dark: '#60A5FA' },
  { key: 'emerald', label: 'Emerald', light: '#059669', dark: '#34D399' },
  { key: 'violet', label: 'Violet', light: '#7C3AED', dark: '#A78BFA' },
  { key: 'rose', label: 'Rose', light: '#E11D48', dark: '#FB7185' },
  { key: 'amber', label: 'Amber', light: '#D97706', dark: '#FBBF24' },
  { key: 'teal', label: 'Teal', light: '#0D9488', dark: '#2DD4BF' },
];

export const DEFAULT_ACCENT = 'indigo';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceAlt: string;
  surfacePressed: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  border: string;
  separator: string;
  accent: string;
  accentContrast: string;
  accentSoft: string;
  income: string;
  incomeSoft: string;
  expense: string;
  expenseSoft: string;
  transfer: string;
  transferSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  overlay: string;
  scrim: string;
  shadow: string;
  tabBar: string;
  inputBackground: string;
  toastBackground: string;
  toastText: string;
  white: string;
  black: string;
  transparent: string;
}

/** Appends an alpha channel to a #RRGGBB color. */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  const base = hex.length === 9 ? hex.slice(0, 7) : hex;
  return `${base}${a}`;
}

const LIGHT_BASE = {
  background: '#F4F5F9',
  surface: '#FFFFFF',
  surfaceAlt: '#ECEEF4',
  surfacePressed: '#E3E6EE',
  text: '#0E1116',
  textMuted: '#5B6472',
  textSubtle: '#8A93A3',
  border: '#E1E4EC',
  separator: '#E8EAF0',
  income: '#0F9D58',
  expense: '#E5484D',
  transfer: '#2F6FEB',
  warning: '#B7791F',
  danger: '#DC2626',
  overlay: 'rgba(14,17,22,0.45)',
  scrim: 'rgba(0,0,0,0.25)',
  shadow: '#1B2233',
  tabBar: '#FFFFFF',
  inputBackground: '#F0F2F7',
  toastBackground: '#151922',
  toastText: '#FFFFFF',
} as const;

const DARK_BASE = {
  background: '#0A0B0F',
  surface: '#15171D',
  surfaceAlt: '#1D2028',
  surfacePressed: '#252935',
  text: '#F3F5F9',
  textMuted: '#A3ABBA',
  textSubtle: '#6E7686',
  border: '#272B35',
  separator: '#22262F',
  income: '#3DD68C',
  expense: '#FF6B6E',
  transfer: '#6EA0FF',
  warning: '#F5B544',
  danger: '#F87171',
  overlay: 'rgba(0,0,0,0.6)',
  scrim: 'rgba(0,0,0,0.45)',
  shadow: '#000000',
  tabBar: '#15171D',
  inputBackground: '#1D2028',
  toastBackground: '#F3F5F9',
  toastText: '#0E1116',
} as const;

export function buildColors(isDark: boolean, accentKey: string): ThemeColors {
  const base = isDark ? DARK_BASE : LIGHT_BASE;
  const preset = ACCENT_PRESETS.find((p) => p.key === accentKey) ?? ACCENT_PRESETS[0]!;
  const accent = isDark ? preset.dark : preset.light;
  return {
    ...base,
    accent,
    accentContrast: isDark ? '#0A0B0F' : '#FFFFFF',
    accentSoft: withAlpha(accent, isDark ? 0.18 : 0.12),
    incomeSoft: withAlpha(base.income, isDark ? 0.16 : 0.12),
    expenseSoft: withAlpha(base.expense, isDark ? 0.16 : 0.12),
    transferSoft: withAlpha(base.transfer, isDark ? 0.16 : 0.12),
    warningSoft: withAlpha(base.warning, isDark ? 0.16 : 0.14),
    dangerSoft: withAlpha(base.danger, isDark ? 0.16 : 0.12),
    white: '#FFFFFF',
    black: '#000000',
    transparent: 'transparent',
  };
}

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  pill: 999,
} as const;

export const typography = {
  hero: { fontSize: 36, fontWeight: '800', letterSpacing: -1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  heading: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3 },
  subheading: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 15, fontWeight: '400' },
  bodyStrong: { fontSize: 15, fontWeight: '600' },
  caption: { fontSize: 13, fontWeight: '500' },
  micro: { fontSize: 11, fontWeight: '600', letterSpacing: 0.4 },
} as const;

/** Minimum touch target (pt). */
export const HIT_TARGET = 44;

export function shadow(colors: ThemeColors, level: 1 | 2 | 3 = 1) {
  const map = {
    1: { opacity: 0.06, radius: 8, y: 2, elevation: 2 },
    2: { opacity: 0.12, radius: 16, y: 6, elevation: 6 },
    3: { opacity: 0.22, radius: 24, y: 12, elevation: 12 },
  } as const;
  const s = map[level];
  return {
    shadowColor: colors.shadow,
    shadowOpacity: s.opacity,
    shadowRadius: s.radius,
    shadowOffset: { width: 0, height: s.y },
    elevation: s.elevation,
  };
}
