/**
 * What a page must have right before its scripts run. A page that grows, or that
 * moves its words, after the first paint is one a reader loses their place on.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

describe('the first paint', () => {
  it('has the hero’s words before its pictures, since on a phone they give it its height', () => {
    const hero = read('components/landing/Hero.astro');
    expect(hero.indexOf('class="hs-copy"')).toBeGreaterThan(0);
    expect(hero.indexOf('class="hs-copy"')).toBeLessThan(hero.indexOf('class="hs-scenes"'));
  });

  it('gives a scene that is held under the bar the height it has once it is held', () => {
    for (const page of [
      'agents',
      'brand',
      'counter',
      'invoicing',
      'payouts',
      'solutions',
      'treasury',
    ])
      expect(read(`styles/landing/${page}.css`), page).not.toMatch(
        /height: max\(\d+px, calc\(100svh - 76px\)\)/,
      );
  });

  it('has a small face for every full one, and never offers both for one letter', () => {
    const faces = read('styles/global.css').match(/@font-face \{[^}]*\}/g)!;
    const small = faces.filter((f) => f.includes('.latin.woff2'));
    const full = faces.filter((f) => !f.includes('.latin.woff2'));
    expect(small).toHaveLength(full.length);
    expect(small).toHaveLength(readdirSync(join(SRC, 'assets/fonts')).length);
    for (const face of small)
      expect(existsSync(join(SRC, 'styles', /url\('([^']+)'\)/.exec(face)![1]!))).toBe(true);
    for (const face of small) expect(face).toContain('unicode-range: U+0000-00FF,');
    for (const face of full) expect(face).toContain('unicode-range: U+0100-024F,');
  });
});
