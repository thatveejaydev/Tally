/**
 * SVG decorations for card faces. Everything is drawn in a fixed 320×202 design
 * space (ISO card ratio ≈ 1.586:1) and scaled to the rendered size.
 *
 * Colors here are derived from the provider's brand colors (passed in), plus
 * neutral white/black overlays — no theme tokens are involved because card art
 * is brand-styled and must look the same in light and dark mode.
 */
import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { CardPattern } from '../../constants/providers';

export const CARD_W = 320;
export const CARD_H = 202;
export const CARD_RATIO = CARD_W / CARD_H;

const WHITE = '#FFFFFF';
const BLACK = '#000000';

/** Deterministic pseudo-random generator so "noise" is stable between renders. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** SVG path data for a circle, so many dots can share one native path node. */
function dot(cx: number, cy: number, r: number): string {
  return `M${(cx - r).toFixed(1)} ${cy.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(2 * r).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-2 * r).toFixed(2)} 0`;
}

/**
 * Film-grain noise, pre-merged into 4 paths (light/dark × faint/strong) instead of
 * 90 separate circles. Each SVG element is a native view, so this keeps cards cheap.
 */
const NOISE = (() => {
  const rnd = seeded(42);
  const buckets = [
    { light: true, opacity: 0.06, d: '' },
    { light: true, opacity: 0.1, d: '' },
    { light: false, opacity: 0.06, d: '' },
    { light: false, opacity: 0.1, d: '' },
  ];
  for (let i = 0; i < 90; i++) {
    const x = rnd() * CARD_W;
    const y = rnd() * CARD_H;
    const r = 0.4 + rnd() * 0.9;
    const strong = 0.04 + rnd() * 0.08 > 0.08;
    const light = rnd() > 0.5;
    buckets[(light ? 0 : 2) + (strong ? 1 : 0)]!.d += dot(x, y, r);
  }
  return buckets;
})();

/** Dot-grid pattern: one path per column (opacity fades in from the left). */
const GRID_COLUMNS = (() => {
  const cols: { opacity: number; d: string }[] = [];
  for (let x = 170; x <= 316; x += 12) {
    let d = '';
    for (let y = 10; y <= 196; y += 12) d += dot(x, y, 1.1);
    cols.push({ opacity: 0.12 * ((x - 160) / 160), d });
  }
  return cols;
})();

