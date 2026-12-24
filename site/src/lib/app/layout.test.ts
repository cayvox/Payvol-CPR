/**
 * A figure is never cut (ADR-0058).
 *
 * A truncated amount reads as a different amount: at 390 wide `1.5000000000`
 * once read as `1.500`. `lib/app/fit.ts` sets a long figure smaller until all of
 * it fits and lets it wrap below the smallest size. The arithmetic is run here;
 * the widths themselves are measured in a browser.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { fit } from './fit';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const css = readFileSync(join(SRC, 'styles', 'app.css'), 'utf8');
const island = readFileSync(join(SRC, 'components', 'app', 'AppConnect.tsx'), 'utf8');

/** A row as `fit` reads it: its width, its text's width, and what is beside it. */
function row(width: number, text: number, beside = 0, wraps = false) {
  class Box {
    offsetWidth = beside;
  }
  vi.stubGlobal('HTMLElement', Box);
  vi.stubGlobal('getComputedStyle', () => ({
    flexWrap: wraps ? 'wrap' : 'nowrap',
    columnGap: '20px',
  }));
  const figure = { scrollWidth: text };
  const marks = new Set<string>();
  const style = new Map<string, string>();
  const node = {
    clientWidth: width,
    children: beside > 0 ? [figure, new Box()] : [figure],
    querySelector: () => figure,
    style: { setProperty: (k: string, v: string) => style.set(k, v) },
    removeAttribute: (k: string) => marks.delete(k),
    toggleAttribute: (k: string, on: boolean) => (on ? marks.add(k) : marks.delete(k)),
  };
  fit(node as unknown as HTMLElement);
  return { scale: Number(style.get('--fit')), wraps: marks.has('data-wrap') };
}

describe('a long figure is set smaller, never cut', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('leaves one that fits alone', () => {
    expect(row(600, 300, 100)).toEqual({ scale: 1, wraps: false });
  });

  it('shrinks one that does not, and leaves room for what stands beside it', () => {
    const { scale } = row(600, 960, 100);
    expect(960 * scale).toBeLessThanOrEqual(600 - 100 - 20);
    expect(scale).toBeGreaterThan(0.49);
  });

  it('gives it the whole row where the asset takes a line of its own', () => {
    expect(row(300, 600, 100, true).scale).toBe(0.5);
  });

  it('wraps it rather than going below the smallest size', () => {
    const { scale, wraps } = row(300, 3000);
    expect(scale).toBe(0.27);
    expect(wraps).toBe(true);
    expect(css).toMatch(/\[data-wrap\] \.pva-num \{[^}]*overflow-wrap: anywhere/);
  });

  it('and nothing on the sheet hides what overflows a figure', () => {
    for (const rule of ['.pva-sum {', '.pva-num,\n.pva-grow {', '.pva-ref {']) {
      const at = css.indexOf(rule);
      expect(at, rule).toBeGreaterThan(-1);
      expect(css.slice(at, css.indexOf('}', at))).not.toMatch(/overflow|text-overflow/);
    }
  });
});

describe('the wallet dialog wears the theme of the app', () => {
  it('there is one, and the provider passes it', () => {
    expect(island).toContain('theme={payvolTheme}');
  });
});
