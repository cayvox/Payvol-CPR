/**
 * The figure system's one rule, made enforceable.
 *
 * The design system states it plainly: each figure draws itself ONCE, when it
 * enters the viewport, and there are no loops, no orbiting particles and no
 * marching dashes anywhere. That is a claim about forty-nine files that nothing
 * checked, and it is the kind of rule that erodes one flourish at a time,
 * because a looping figure looks alive rather than broken.
 *
 * So this asserts the mechanical form of it:
 *
 *   - no CSS animation runs more than once
 *   - no SMIL (`<animate>`, `<animateTransform>`, `<animateMotion>`), which
 *     loops by default and would never show up in a search for `infinite`
 *   - every figure is self-contained: no `<use href>` reaching for a symbol
 *     that only exists in the mock, and no `id` that collides when a figure
 *     appears on a page twice
 *   - every figure draws on one of the four canvases the mocks actually use
 *
 * The reveal itself is asserted separately: the FINAL state is the CSS default,
 * so a visitor with no JavaScript sees a drawn schematic rather than an empty
 * box. That inverted default is a bug I shipped in the first draft of this
 * stylesheet, and it is invisible in any browser with JavaScript on.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FIGURES = join(SRC, 'components', 'figures');
const STYLESHEET = join(SRC, 'styles', 'figures.css');

const files = readdirSync(FIGURES).filter((f) => f.endsWith('.astro'));
const source = (f: string) => readFileSync(join(FIGURES, f), 'utf8');
const css = readFileSync(STYLESHEET, 'utf8');

/** The canvases the mocks actually draw on. */
const CANVASES = ['0 0 360 168', '0 0 520 300', '0 0 360 150', '0 0 360 130'];

describe('the figure set', () => {
  it('found figures to check, so these assertions are not vacuous', () => {
    expect(files.length).toBeGreaterThan(40);
  });

  it('gives every figure its own file, named for what it shows', () => {
    for (const f of files) {
      // PascalCase, and not a page or position name.
      expect(f, `${f} is not PascalCase`).toMatch(/^[A-Z][A-Za-z0-9]+\.astro$/);
      expect(f, `${f} is named for where it sits rather than what it shows`).not.toMatch(
        /^(Card|Hero|Fig|Figure|Panel)[0-9]/,
      );
    }
  });

  it('draws each figure on one of the four canvases the mocks use', () => {
    const wrong: string[] = [];
    for (const f of files) {
      const box = /viewBox="([^"]+)"/.exec(source(f))?.[1];
      if (box === undefined) wrong.push(`${f}: no viewBox`);
      else if (!CANVASES.includes(box)) wrong.push(`${f}: viewBox "${box}"`);
    }
    expect(wrong, `off-canvas figures:\n  ${wrong.join('\n  ')}`).toEqual([]);
  });

  it('keeps every figure self-contained', () => {
    const leaky: string[] = [];
    for (const f of files) {
      const s = source(f);
      // A <use> would reach for a symbol defined only in the mock document.
      if (/<use\b/.test(s)) leaky.push(`${f}: uses <use href>`);
      // An id collides the moment a figure is rendered twice on one page.
      const svg = s.slice(s.indexOf('<svg'));
      if (/\sid="/.test(svg)) leaky.push(`${f}: defines an id inside the svg`);
    }
    expect(leaky, `figures that are not portable:\n  ${leaky.join('\n  ')}`).toEqual([]);
  });
});

describe('nothing in the figure system loops', () => {
  it('the stylesheet was read', () => {
    expect(css).toContain('pv-schematic');
  });

  it('runs no CSS animation more than once', () => {
    const looping = [
      ...[...css.matchAll(/animation[^;}]*\binfinite\b[^;}]*/g)].map((m) => `figures.css: ${m[0]}`),
      ...[...css.matchAll(/animation-iteration-count\s*:\s*(?!1\b)[^;}]+/g)].map(
        (m) => `figures.css: ${m[0]}`,
      ),
    ];
    for (const f of files) {
      if (/\banimation\b|\binfinite\b/.test(source(f))) looping.push(`${f}: carries an animation`);
    }
    expect(
      looping,
      `a figure draws once on entry and never loops:\n  ${looping.join('\n  ')}`,
    ).toEqual([]);
  });

  it('uses no SMIL, which loops by default and hides from a search for infinite', () => {
    const smil: string[] = [];
    for (const f of files) {
      const s = source(f);
      for (const tag of ['animate', 'animateTransform', 'animateMotion', 'set']) {
        if (new RegExp(`<${tag}\\b`).test(s)) smil.push(`${f}: <${tag}>`);
      }
    }
    expect(smil, `SMIL animation found:\n  ${smil.join('\n  ')}`).toEqual([]);
  });
});

describe('a figure survives a visitor with no JavaScript', () => {
  /*
   * The drawn state must be the DEFAULT. `initFigures()` opts an element into
   * animating by setting data-schematic, so an element the script never reaches keeps
   * whatever CSS says by default. If that default were the undrawn state, every
   * figure would be an empty box with JavaScript off.
   */
  it('only hides strokes behind an explicit data-schematic state', () => {
    const bare = [...css.matchAll(/^\s*\.pv-schematic\s+\.(?:draw|fadein)\s*\{([^}]*)\}/gm)].map(
      (m) => m[0],
    );
    expect(
      bare,
      `these style .draw/.fadein without a data-schematic state, so they apply with ` +
        `JavaScript off and render an empty figure:\n  ${bare.join('\n  ')}`,
    ).toEqual([]);
  });

  it('animates only from an explicit data-schematic state', () => {
    const animating = [...css.matchAll(/([^{}]*)\{[^}]*animation:[^}]*\}/g)]
      .map((m) => (m[1] as string).trim())
      .filter((sel) => sel.includes('.pv-schematic'));
    expect(animating.length, 'expected the draw and fade rules').toBeGreaterThan(0);
    for (const sel of animating) {
      expect(sel, `${sel} animates without requiring data-schematic`).toContain('data-schematic');
    }
  });
});
