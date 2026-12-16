/**
 * Two layout rules that were broken in ways no gate could see (ADR-0058).
 *
 * Both are asserted against the source rather than against a rendering, because
 * a unit test cannot lay out a flex row. The rendering was measured instead, at
 * 1440, 1024, 720, 600, 500, 390, 360 and 320, and those numbers are in the
 * ADR. What these tests hold is the mechanism, so a later edit that reverts it
 * fails here rather than in a screenshot nobody takes.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8');
const island = readFileSync(join(SRC, 'components', 'app', 'AppConnect.tsx'), 'utf8');
const theme = readFileSync(join(SRC, 'lib', 'app', 'theme.ts'), 'utf8');

const ruleFor = (selector: string): string => {
  const at = css.indexOf(`${selector} {`);
  expect(at, `${selector} is not in app.css`).toBeGreaterThan(-1);
  return css.slice(at, css.indexOf('}', at));
};

describe('the amount is never narrower than its own digits', () => {
  /*
   * The instrument is a fixed 190px and the amount took what was left, so below
   * 600px the figure was cut: 82px of box for 228px of digits at 390, where
   * `1.5000000000` read as `1.500`. A truncated amount reads as a different
   * amount, not as a truncation, and it is the value a person checks before
   * sharing a request.
   */
  it('the row may wrap, so the instrument can leave the line', () => {
    expect(ruleFor('.pva-amt-row')).toContain('flex-wrap: wrap');
  });

  it('the amount carries a floor at least as wide as the figure it shows', () => {
    const rule = ruleFor('.pva-amt-in');
    const floor = /min-width:\s*(\d+)px/.exec(rule);
    expect(floor, '.pva-amt-in has no px min-width').not.toBeNull();
    /* Measured: `1.5000000000` is 228.31px in this font at 34px. */
    expect(Number(floor?.[1])).toBeGreaterThanOrEqual(229);
    /* And no wider than the 238px the desktop row affords, or it wraps at 1440
       and changes a layout that was not broken. */
    expect(Number(floor?.[1])).toBeLessThanOrEqual(238);
  });

  it('the floor is a length, not a ch: ch ignores the letter-spacing', () => {
    /* `11.5ch` computed to 260px here, not the 231px the digits measure,
       because `ch` is the raw advance of "0" and this figure carries -0.03em.
       It looked like the more principled unit and was the wrong number. */
    expect(ruleFor('.pva-amt-in')).not.toMatch(/min-width:\s*[\d.]+ch/);
  });

  it('the narrow-width step-down comes AFTER the rule it overrides', () => {
    /*
     * A media query adds no specificity. Placed above `.pva-amt-in` the
     * override was present, correct and inert, and the figure stayed at 34px in
     * a 216px row. Order is the whole of the fix, so order is what is asserted.
     */
    const base = css.indexOf('.pva-amt-in {');
    const narrow = css.indexOf('@media (width <= 359px)');
    expect(narrow, 'the narrow override is gone').toBeGreaterThan(-1);
    expect(narrow).toBeGreaterThan(base);
  });
});

describe('the wallet dialog wears the theme of the screen it opens on', () => {
  /*
   * One light theme was passed for every route, so on Verify, which opens dark,
   * the dialog arrived light on a dark page: the same fault as the top bar
   * being light on a dark page, which ADR-0057 fixed for the bar.
   */
  it('there are two themes and one place that chooses between them', () => {
    expect(theme).toContain('export const payvolLightTheme');
    expect(theme).toContain('export const payvolDarkTheme');
    expect(theme).toContain('export function themeFor');
  });

  it('the provider passes the chosen theme, not a fixed one', () => {
    expect(island).toContain('theme={themeFor(mode)}');
    expect(island).not.toContain('theme={payvolLightTheme}');
    expect(island).not.toContain('theme={payvolDarkTheme}');
  });

  it('it follows a runtime change, because Verify has a toggle', () => {
    /* Reading `data-theme` once at mount would be correct on load and wrong
       the moment a reader presses Verify's own Theme control. */
    expect(island).toContain('MutationObserver');
    expect(island).toContain("attributeFilter: ['data-theme']");
  });

  it('the dark theme is built from the kit dark preset, not the light one', () => {
    const dark = theme.slice(theme.indexOf('payvolDarkTheme'));
    expect(dark).toContain('createTheme(darkTheme');
  });
});
