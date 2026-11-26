/**
 * Leather wallet artwork for Cash accounts, drawn in the same 320×202 design
 * space as bank cards so it sits naturally in the card stack.
 *
 * Layers (back → front): peeking peso bills, leather body, texture, stitching,
 * flap with fold shadow + snap button.
 * Colors are fixed "leather / banknote" art colors (brand-style exception).
 */
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { CARD_H, CARD_W } from './CardArt';

const LEATHER = {
  light: '#8A5634',
  mid: '#6B4226',
  dark: '#3F2414',
  flapLight: '#7A4A2B',
  flapDark: '#4E2D19',
  stitch: '#D9B98A',
  grain: '#2A170C',
};

const BILL_BLUE = { a: '#7FB0D9', b: '#4C82B3', ink: '#24527C' }; // ₱1000
const BILL_GOLD = { a: '#F1D27A', b: '#D3A83F', ink: '#8C6A1A' }; // ₱500

/** Body starts a little below the top so bills can peek out. */
export const WALLET_BODY_TOP = 26;
export const WALLET_FLAP_BOTTOM = 92;

const GRAIN = (() => {
  let s = 7;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // Pre-merged into 3 paths by opacity instead of 140 circles (each SVG element is a native view).
  const buckets = [
    { opacity: 0.07, d: '' },
    { opacity: 0.11, d: '' },
    { opacity: 0.15, d: '' },
  ];
  for (let i = 0; i < 140; i++) {
    const x = 6 + rnd() * (CARD_W - 12);
    const y = WALLET_BODY_TOP + 4 + rnd() * (CARD_H - WALLET_BODY_TOP - 8);
    const r = 0.5 + rnd() * 1.2;
    const o = 0.05 + rnd() * 0.12;
    const b = buckets[o < 0.09 ? 0 : o < 0.13 ? 1 : 2]!;
    b.d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
  }
  return buckets;
})();

function Bill({ x, y, rotate, colors }: { x: number; y: number; rotate: number; colors: typeof BILL_BLUE }) {
  return (
    <G transform={`rotate(${rotate} ${x + 80} ${y + 30})`}>
      <Rect x={x} y={y} width={160} height={66} rx={4} fill={colors.a} />
      <Rect x={x + 5} y={y + 5} width={150} height={56} rx={3} fill="none" stroke={colors.b} strokeWidth={1.4} />
      <Circle cx={x + 30} cy={y + 24} r={12} fill={colors.b} opacity={0.55} />
      <SvgText x={x + 30} y={y + 29} fontSize={13} fontWeight="bold" fill={colors.ink} textAnchor="middle">
        ₱
      </SvgText>
      <Rect x={x + 60} y={y + 14} width={70} height={4} rx={2} fill={colors.ink} opacity={0.35} />
      <Rect x={x + 60} y={y + 22} width={50} height={3} rx={1.5} fill={colors.ink} opacity={0.25} />
    </G>
  );
}

/** `lite` (small previews) skips the leather grain and sheen, which are invisible at that size. */
export const WalletArt = memo(function WalletArt({ lite = false }: { lite?: boolean }) {
  const bodyH = CARD_H - WALLET_BODY_TOP;
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox={`0 0 ${CARD_W} ${CARD_H}`} preserveAspectRatio="xMidYMid slice" pointerEvents="none">
      <Defs>
        <LinearGradient id="leather" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={LEATHER.light} />
          <Stop offset="0.55" stopColor={LEATHER.mid} />
          <Stop offset="1" stopColor={LEATHER.dark} />
        </LinearGradient>
        <LinearGradient id="flap" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={LEATHER.flapLight} />
          <Stop offset="1" stopColor={LEATHER.flapDark} />
        </LinearGradient>
        <LinearGradient id="foldShadow" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#000000" stopOpacity={0.35} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="snap" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#F4E3B5" />
          <Stop offset="0.5" stopColor="#C8A45A" />
          <Stop offset="1" stopColor="#8A6A2C" />
        </LinearGradient>
        <LinearGradient id="wSheen" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.14} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>

      {/* Peeking bills */}
      <Bill x={34} y={6} rotate={-5} colors={BILL_GOLD} />
      <Bill x={70} y={2} rotate={3} colors={BILL_BLUE} />

      {/* Leather body */}
      <Rect x={0} y={WALLET_BODY_TOP} width={CARD_W} height={bodyH} rx={20} fill="url(#leather)" />
      {lite ? null : GRAIN.map((g, i) => <Path key={i} d={g.d} fill={LEATHER.grain} opacity={g.opacity} />)}
      {lite ? null : <Rect x={0} y={WALLET_BODY_TOP} width={CARD_W} height={bodyH} rx={20} fill="url(#wSheen)" />}

      {/* Body stitching */}
      <Rect
        x={8}
        y={WALLET_BODY_TOP + 8}
        width={CARD_W - 16}
        height={bodyH - 16}
        rx={14}
        fill="none"
        stroke={LEATHER.stitch}
        strokeWidth={1.4}
        strokeDasharray="6 4"
        opacity={0.75}
      />

      {/* Flap + fold line */}
      <Path
        d={`M0 ${WALLET_BODY_TOP + 20} Q0 ${WALLET_BODY_TOP} 20 ${WALLET_BODY_TOP} L${CARD_W - 20} ${WALLET_BODY_TOP} Q${CARD_W} ${WALLET_BODY_TOP} ${CARD_W} ${WALLET_BODY_TOP + 20} L${CARD_W} ${WALLET_FLAP_BOTTOM} L0 ${WALLET_FLAP_BOTTOM} Z`}
        fill="url(#flap)"
      />
      <Rect x={0} y={WALLET_FLAP_BOTTOM} width={CARD_W} height={12} fill="url(#foldShadow)" />
      <Line x1={0} y1={WALLET_FLAP_BOTTOM} x2={CARD_W} y2={WALLET_FLAP_BOTTOM} stroke="#000000" strokeWidth={1} opacity={0.35} />
      <Line x1={0} y1={WALLET_FLAP_BOTTOM - 1.5} x2={CARD_W} y2={WALLET_FLAP_BOTTOM - 1.5} stroke="#FFFFFF" strokeWidth={0.6} opacity={0.15} />
      <Path
        d={`M10 ${WALLET_FLAP_BOTTOM - 8} L10 ${WALLET_BODY_TOP + 22} Q10 ${WALLET_BODY_TOP + 8} 24 ${WALLET_BODY_TOP + 8} L${CARD_W - 24} ${WALLET_BODY_TOP + 8} Q${CARD_W - 10} ${WALLET_BODY_TOP + 8} ${CARD_W - 10} ${WALLET_BODY_TOP + 22} L${CARD_W - 10} ${WALLET_FLAP_BOTTOM - 8}`}
        fill="none"
        stroke={LEATHER.stitch}
        strokeWidth={1.3}
        strokeDasharray="6 4"
        opacity={0.7}
      />

      {/* Snap button */}
      <Circle cx={CARD_W - 34} cy={WALLET_FLAP_BOTTOM - 4} r={11} fill="#000000" opacity={0.25} />
      <Circle cx={CARD_W - 34} cy={WALLET_FLAP_BOTTOM - 6} r={10} fill="url(#snap)" />
      <Circle cx={CARD_W - 34} cy={WALLET_FLAP_BOTTOM - 6} r={5} fill="none" stroke="#8A6A2C" strokeWidth={1} opacity={0.7} />
    </Svg>
  );
});
