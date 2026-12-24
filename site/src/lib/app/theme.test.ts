/**
 * The kit theme, measured (ADR-0130).
 *
 * Reads the RESOLVED theme, what `createTheme` hands the kit, so a value the kit
 * derives (the hover, the text on the accent) is measured as painted rather than
 * as written. Ratios are WCAG 2.x contrast. Grounds are the ones the kit paints
 * in 3.6: the dialog on `background`, insets on `surface`, and the wide layout's
 * selected row on `color-mix(in srgb, primary 13%, background)`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { PartyLayerTheme } from '@partylayer/react';
import { payvolTheme as theme } from './theme';

const rgb = (hex: string): [number, number, number] => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a solid #rrggbb colour: ${hex}`);
  const n = parseInt(m[1] as string, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const luminance = (hex: string): number => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};
/** `color-mix(in srgb, a p, b)`, as the kit writes the selected row. */
const mix = (a: string, b: string, p: number): string =>
  '#' +
  rgb(a)
    .map((v, i) => Math.round(v * p + (rgb(b)[i] as number) * (1 - p)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');

/** Every text pair the modal paints, with the ground it is painted on. */
function textPairs(t: PartyLayerTheme): Array<[string, string, string]> {
  const c = t.colors;
  const selected = mix(c.primary, c.background, 0.13);
  return [
    ['text on the dialog', c.text, c.background],
    ['secondary text on the dialog', c.textSecondary, c.background],
    ['secondary text on an inset', c.textSecondary, c.surface],
    ['text on the selected row', c.text, selected],
    ['secondary text on the selected row', c.textSecondary, selected],
    ['text on the accent', c.primaryForeground as string, c.primary],
    ['text on the accent, hovered', c.primaryForeground as string, c.primaryHover],
    ['accent as text on the dialog', c.primary, c.background],
    ['CIP-0103 badge', c.badgeNativeFg as string, c.badgeNativeBg as string],
    ['beta badge', c.badgeBetaFg as string, c.badgeBetaBg as string],
    ['DevNet chip', c.networkDevnetFg as string, c.networkDevnetBg as string],
    ['TestNet chip', c.networkTestnetFg as string, c.networkTestnetBg as string],
    ['MainNet chip', c.networkMainnetFg as string, c.networkMainnetBg as string],
    ['success', c.success, c.successBg],
    ['error', c.error, c.errorBg],
    ['warning', c.warning, c.warningBg],
  ];
}

/** The optional 3.6 slots whose kit fallback is the kit's own violet or gold. */
const SLOTS = [
  'primaryForeground',
  'surfaceHover',
  'borderStrong',
  'focusRing',
  'badgeNativeBg',
  'badgeNativeFg',
  'nativeTint',
  'nativeBorder',
  'badgeBetaBg',
  'badgeBetaFg',
  'badgeBetaBorder',
  'networkDevnetBg',
  'networkDevnetFg',
  'networkTestnetBg',
  'networkTestnetFg',
  'networkMainnetBg',
  'networkMainnetFg',
] as const;

describe('the kit theme', () => {
  it('is light, as the app is', () => {
    expect(theme.mode).toBe('light');
  });

  it.each(textPairs(theme))('%s clears 4.5:1', (_name, fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('draws a focus ring that clears 3:1 on the dialog', () => {
    expect(
      contrast(theme.colors.focusRing as string, theme.colors.background),
    ).toBeGreaterThanOrEqual(3);
  });

  it('leaves no slot to the kit palette', () => {
    for (const slot of SLOTS) expect(theme.colors[slot], slot).toBeTruthy();
    const all = JSON.stringify(theme).toLowerCase();
    for (const kit of [
      '#ffcc00',
      '#4f46e5',
      '#7c3aed',
      '#5b21b6',
      '#ede9fe',
      '#2e1065',
      '99,102,241',
    ]) {
      expect(all).not.toContain(kit);
    }
  });

  it('sets our type, both stacks', () => {
    expect(theme.fontFamily.startsWith('Inter')).toBe(true);
    expect(theme.fontFamilyMono?.startsWith("'JetBrains Mono'")).toBe(true);
  });
});

describe('the recommended chip inside the kit', () => {
  const css = readFileSync(fileURLToPath(new URL('../../styles/app.css', import.meta.url)), 'utf8');
  const rule = css.slice(
    css.indexOf('.pv-rec-chip {'),
    css.indexOf('}', css.indexOf('.pv-rec-chip {')),
  );

  it("paints the kit's accent pair", () => {
    expect(rule).toContain('background: var(--pl-primary');
    expect(rule).toContain('color: var(--pl-primary-fg');
  });
});
