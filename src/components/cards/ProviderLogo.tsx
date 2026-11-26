import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Provider } from '../../constants/providers';

interface Props {
  provider: Provider;
  /** Overrides the wordmark text (used by Custom providers). */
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

  if (provider.logo !== undefined && !failed && text === undefined) {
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
  let label = text ?? w.text ?? provider.displayName;
  if (w.uppercase) label = label.toUpperCase();
  if (w.lowercase) label = label.toLowerCase();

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
