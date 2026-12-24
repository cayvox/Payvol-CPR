/**
 * The Treasury page: a year passes on the shelf and the one binder is found
 * again, two halves fit only while the requests are the same, the library closes
 * the request, and the page never says who approved it.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  RUN,
  SHELF,
  YEAR,
  apart,
  leftHalf,
  monthAt,
  rightHalf,
  saidAt,
  shelfAt,
  tearOf,
  toldOn,
} from './landing-treasury';
import { internal } from './landing-menu';
import { input } from './landing-page';
import {
  ASKED,
  EDITS,
  LANDED,
  UNTIL,
  askInput,
  edited,
  refusedOn,
  written,
  type Edit,
} from './product/treasury-ask';
import { readBack } from './product/request-run';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'components', 'landing', 'solutions', 'treasury');
const page = join(here, '..', '..', 'dist', 'solutions', 'treasury', 'index.html');
const ask = askInput(input);
const kept = tearOf(written(ask).digest);
const edits = Object.keys(EDITS) as Edit[];

describe('the request', () => {
  it('is the one the menu and the Solutions page show', () => {
    expect(ask.amount).toBe(internal.amount);
    expect(ask.reference).toBe(internal.reference);
    expect(readBack(written(ask).uri)).toBe(internal.reference);
  });

  it('was paid after it was asked and before it closed', () => {
    expect(Date.parse(ASKED)).toBeLessThan(Date.parse(LANDED));
    expect(Date.parse(LANDED)).toBeLessThan(Date.parse(UNTIL));
  });
});

describe('the shelf', () => {
  it('holds each number once, and one binder that is ours', () => {
    expect(new Set(SHELF.map((b) => b.number)).size).toBe(SHELF.length);
    expect(SHELF.filter((b) => b.ours).map((b) => b.number)).toEqual([ask.reference]);
    expect(RUN).toBeGreaterThan(3000);
  });

  it('is back where it started before the binder is touched', () => {
    for (let k = 0; k <= 1; k += 0.01) {
      const { pan, lift, turn } = shelfAt(k);
      if (lift > 0) expect(pan, String(k)).toBeCloseTo(0, 9);
      if (turn > 0) expect(lift, String(k)).toBeGreaterThan(0);
    }
    expect(shelfAt(0)).toEqual({ pan: 0, lift: 0, turn: 0 });
    expect(shelfAt(1)).toEqual({ pan: 0, lift: 1, turn: 1 });
    expect(shelfAt(0.48).pan).toBe(1);
  });

  it('goes through a year, and says four things in order', () => {
    expect([0, 0.25, 0.5, 1].map(monthAt)).toEqual([
      'September 2026',
      'December 2026',
      'March 2027',
      'September 2027',
    ]);
    expect([0, 0.3, 0.6, 1].map(saidAt)).toEqual([0, 1, 2, 3]);
  });
});

describe('the halves', () => {
  it('fit when the request is the same, and stay in the middle of the sheet', () => {
    expect(apart(kept, tearOf(written(edited(ask, null)).digest))).toBe(0);
    expect(kept).toHaveLength(64);
    for (const x of kept) expect(Math.abs(x - 50)).toBeLessThanOrEqual(6.5);
    expect(leftHalf(kept).split(',')).toHaveLength(rightHalf(kept).split(',').length);
  });

  it.each(edits)('do not fit after the change "%s", and then touch without overlapping', (edit) => {
    const other = tearOf(written(edited(ask, edit)).digest);
    const gap = apart(kept, other);
    expect(gap).toBeGreaterThan(2);
    const between = kept.map((x, i) => other[i]! + gap - x);
    expect(Math.min(...between)).toBeCloseTo(0, 9);
  });

  it('are moved by every character of the identifier', () => {
    const digest = written(ask).digest;
    for (let i = 0; i < 64; i++) {
      const other = digest[i] === '0' ? 'f' : '0';
      const changed = digest.slice(0, i) + other + digest.slice(i + 1);
      expect(tearOf(changed), String(i)).not.toEqual(kept);
    }
  });
});

describe('the days', () => {
  it('close once, on the library’s word, and never open again', () => {
    const closed = Array.from({ length: YEAR }, (_, n) => toldOn(ask, n).closed);
    expect(closed.indexOf(true)).toBe(9);
    expect(closed.slice(9).every(Boolean)).toBe(true);
    expect(refusedOn(ask, 9)).toBe('EXPIRED');
  });
});

describe('the words', () => {
  it('promise no safety, claim no approval, and use no dash for a pause', () => {
    for (const f of readdirSync(dir)) {
      const words = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(words, f).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?|tamper)\b/i);
      expect(words, f).not.toMatch(/[–—]/);
    }
  });

  it.skipIf(!existsSync(page))('say what the sheet cannot answer', () => {
    const html = readFileSync(page, 'utf8');
    expect(html).toContain('The sheet has no line for it');
    expect(html).toContain('It does not say who wrote either one');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