/** Pointy-top hexagon outline centred on (cx, cy). */
function hex(cx: number, cy: number, r: number): string {
  let d = '';
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 180) * (60 * k - 90);
    d += `${k ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}

/**
 * Honeycomb pattern: a hex grid anchored to the right edge, one path per column so it
 * fades out toward the middle of the card.
 */
const HEX_R = 20;
const HEX_W = Math.sqrt(3) * HEX_R;
const hexCenter = (col: number, row: number) => ({ x: 320 - col * HEX_W - (row % 2 ? HEX_W / 2 : 0), y: row * 30 });
const HEX_COLUMNS = (() => {
  const cols: { opacity: number; d: string }[] = [];
  for (let c = 0; c < 6; c++) {
    let d = '';
    for (let row = 0; row < 8; row++) {
      const { x, y } = hexCenter(c, row);
      d += hex(x, y, HEX_R);
    }
    cols.push({ opacity: 0.09 - c * 0.014, d });
  }
  return cols;
})();
const HEX_ACCENT_FILL = (() => {
  const { x, y } = hexCenter(1, 2);
  return hex(x, y, HEX_R - 3);
})();
const HEX_ACCENT_RING = (() => {
  const { x, y } = hexCenter(0, 5);
  return hex(x, y, HEX_R - 3);
})();

interface PatternProps {
  pattern: CardPattern;
  /** Brand accent used for highlights. */
  accent: string;
  /** Text color, tells us whether the card is light or dark. */
  ink: string;
}

function PatternShapes({ pattern, accent, ink }: PatternProps) {
  const lightCard = ink.toLowerCase() !== WHITE.toLowerCase();
  const hi = lightCard ? BLACK : WHITE;
  switch (pattern) {
    case 'circles':
      return (
        <G>
          <Circle cx={285} cy={190} r={120} fill={hi} opacity={0.07} />
          <Circle cx={300} cy={40} r={70} fill={accent} opacity={0.18} />
          <Circle cx={230} cy={210} r={60} fill={hi} opacity={0.06} />
        </G>
      );
    case 'waves':
      return (
        <G>
          <Path d="M0 150 C 80 110, 160 190, 320 120 L320 202 L0 202 Z" fill={hi} opacity={0.08} />
          <Path d="M0 175 C 100 140, 200 210, 320 160 L320 202 L0 202 Z" fill={accent} opacity={0.2} />
          <Path d="M0 60 C 90 20, 200 100, 320 40" stroke={hi} strokeWidth={1.2} opacity={0.12} fill="none" />
        </G>
      );
    case 'diagonal':
      return (
        <G>
          <Path d="M180 0 L260 0 L120 202 L40 202 Z" fill={hi} opacity={0.06} />
          <Path d="M270 0 L300 0 L160 202 L130 202 Z" fill={hi} opacity={0.05} />
          <Path d="M320 120 L320 202 L250 202 Z" fill={accent} opacity={0.35} />
        </G>
      );
    case 'rings':
      return (
        <G fill="none" stroke={hi}>
          <Circle cx={300} cy={30} r={60} strokeWidth={1.2} opacity={0.14} />
          <Circle cx={300} cy={30} r={95} strokeWidth={1.2} opacity={0.1} />
          <Circle cx={300} cy={30} r={130} strokeWidth={1.2} opacity={0.07} />
          <Circle cx={300} cy={30} r={165} strokeWidth={1.2} opacity={0.05} />
          <Circle cx={300} cy={30} r={28} fill={accent} stroke="none" opacity={0.25} />
        </G>
      );
    case 'grid':
      return (
        <G>
          {GRID_COLUMNS.map((c, i) => (
            <Path key={i} d={c.d} fill={hi} opacity={c.opacity} />
          ))}
        </G>
      );
    case 'arcs':
      return (
        <G fill="none">
          {/* Concentric arcs (center 330,330) whose ends lie outside the card, so they sweep off the edges. */}
          <Path d="M-37 230 A 380 380 0 0 1 182 -20" stroke={accent} strokeWidth={14} opacity={0.35} />
          <Path d="M-6 230 A 350 350 0 0 1 229 -5" stroke={hi} strokeWidth={1.5} opacity={0.14} />
          <Circle cx={290} cy={180} r={80} fill={hi} opacity={0.05} />
        </G>
      );
    case 'honeycomb':
      return (
        <G>
          {HEX_COLUMNS.map((c, i) => (
            <Path key={i} d={c.d} fill="none" stroke={hi} strokeWidth={0.8} opacity={c.opacity} />
          ))}
          <Path d={HEX_ACCENT_FILL} fill={accent} opacity={0.22} />
          <Path d={HEX_ACCENT_RING} fill="none" stroke={accent} strokeWidth={1.2} opacity={0.3} />
        </G>
      );
    case 'facets':
      // Shards share edges (no overlap) so opacities stay even; all outer vertices sit on the card edge.
      return (
        <G>
          <Path d="M170 0L230 0L260 110Z" fill={hi} opacity={0.05} />
          <Path d="M230 0L320 0L260 110Z" fill={hi} opacity={0.09} />
          <Path d="M320 0L320 90L260 110Z" fill={hi} opacity={0.03} />
          <Path d="M260 110L320 90L320 202Z" fill={accent} opacity={0.28} />
          <Path d="M260 110L320 202L200 202Z" fill={hi} opacity={0.07} />
          <Path d="M170 0L260 110L200 202Z" fill={hi} opacity={0.04} />
          <Line x1={170} y1={0} x2={200} y2={202} stroke={hi} strokeWidth={1} opacity={0.12} />
        </G>
      );
    case 'none':
    default:
      return null;
  }
}

/**
 * Pattern + film noise + glossy sheen, absolutely filling the card.
 * `lite` (small previews) draws the pattern only; grain and sheen are invisible at that size.
 */
export const CardArt = memo(function CardArt({ pattern, accent, ink, lite = false }: PatternProps & { lite?: boolean }) {
  return (
    <Svg
      style={StyleSheet.absoluteFill}
      viewBox={`0 0 ${CARD_W} ${CARD_H}`}
      preserveAspectRatio="xMidYMid slice"
      pointerEvents="none"
    >
      {lite ? null : (
        <Defs>
          <LinearGradient id="sheen" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={WHITE} stopOpacity={0.22} />
            <Stop offset="0.45" stopColor={WHITE} stopOpacity={0.04} />
            <Stop offset="1" stopColor={BLACK} stopOpacity={0.12} />
          </LinearGradient>
        </Defs>
      )}
      <PatternShapes pattern={pattern} accent={accent} ink={ink} />
      {lite
        ? null
        : NOISE.map((n, i) => <Path key={i} d={n.d} fill={n.light ? WHITE : BLACK} opacity={n.opacity} />)}
      {lite ? null : <Rect x={0} y={0} width={CARD_W} height={CARD_H} fill="url(#sheen)" />}
    </Svg>
  );
});

/** Gold EMV chip. */
export const EmvChip = memo(function EmvChip({ width }: { width: number }) {
  const h = width * 0.76;
  return (
    <Svg width={width} height={h} viewBox="0 0 50 38">
      <Defs>
        <LinearGradient id="chipGold" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#F5DFA0" />
          <Stop offset="0.5" stopColor="#D4AF5A" />
          <Stop offset="1" stopColor="#A9833A" />
        </LinearGradient>
      </Defs>
      <Rect x={0.5} y={0.5} width={49} height={37} rx={7} fill="url(#chipGold)" stroke="#8C6A2A" strokeWidth={0.8} />
      <G stroke="#8C6A2A" strokeWidth={0.9} opacity={0.8}>
        <Line x1={0} y1={13} x2={17} y2={13} />
        <Line x1={0} y1={25} x2={17} y2={25} />
        <Line x1={33} y1={13} x2={50} y2={13} />
        <Line x1={33} y1={25} x2={50} y2={25} />
        <Line x1={17} y1={0} x2={17} y2={38} />
        <Line x1={33} y1={0} x2={33} y2={38} />
        <Rect x={17} y={10} width={16} height={18} rx={3} fill="none" />
      </G>
    </Svg>
  );
});

/** Contactless "waves" glyph. */
export const Contactless = memo(function Contactless({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinecap="round">
      <Path d="M8.5 8.5a5 5 0 0 1 0 7" opacity={0.9} />
      <Path d="M12 6a8.5 8.5 0 0 1 0 12" opacity={0.75} />
      <Path d="M15.5 3.5a12 12 0 0 1 0 17" opacity={0.6} />
    </Svg>
  );
});
