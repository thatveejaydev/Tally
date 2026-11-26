import { Easing, FadeIn, FadeInDown, FadeOut, LinearTransition } from 'react-native-reanimated';

/**
 * Motion tokens: fast, snappy, no bounce. Tune the app's animation feel here.
 */

/** Quick ease-out used by most timing animations. */
export const EASE_OUT = Easing.out(Easing.cubic);

export const DURATION = {
  pressIn: 70,
  pressOut: 120,
  fast: 150,
  base: 180,
} as const;

/** Critically damped spring with no overshoot (card stack settle). */
export const SNAP_SPRING = {
  damping: 32,
  stiffness: 420,
  mass: 0.6,
  overshootClamping: true,
} as const;

/** Section/list entrance: short slide + fade, no spring. */
export function enterUp(delayMs = 0) {
  return FadeInDown.duration(DURATION.base).delay(delayMs).easing(EASE_OUT);
}

export const FADE_IN = FadeIn.duration(DURATION.fast);
export const FADE_OUT = FadeOut.duration(DURATION.fast - 30);

/** Layout reflow for lists (items added/removed/reordered). */
export const LAYOUT = LinearTransition.duration(DURATION.base).easing(EASE_OUT);
