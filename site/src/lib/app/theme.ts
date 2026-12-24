/**
 * Our tokens, as a PartyLayer theme.
 *
 * The kit is styled by a `theme` prop rendered as `--pl-*` custom properties on
 * its own root rather than by a stylesheet we could override, so this object IS
 * the styling surface. The values are the app's own tokens from `styles/app.css`
 * and `brand/color/payvol.tokens.css`, transcribed here because a JS module
 * cannot read a CSS custom property at build time.
 *
 * EVERY SLOT THE KIT PAINTS IS SET (ADR-0130). Kit 3.6 added optional slots,
 * and each one left unset falls back to the kit's own palette: a violet
 * gradient on the CIP-0103 badge, a violet tint on native rows, violet DevNet
 * chips. In a modal that otherwise wears our blue, those read as someone else's
 * product. So the badge, the native rows and the network chips use the accent
 * at the app's own tint steps, beta and testnet use the app's warn pair,
 * mainnet the ok pair, and the focus ring is the accent.
 *
 * THE PANEL IS OUR PANEL. 3.6 paints the dialog with `background` and insets
 * (search, skeletons, hover grounds) with `surface`. The app's panels are
 * `--pva-panel` on a `--pva-bg` page with `--pva-sunk` insets, so those are the
 * values, rather than the page colour the dialog used to wear.
 *
 * MEASURED, NOT CHOSEN, where a value carries text (WCAG 2.x ratios, pinned in
 * `theme.test.ts`): every text pair clears 4.5:1 and the focus ring 3:1 on the
 * ground the kit actually paints, the wide layout's selected-row tint included.
 * That tint is why light `textSecondary` is `--pva-dim` and not `--pva-faint`:
 * faint reaches 4.24:1 there, dim 4.87:1.
 */
import { createTheme, lightTheme, type PartyLayerTheme } from '@partylayer/react';

/** The app's own stacks (`global.css` `--font-sans`, `--font-mono`). */
const FONT = 'Inter, ui-sans-serif, system-ui, -apple-system, sans-serif';
const FONT_MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace";

export const payvolTheme: PartyLayerTheme = createTheme(lightTheme, {
  accentColor: '#2f51ed',
  accentColorForeground: '#ffffff',
  borderRadius: '14px',
  fontStack: FONT,
  fontStackMono: FONT_MONO,
  shadows: {
    panel: '0 32px 64px -32px rgb(22 34 84 / 34%), 0 6px 16px -8px rgb(22 34 84 / 12%)',
  },
  colors: {
    primaryHover: '#2440c4',
    background: '#ffffff',
    surface: '#f3f5fa',
    surfaceHover: 'rgb(47 81 237 / 5%)',
    text: '#141a2c',
    textSecondary: '#5a6382',
    border: '#eaedf5',
    borderStrong: '#dfe4ef',
    focusRing: '#2f51ed',
    overlay: 'rgb(20 26 44 / 22%)',
    success: '#0a7d5a',
    successBg: '#e8f7f1',
    error: '#c0342f',
    errorBg: '#fdecec',
    warning: '#8f5c10',
    warningBg: '#fdf4e5',
    badgeNativeBg: '#eef2ff',
    badgeNativeFg: '#2440c4',
    nativeTint: 'rgb(47 81 237 / 3%)',
    nativeBorder: 'rgb(47 81 237 / 16%)',
    badgeBetaBg: '#fdf4e5',
    badgeBetaFg: '#8f5c10',
    badgeBetaBorder: 'rgb(143 92 16 / 24%)',
    networkDevnetBg: '#eef2ff',
    networkDevnetFg: '#2440c4',
    networkTestnetBg: '#fdf4e5',
    networkTestnetFg: '#8f5c10',
    networkMainnetBg: '#e8f7f1',
    networkMainnetFg: '#0a7d5a',
  },
});
