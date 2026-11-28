import type { AccountKind } from '../types/models';
import { PROVIDER_LOGOS } from './providerLogos.generated';

/**
 * PROVIDER REGISTRY
 * -----------------
 * All brand colors live in this one file so they can be fine-tuned later.
 * ⚠️ Every color below is an APPROXIMATION of the brand's public identity,
 * picked by eye — not official brand-guideline values. Adjust freely.
 *
 * Logos: drop PNGs into `assets/providers/<id>.png` (e.g. `gcash.png`) and run
 * `npm run logos` (also runs automatically on `npm start`). Providers without
 * a logo file render a clean text wordmark instead.
 */

export type ProviderGroup = 'ewallet' | 'bank' | 'international' | 'cash' | 'custom';

export type CardPattern =
  | 'none'
  | 'circles' // large soft circles, bottom-right
  | 'waves' // flowing curves
  | 'diagonal' // diagonal light bands
  | 'rings' // concentric rings
  | 'grid' // subtle dot grid
  | 'arcs' // big arcs from the top-left
  | 'honeycomb' // hex grid fading in from the right, two accent cells
  | 'facets'; // low-poly faceted shards on the right, one accent shard

/** Type styling for the card name (the text itself is the account's nickname, as typed). */
export interface WordmarkStyle {
  weight?: '500' | '600' | '700' | '800' | '900';
  italic?: boolean;
  letterSpacing?: number;
}

export interface Provider {
  id: string;
  displayName: string;
  kind: AccountKind;
  group: ProviderGroup;
  colors: {
    /** Main brand color. */
    primary: string;
    /** Supporting/accent brand color (used for pattern highlights). */
    secondary: string;
    /** Foreground text color on the card. */
    text: string;
  };
  /** 2–3 gradient stops, top-left → bottom-right. */
  gradient: [string, string, ...string[]];
  pattern: CardPattern;
  wordmark?: WordmarkStyle;
  /** Show an EMV chip (bank-style cards). */
  chip: boolean;
  /** Local logo image (populated from assets/providers/<id>.png). */
  logo?: number;
  /** Search aliases. */
  keywords?: string[];
}

type ProviderDef = Omit<Provider, 'logo'>;

