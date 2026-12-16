/**
 * Our tokens, as a PartyLayer theme.
 *
 * The kit is styled by a `theme` prop rendered as inline styles rather than by
 * a stylesheet we could override, so this object IS the styling surface. The
 * values are the app's own tokens from `styles/app.css`, transcribed here
 * because a JS module cannot read a CSS custom property at build time.
 *
 * TWO OF THEM ARE DELIBERATELY NOT THE KIT'S DEFAULTS, and both were measured
 * rather than chosen: the kit's light theme is gold-accented, and its secondary
 * text is lighter than ours. Our accent and our `--pva-faint` are used, the
 * second because it clears AA on the surface the kit paints and the kit's does
 * not, which is the same correction `app.css` records for the app's own text.
 */
import { createTheme, lightTheme, darkTheme, type PartyLayerTheme } from '@partylayer/react';

/** Which theme the app shell is showing. Written on `.pva` by `AppBase`. */
export type AppTheme = 'light' | 'dark';

export const payvolLightTheme: PartyLayerTheme = createTheme(lightTheme, {
  accentColor: '#2f51ed',
  borderRadius: '14px',
  fontStack: 'Inter, system-ui, -apple-system, sans-serif',
  colors: {
    background: '#f7f8fc',
    surface: '#ffffff',
    text: '#141a2c',
    textSecondary: '#636d88',
    border: '#eaedf5',
    success: '#0a7d5a',
    successBg: '#e8f7f1',
    error: '#c0342f',
    warning: '#8f5c10',
    warningBg: '#fdf4e5',
  },
});

/**
 * The same tokens in the app's dark set, for the screens authored dark.
 *
 * WHY THIS EXISTS (ADR-0058). One light theme was passed for every route, so on
 * Verify, which opens dark, the wallet dialog arrived light on a dark page. That
 * is the same class of fault as the top bar being light on a dark page, which
 * ADR-0057 already fixed for the bar: a surface that does not follow the theme
 * it is sitting in.
 *
 * THE ALPHA VALUES ARE FLATTENED, NOT COPIED. `app.css` writes the dark borders
 * and status grounds as white or colour at a percentage, which composites over
 * whatever is behind. The kit takes solid colours, so each one is composited
 * over `--pva-panel` (#101426), the surface the kit actually paints on, and the
 * result written here. Copying `rgb(255 255 255 / 15%)` into a solid slot would
 * have been a different colour wearing the same name.
 *
 * MEASURED ON THAT SURFACE, not assumed: text 15.76:1, textSecondary 5.74:1,
 * success 9.84:1, error 7.23:1, accent 5.95:1. The accent is the app's own
 * `--pva-accent` for dark (#718bff), which `app.css` records as already
 * corrected upward from the design source for exactly this reason.
 */
export const payvolDarkTheme: PartyLayerTheme = createTheme(darkTheme, {
  accentColor: '#718bff',
  borderRadius: '14px',
  fontStack: 'Inter, system-ui, -apple-system, sans-serif',
  colors: {
    background: '#0b0e1a',
    surface: '#101426',
    text: '#eaeefb',
    textSecondary: '#8590ae',
    border: '#343747',
    success: '#2fd79b',
    successBg: '#142f36',
    error: '#ff7a7a',
    warning: '#f5b65c',
    warningBg: '#302b2e',
  },
});

/** The theme for a shell showing `mode`. One place decides, so neither can drift. */
export function themeFor(mode: AppTheme): PartyLayerTheme {
  return mode === 'dark' ? payvolDarkTheme : payvolLightTheme;
}
