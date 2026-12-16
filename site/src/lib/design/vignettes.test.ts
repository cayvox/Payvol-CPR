/**
 * The landing vignettes, and the one rule that makes them a set.
 *
 * WHY THEY ARE NOT IN `components/figures/`. That folder holds SVG schematics,
 * and `figures.test.ts` asserts every file in it draws on one of four canvases
 * the mocks use. These are HTML mock-UI compositions in the gallery's idiom, so
 * putting them there made a guard about forty-nine SVGs also police seven files
 * it was never written about -- and it failed, correctly. A separate folder with
 * its own rule is the honest shape.
 *
 * WHAT IS ASSERTED HERE:
 *
 *   - they reuse the gallery's primitives rather than inventing a second set,
 *     which is the whole reason the landing and /products/request read as one
 *     hand instead of two illustration styles
 *   - nothing inside is absolutely positioned, because a vignette lives in a
 *     grid cell whose width nobody controls and an absolute child clips at a
 *     breakpoint no screenshot happened to cover
 *   - each is `aria-hidden`, because a mock UI restating the prose beside it is
 *     decorative, and an invented alt text would claim the drawing says
 *     something the sentence does not
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(SRC, 'components', 'vignettes');
const files = readdirSync(DIR).filter((f) => f.endsWith('.astro'));
const source = (f: string): string => readFileSync(join(DIR, f), 'utf8');

/* Markup only: the frontmatter carries prose about positioning and imports. */
const markup = (s: string): string => {
  const parts = s.split('---');
  return parts.length >= 3 ? parts.slice(2).join('---') : s;
};

describe('the landing vignettes', () => {
  it('there are seven of them, so an empty read cannot pass', () => {
    expect(files.length).toBe(7);
  });

  for (const f of files) {
    it(`${f} is a stage in the shared vocabulary`, () => {
      const m = markup(source(f));
      expect(m, 'no stage').toContain('class="pv-vig"');
      expect(m, 'not hidden from a screen reader').toContain('aria-hidden="true"');
      expect(m, 'no card on the stage').toContain('pv-vig-c');
    });

    it(`${f} positions nothing absolutely`, () => {
      /* `.pv-vig-over` is the one exception and it is `position: relative`,
         which shifts a box without taking it out of flow. */
      expect(markup(source(f))).not.toMatch(/position:\s*absolute/);
    });

    it(`${f} borrows the gallery's type rather than inventing its own`, () => {
      const m = markup(source(f));
      const shared = ['pv-lbl', 'pv-nm', 'pv-sb', 'pv-av', 'pv-vig-chip', 'pv-vig-v'];
      expect(
        shared.some((c) => m.includes(c)),
        `${f} uses none of the shared primitives, so it is a second visual language`,
      ).toBe(true);
    });
  }

  it('none of them types a colour of its own', () => {
    /* Every tone comes from the vocabulary. A hex here is a palette forking. */
    for (const f of files) {
      const hexes = markup(source(f)).match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
      expect(hexes, `${f} carries a literal colour: ${hexes.join(', ')}`).toEqual([]);
    }
  });
});