const DEFS: ProviderDef[] = [
  // ───────────── E-WALLETS ─────────────
  {
    id: 'gcash',
    displayName: 'GCash',
    kind: 'ewallet',
    group: 'ewallet',
    colors: { primary: '#007DFE', secondary: '#5FB2FF', text: '#FFFFFF' },
    gradient: ['#0A8BFF', '#0067E6', '#0047C2'],
    pattern: 'circles',
    wordmark: { weight: '800', letterSpacing: -0.5 },
    chip: false,
    keywords: ['globe', 'mynt'],
  },
  {
    id: 'maya',
    displayName: 'Maya',
    kind: 'ewallet',
    group: 'ewallet',
    colors: { primary: '#0B0B0D', secondary: '#00D26A', text: '#FFFFFF' },
    gradient: ['#1C1D22', '#0E0F12', '#050506'],
    pattern: 'honeycomb',
    wordmark: { weight: '800', letterSpacing: -0.5 },
    chip: false,
    keywords: ['paymaya'],
  },
  {
    id: 'gotyme',
    displayName: 'GoTyme',
    kind: 'bank',
    group: 'ewallet',
    colors: { primary: '#00B2B8', secondary: '#7CF3E7', text: '#FFFFFF' },
    gradient: ['#1BC6C2', '#00A3B4', '#007A93'],
    pattern: 'rings',
    wordmark: { weight: '800' },
    chip: true,
    keywords: ['gotyme bank', 'go tyme'],
  },
  {
    id: 'shopeepay',
    displayName: 'ShopeePay',
    kind: 'ewallet',
    group: 'ewallet',
    colors: { primary: '#EE4D2D', secondary: '#FF9A6B', text: '#FFFFFF' },
    gradient: ['#FF6A3D', '#EE4D2D', '#D73211'],
    pattern: 'circles',
    wordmark: { weight: '700' },
    chip: false,
    keywords: ['shopee', 'spaylater'],
  },
  {
    id: 'grabpay',
    displayName: 'GrabPay',
    kind: 'ewallet',
    group: 'ewallet',
    colors: { primary: '#00B14F', secondary: '#7EE2A8', text: '#FFFFFF' },
    gradient: ['#13C25E', '#00A346', '#007A35'],
    pattern: 'waves',
    wordmark: { weight: '800', letterSpacing: -0.3 },
    chip: false,
    keywords: ['grab'],
  },
  {
    id: 'paypal',
    displayName: 'PayPal',
    kind: 'ewallet',
    group: 'ewallet',
    colors: { primary: '#003087', secondary: '#009CDE', text: '#FFFFFF' },
    gradient: ['#0A46B5', '#003087', '#001C64'],
    pattern: 'diagonal',
    wordmark: { weight: '900', italic: true, letterSpacing: -0.5 },
    chip: false,
  },

  // ───────────── BANKS ─────────────
  {
    id: 'landbank',
    displayName: 'Landbank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#00843D', secondary: '#F6C200', text: '#FFFFFF' },
    gradient: ['#11A04F', '#00843D', '#005A28'],
    pattern: 'waves',
    wordmark: { weight: '800', letterSpacing: 1 },
    chip: true,
    keywords: ['lbp', 'land bank of the philippines'],
  },
  {
    id: 'bdo',
    displayName: 'BDO',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#0033A0', secondary: '#FDB913', text: '#FFFFFF' },
    gradient: ['#1446B8', '#0033A0', '#001E6B'],
    pattern: 'facets',
    wordmark: { weight: '900', letterSpacing: 1 },
    chip: true,
    keywords: ['banco de oro', 'bdo unibank'],
  },
  {
    id: 'bpi',
    displayName: 'BPI',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#B11116', secondary: '#E8B04B', text: '#FFFFFF' },
    gradient: ['#CC1C22', '#A50F14', '#6E080C'],
    pattern: 'diagonal',
    wordmark: { weight: '900', letterSpacing: 0.5 },
    chip: true,
    keywords: ['bank of the philippine islands'],
  },
  {
    id: 'metrobank',
    displayName: 'Metrobank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#0047BB', secondary: '#7FB2FF', text: '#FFFFFF' },
    gradient: ['#1A5FD1', '#0047BB', '#002B80'],
    pattern: 'rings',
    wordmark: { weight: '700', letterSpacing: 0.2 },
    chip: true,
    keywords: ['metropolitan bank', 'mbtc'],
  },
  {
    id: 'unionbank',
    displayName: 'UnionBank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#FF8000', secondary: '#FFC27A', text: '#FFFFFF' },
    gradient: ['#FF9A1F', '#F57C00', '#D65A00'],
    pattern: 'circles',
    wordmark: { weight: '800' },
    chip: true,
    keywords: ['ubp', 'union bank'],
  },
  {
    id: 'securitybank',
    displayName: 'Security Bank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#003B71', secondary: '#7AC143', text: '#FFFFFF' },
    gradient: ['#0B4E8C', '#003B71', '#00244A'],
    pattern: 'waves',
    wordmark: { weight: '700' },
    chip: true,
    keywords: ['secbank', 'sb'],
  },
  {
    id: 'rcbc',
    displayName: 'RCBC',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#0055A5', secondary: '#5DC1F1', text: '#FFFFFF' },
    gradient: ['#1269BC', '#0055A5', '#00336B'],
    pattern: 'grid',
    wordmark: { weight: '900', letterSpacing: 1.5 },
    chip: true,
    keywords: ['rizal commercial banking', 'diskartech'],
  },
  {
    id: 'pnb',
    displayName: 'PNB',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#002D72', secondary: '#E31837', text: '#FFFFFF' },
    gradient: ['#0A3D8C', '#002D72', '#001A45'],
    pattern: 'diagonal',
    wordmark: { weight: '900', letterSpacing: 1.5 },
    chip: true,
    keywords: ['philippine national bank'],
  },
  {
    id: 'chinabank',
    displayName: 'China Bank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#C8102E', secondary: '#F5C26B', text: '#FFFFFF' },
    gradient: ['#DB2440', '#B80E2A', '#7D071B'],
    pattern: 'rings',
    wordmark: { weight: '800' },
    chip: true,
    keywords: ['chinabank', 'china banking corporation'],
  },
  {
    id: 'maribank',
    displayName: 'MariBank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#FF5B24', secondary: '#FFB08A', text: '#FFFFFF' },
    gradient: ['#FF7A3D', '#FF5B24', '#E23E0B'],
    pattern: 'rings',
    wordmark: { weight: '800' },
    chip: true,
    keywords: ['mari', 'sea'],
  },
  {
    id: 'seabank',
    displayName: 'SeaBank',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#FF6600', secondary: '#FFC199', text: '#FFFFFF' },
    gradient: ['#FF8126', '#FF6600', '#DB4C00'],
    pattern: 'waves',
    wordmark: { weight: '800' },
    chip: true,
    keywords: ['sea bank'],
  },
  {
    id: 'cimb',
    displayName: 'CIMB',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#C4161C', secondary: '#FF6B6B', text: '#FFFFFF' },
    gradient: ['#E0262D', '#C4161C', '#5C0A0D'],
    pattern: 'diagonal',
    wordmark: { weight: '900', letterSpacing: 2 },
    chip: true,
    keywords: ['cimb bank'],
  },
  {
    id: 'tonik',
    displayName: 'Tonik',
    kind: 'bank',
    group: 'bank',
    colors: { primary: '#6B2BD9', secondary: '#FF4FB8', text: '#FFFFFF' },
    gradient: ['#8A3FFC', '#6B2BD9', '#C2268E'],
    pattern: 'circles',
    wordmark: { weight: '900', letterSpacing: -0.5 },
    chip: true,
    keywords: ['tonik bank'],
  },

  // ───────────── INTERNATIONAL ─────────────
  {
    id: 'wise',
    displayName: 'Wise',
    kind: 'bank',
    group: 'international',
    colors: { primary: '#9FE870', secondary: '#163300', text: '#163300' },
    gradient: ['#B4F08C', '#9FE870', '#7FD24A'],
    pattern: 'grid',
    wordmark: { weight: '900', letterSpacing: -0.5 },
    chip: true,
    keywords: ['transferwise'],
  },

  // ───────────── CASH (rendered as a wallet, see WalletCard) ─────────────
  {
    id: 'cash',
    displayName: 'Cash',
    kind: 'cash',
    group: 'cash',
    colors: { primary: '#6B4226', secondary: '#C9A36B', text: '#F7E9D3' },
    gradient: ['#7A4B2C', '#5E3720', '#432616'],
    pattern: 'none',
    wordmark: { weight: '700' },
    chip: false,
    keywords: ['wallet', 'pera', 'coins'],
  },

  // ───────────── CUSTOM (colors come from the account itself) ─────────────
  {
    id: 'custom',
    displayName: 'Custom',
    kind: 'bank',
    group: 'custom',
    colors: { primary: '#334155', secondary: '#94A3B8', text: '#FFFFFF' },
    gradient: ['#475569', '#334155', '#1E293B'],
    pattern: 'rings',
    wordmark: { weight: '800' },
    chip: true,
  },
];

