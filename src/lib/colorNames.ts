/**
 * Human-readable color names for category and custom card swatches, so screen readers
 * speak "Orange" or "Slate" instead of raw hex strings like "#F97316".
 * Pure module (no React Native imports) so it can be unit tested.
 */

export const CATEGORY_COLOR_NAMES: Readonly<Record<string, string>> = {
  '#F97316': 'Orange',
  '#EF4444': 'Red',
  '#EC4899': 'Pink',
  '#D946EF': 'Fuchsia',
  '#8B5CF6': 'Violet',
  '#6366F1': 'Indigo',
  '#3B82F6': 'Blue',
  '#0EA5E9': 'Sky blue',
  '#06B6D4': 'Cyan',
  '#14B8A6': 'Teal',
  '#10B981': 'Emerald',
  '#22C55E': 'Green',
  '#84CC16': 'Lime',
  '#EAB308': 'Yellow',
  '#F59E0B': 'Amber',
  '#A16207': 'Ochre',
  '#78716C': 'Stone',
  '#64748B': 'Slate',
};

export const CARD_GRADIENT_NAMES: Readonly<Record<string, string>> = {
  '#475569-#1E293B': 'Slate',
  '#2563EB-#1E3A8A': 'Blue',
  '#7C3AED-#4C1D95': 'Violet',
  '#DB2777-#831843': 'Pink',
  '#DC2626-#7F1D1D': 'Red',
  '#EA580C-#9A3412': 'Orange',
  '#CA8A04-#713F12': 'Amber',
  '#16A34A-#14532D': 'Green',
  '#0D9488-#134E4A': 'Teal',
  '#0891B2-#164E63': 'Cyan',
  '#111827-#000000': 'Charcoal',
  '#D4AF37-#8C6D1F': 'Gold',
};

/** Spoken name for a category swatch hex color. */
export function categoryColorName(hex: string): string {
  return CATEGORY_COLOR_NAMES[hex.trim().toUpperCase()] ?? 'Custom color';
}

/** Spoken name for a custom card gradient preset. */
export function cardGradientName(gradient: readonly [string, string]): string {
  const key = `${gradient[0].trim().toUpperCase()}-${gradient[1].trim().toUpperCase()}`;
  return CARD_GRADIENT_NAMES[key] ?? CATEGORY_COLOR_NAMES[gradient[0].trim().toUpperCase()] ?? 'Custom color';
}
