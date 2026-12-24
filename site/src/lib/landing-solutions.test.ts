/**
 * The Solutions page: the places come one after another and each stands still
 * for a while, and every situation of the registry has its place, its answer,
 * its drawing and its line.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PLACES, REACH, placeAt, stopAt } from './landing-solutions';
import { SOLUTIONS } from './product/solutions';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f: string) =>
  readFileSync(join(here, '..', 'components', 'landing', 'solutions', f), 'utf8');
const page = join(here, '..', '..', 'dist', 'solutions', 'index.html');

describe('the places', () => {
  it('are one for each situation', () => {
    expect(PLACES).toBe(SOLUTIONS.length);
  });

  it('go one way only, from the opening to the last', () => {
    expect(placeAt(0)).toBe(0);
    expect(placeAt(REACH)).toBe(PLACES);
    for (let t = 0, was = 0; t <= REACH; t += 0.01) {
      const now = placeAt(t);
      expect(now).toBeGreaterThanOrEqual(was);
      was = now;
    }
  });

  it('stand still where a link leads, a little before and a little after', () => {
    for (let i = 0; i <= PLACES; i++)
      for (const off of [0, 0.12]) expect(placeAt(stopAt(i) * REACH + off)).toBe(i);
  });
});

describe('every situation', () => {
  it('has an answer, a drawing and a line', () => {
    for (const { id } of SOLUTIONS) {
      expect(read('Places.astro'), id).toMatch(
        new RegExp(`^  '?${id}'?: \\{ answer: .*says: `, 'm'),
      );
      expect(read('Thing.astro'), id).toContain(`of === '${id}'`);
      expect(read('Lines.astro'), id).toMatch(new RegExp(`^  '?${id}'?: \\{ hint: `, 'm'));
    }
  });

  it.skipIf(!existsSync(page))('has one question that is read out, and six that are not', () => {
    const html = readFileSync(page, 'utf8');
    expect(html.match(/What was<br/g)).toHaveLength(PLACES + 1);
    expect(html.match(/<p class="so-q" aria-hidden="true"/g)).toHaveLength(PLACES);
    expect(html.match(/<h1/g)).toHaveLength(1);
    for (const s of SOLUTIONS) expect(html, s.id).toContain(`href="${s.href}"`);
  });
});

describe('the words', () => {
  it('promise no safety and use no dash for a pause', () => {
    for (const f of ['Places.astro', 'Lines.astro', 'Thing.astro', 'SolutionOn.astro']) {
      const words = read(f).replace(/\/\*[\s\S]*?\*\//g, '');
      expect(words, f).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?)\b/i);
      expect(words, f).not.toMatch(/[–—]/);
    }
  });
});
