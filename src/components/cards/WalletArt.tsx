/**
 * Leather wallet artwork for Cash accounts, drawn in the same 320×202 design
 * space as bank cards and filling it completely, so it matches card size.
 *
 * Layers (back → front): leather body, grain, border stitching, strap closure
 * coming in from the right edge (shadow + stitching), sheen + edge vignette, brass snap.
 * Colors are fixed "leather" art colors (brand-style exception).
 */
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { CARD_H, CARD_W } from './CardArt';

const LEATHER = {
  light: '#A2643B',
  mid: '#8A4F2C',
  dark: '#5C3219',
  strapLight: '#A4663D',
  strapDark: '#7A4424',
  stitch: '#E2C08F',
  grain: '#2A170C',
};

/** Card corner radius in design space (matches bank cards). */
const R = 20;

/** Strap: enters from the right edge, rounded tip on the left at x = 196. */
const STRAP_TOP = 70;
const STRAP_BOTTOM = 124;
const STRAP_MID = (STRAP_TOP + STRAP_BOTTOM) / 2;
const STRAP = `M222 ${STRAP_TOP}L${CARD_W} ${STRAP_TOP}L${CARD_W} ${STRAP_BOTTOM}L222 ${STRAP_BOTTOM}Q196 ${STRAP_BOTTOM} 196 ${STRAP_MID}Q196 ${STRAP_TOP} 222 ${STRAP_TOP}Z`;
const STRAP_STITCH = `M${CARD_W} ${STRAP_TOP + 7}L223 ${STRAP_TOP + 7}Q203 ${STRAP_TOP + 7} 203 ${STRAP_MID}Q203 ${STRAP_BOTTOM - 7} 223 ${STRAP_BOTTOM - 7}L${CARD_W} ${STRAP_BOTTOM - 7}`;
const SNAP = { x: 224, y: STRAP_MID, r: 10 };

const GRAIN = (() => {
  let s = 7;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // Pre-merged into 3 paths by opacity instead of 160 circles (each SVG element is a native view).
  const buckets = [
    { opacity: 0.07, d: '' },
    { opacity: 0.11, d: '' },
    { opacity: 0.15, d: '' },
  ];
  for (let i = 0; i < 160; i++) {
    const x = 6 + rnd() * (CARD_W - 12);
    const y = 6 + rnd() * (CARD_H - 12);
    const r = 0.5 + rnd() * 1.2;
    const o = 0.05 + rnd() * 0.12;
    const b = buckets[o < 0.09 ? 0 : o < 0.13 ? 1 : 2]!;
    b.d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
  }
  return buckets;
})();

/** `lite` (small previews) skips the grain, sheen and vignette, which are invisible at that size. */
export const WalletArt = memo(function WalletArt({ lite = false }: { lite?: boolean }) {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${CARD_W} ${CARD_H}`} preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      <Defs>
        <LinearGradient id="leather" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={LEATHER.light} />
          <Stop offset="0.55" stopColor={LEATHER.mid} />
          <Stop offset="1" stopColor={LEATHER.dark} />
        </LinearGradient>
        <LinearGradient id="strap" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={LEATHER.strapLight} />
          <Stop offset="1" stopColor={LEATHER.strapDark} />
        </LinearGradient>
        <LinearGradient id="snap" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#EEDCA6" />
          <Stop offset="0.5" stopColor="#B08D45" />
          <Stop offset="1" stopColor="#6E5222" />
        </LinearGradient>
        <LinearGradient id="wSheen" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.12} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.14} />
        </LinearGradient>
        <RadialGradient id="wVignette" cx="0.5" cy="0.5" r="0.75">
          <Stop offset="0.6" stopColor="#000000" stopOpacity={0} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0.28} />
        </RadialGradient>
      </Defs>

      {/* Leather body: the full card outline */}
      <Rect x={0} y={0} width={CARD_W} height={CARD_H} rx={R} fill="url(#leather)" />
      {lite ? null : GRAIN.map((g, i) => <Path key={i} d={g.d} fill={LEATHER.grain} opacity={g.opacity} />)}

      {/* Border stitching */}
      <Rect
        x={8}
        y={8}
        width={CARD_W - 16}
        height={CARD_H - 16}
        rx={14}
        fill="none"
        stroke={LEATHER.stitch}
        strokeWidth={1.3}
        strokeDasharray="6 4"
        opacity={0.7}
      />

      {/* Strap closure from the right edge */}
      <Path d={STRAP} transform="translate(0 3)" fill="#000000" opacity={0.28} />
      <Path d={STRAP} fill="url(#strap)" />
      <Path d={STRAP_STITCH} fill="none" stroke={LEATHER.stitch} strokeWidth={1.3} strokeDasharray="6 4" opacity={0.75} />

      {lite ? null : <Rect x={0} y={0} width={CARD_W} height={CARD_H} rx={R} fill="url(#wSheen)" />}
      {lite ? null : <Rect x={0} y={0} width={CARD_W} height={CARD_H} rx={R} fill="url(#wVignette)" />}

      {/* Brass snap */}
      <Circle cx={SNAP.x} cy={SNAP.y + 2.5} r={SNAP.r + 1.5} fill="#000000" opacity={0.3} />
      <Circle cx={SNAP.x} cy={SNAP.y} r={SNAP.r} fill="url(#snap)" />
      <Circle cx={SNAP.x} cy={SNAP.y} r={SNAP.r * 0.6} fill="none" stroke="#5E4419" strokeWidth={0.8} opacity={0.6} />
      <Circle cx={SNAP.x - SNAP.r * 0.3} cy={SNAP.y - SNAP.r * 0.3} r={SNAP.r * 0.22} fill="#FFFFFF" opacity={0.4} />
    </Svg>
  );
});
