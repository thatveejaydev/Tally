import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Provider } from '../../constants/providers';

interface Props {
  provider: Provider;
  /**
   * The card's name, shown as typed in the brand's wordmark weight. When it is just the
   * provider's name and a logo image exists, the logo is shown instead.
   */
  text?: string;
  color: string;
  /** Logo height in pt. */
  height: number;
  maxWidth: number;
}

/**
 * Renders the provider's logo image if one was registered, otherwise a styled
 * text wordmark. Falls back to the wordmark if the image fails to load.
 */
export function ProviderLogo({ provider, text, color, height, maxWidth }: Props) {
  const [failed, setFailed] = useState(false);
  const trimmed = text?.trim() ?? '';
  const isBrandName = trimmed === '' || trimmed.toLowerCase() === provider.displayName.toLowerCase();

  if (provider.logo !== undefined && !failed && isBrandName) {
    return (
      <Image
        source={provider.logo}
        onError={() => setFailed(true)}
        resizeMode="contain"
        style={{ height, width: maxWidth, alignSelf: 'flex-start' }}
        accessibilityIgnoresInvertColors
        accessibilityLabel={provider.displayName}
      />
    );
  }

  const w = provider.wordmark ?? {};
  // Shown exactly as the user typed it (no brand casing), falling back to the provider name.
  const label = trimmed || provider.displayName;

  return (
    <View style={[styles.wrap, { maxWidth, height }]}>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        maxFontSizeMultiplier={1}
        style={{
          color,
          fontSize: height * 0.78,
          lineHeight: height,
          fontWeight: w.weight ?? '800',
          fontStyle: w.italic ? 'italic' : 'normal',
          letterSpacing: w.letterSpacing ?? 0,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { justifyContent: 'center' } });
