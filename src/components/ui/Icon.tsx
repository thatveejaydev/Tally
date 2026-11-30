import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';
import type { StyleProp, TextStyle } from 'react-native';

export type IconName = ComponentProps<typeof Ionicons>['name'];
type MaterialIconName = ComponentProps<typeof MaterialIcons>['name'];
/** Ionicons by default; `material:<name>` for the few glyphs Ionicons lacks (e.g. a bolder pencil). */
export type AppIconName = IconName | `material:${MaterialIconName}`;

const glyphs = Ionicons.glyphMap as Record<string, number>;

export function isIconName(name: string): name is IconName {
  return Object.prototype.hasOwnProperty.call(glyphs, name);
}

/** Resolves a stored icon string to a valid Ionicons name (falls back safely). */
export function toIconName(name: string, fallback: IconName = 'ellipse'): IconName {
  return isIconName(name) ? name : fallback;
}

interface Props {
  name: IconName | string;
  size?: number;
  color: string;
  style?: StyleProp<TextStyle>;
}

/** The single icon component used app-wide (Ionicons, plus `material:` names). */
export function Icon({ name, size = 22, color, style }: Props) {
  if (name.startsWith('material:')) {
    return (
      <MaterialIcons
        name={name.slice('material:'.length) as MaterialIconName}
        size={size}
        color={color}
        style={style}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
    );
  }
  return (
    <Ionicons
      name={toIconName(name)}
      size={size}
      color={color}
      style={style}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
