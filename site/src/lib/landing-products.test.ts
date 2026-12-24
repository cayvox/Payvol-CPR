/**
 * The Modules page: six grounds come one after another and each is alone for a
 * while, the squares spell the number, and what the page says about a module
 * comes from the registries.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GROUNDS, REACH, groundAt, groundOn, restOf, squaresOf } from './landing-products';
import { example } from './landing-page';
import { MODULES } from './product/modules';
import { SOLUTIONS } from './product/solutions';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'components', 'landing', 'products');
const read = (f: string) => readFileSync(join(dir, f), 'utf8');
const words = readdirSync(dir)
  .map(read)
  .join('\n')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const every = Array.from({ length: GROUNDS }, (_, n) => n + 1);

describe('the grounds', () => {
  it('are one for each module', () => {
    expect(GROUNDS).toBe(MODULES.length);
  });

  it('are all under their keys at the top of the page', () => {
    for (const i of every) expect(groundAt(0, i)).toEqual({ up: 0, out: 0, done: 0 });
    expect(groundOn(0)).toBe(0);
  });

  it('come one at a time: none sets off before the last one is finished', () => {
    for (let t = 0; t <= REACH; t += 0.01)
      for (const i of every.slice(1))
        if (groundAt(t, i).up > 0) expect(groundAt(t, i - 1).done, `${i} at ${t}`).toBe(1);
  });

  it('spread only after they have begun to rise, and never go back', () => {
    for (const i of every) {
      let before = groundAt(0, i);
      for (let t = 0; t <= REACH; t += 0.02) {
        const now = groundAt(t, i);
        expect(now.up).toBeGreaterThanOrEqual(now.out);
        for (const k of ['up', 'out', 'done'] as const)
          expect(now[k]).toBeGreaterThanOrEqual(before[k]);
        before = now;
      }
    }
  });

  it('stand finished and alone where their key leads', () => {
    for (const i of every) {
      const t = restOf(i) * REACH;
      expect(t).toBeLessThanOrEqual(REACH);
      expect(groundAt(t, i)).toEqual({ up: 1, out: 1, done: 1 });
      expect(groundOn(t)).toBe(i);
      if (i < GROUNDS) expect(groundAt(t, i + 1).up).toBe(0);
    }
  });
});

describe('the squares', () => {
  it('spell every character of the number, each in its own six columns', () => {
    const at = [...squaresOf(example.invoice).matchAll(/M(\d+) (\d+)/g)].map(([, x, y]) => [
      Number(x),
      Number(y),
    ]);
    const columns = new Set(at.map(([x]) => Math.floor(x! / 6)));
    expect(columns.size).toBe(example.invoice.length);
    expect(at.every(([x, y]) => x! % 6 < 5 && y! < 7)).toBe(true);
  });

  it('refuse a character nobody has drawn', () => {
    expect(() => squaresOf('INV-0046')).toThrow(/"6"/);
  });
});

describe('the words', () => {
  it('say something about every module and where it stops', () => {
    for (const { id } of MODULES) {
      expect(read('Follow.astro'), id).toMatch(new RegExp(`^  ${id}: `, 'm'));
      expect(read('Stops.astro'), id).toMatch(new RegExp(`^  ${id}: \\{ stop: `, 'm'));
    }
  });

  it('take the situations from their registry', () => {
    const used = new Set(SOLUTIONS.flatMap((s) => s.modules));
    expect([...used].sort()).toEqual(MODULES.map((m) => m.id).sort());
    expect(read('Need.astro')).not.toContain(SOLUTIONS[0]!.name);
  });

  it('promise no safety and use no dash for a pause', () => {
    expect(words).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?)\b/i);
    expect(words).not.toMatch(/[–—]/);
  });
});