export const PROVIDERS: Provider[] = DEFS.map((d) => {
  const logo = PROVIDER_LOGOS[d.id];
  return logo !== undefined ? { ...d, logo } : d;
});

const BY_ID = new Map(PROVIDERS.map((p) => [p.id, p]));

export const CUSTOM_PROVIDER_ID = 'custom';
export const CASH_PROVIDER_ID = 'cash';

/** Returns the provider, falling back to the Custom provider for unknown ids (never throws). */
export function getProvider(id: string): Provider {
  return BY_ID.get(id) ?? BY_ID.get(CUSTOM_PROVIDER_ID)!;
}

export const PROVIDER_GROUPS: { key: ProviderGroup; title: string }[] = [
  { key: 'ewallet', title: 'E-Wallets' },
  { key: 'bank', title: 'Banks' },
  { key: 'international', title: 'International' },
  { key: 'cash', title: 'Cash' },
  { key: 'custom', title: 'Custom' },
];

/** Gradient presets for the Custom provider. Approximate, tweak freely. */
export const CUSTOM_GRADIENTS: [string, string][] = [
  ['#475569', '#1E293B'],
  ['#2563EB', '#1E3A8A'],
  ['#7C3AED', '#4C1D95'],
  ['#DB2777', '#831843'],
  ['#DC2626', '#7F1D1D'],
  ['#EA580C', '#9A3412'],
  ['#CA8A04', '#713F12'],
  ['#16A34A', '#14532D'],
  ['#0D9488', '#134E4A'],
  ['#0891B2', '#164E63'],
  ['#111827', '#000000'],
  ['#D4AF37', '#8C6D1F'],
];

/** Patterns offered for Custom cards, in picker order. */
export const CARD_PATTERNS: { value: CardPattern; label: string }[] = [
  { value: 'rings', label: 'Rings' },
  { value: 'facets', label: 'Facets' },
  { value: 'honeycomb', label: 'Honeycomb' },
  { value: 'circles', label: 'Circles' },
  { value: 'waves', label: 'Waves' },
  { value: 'diagonal', label: 'Bands' },
  { value: 'grid', label: 'Dots' },
  { value: 'arcs', label: 'Arcs' },
  { value: 'none', label: 'Plain' },
];

const PATTERN_SET = new Set<string>(CARD_PATTERNS.map((p) => p.value));

export function isCardPattern(v: string | undefined): v is CardPattern {
  return v !== undefined && PATTERN_SET.has(v);
}

export const KIND_LABELS: Record<AccountKind, string> = {
  bank: 'Debit',
  ewallet: 'E-Wallet',
  cash: 'Cash',
  credit: 'Credit',
  savings: 'Savings',
};

export const KIND_OPTIONS: { value: AccountKind; label: string }[] = [
  { value: 'bank', label: 'Debit' },
  { value: 'savings', label: 'Savings' },
  { value: 'credit', label: 'Credit' },
  { value: 'ewallet', label: 'E-Wallet' },
  { value: 'cash', label: 'Cash' },
];
