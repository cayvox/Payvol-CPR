import { describe, expect, it } from 'vitest';
import { cardAt, cutUp, fridayAt, sizeOn, standing, strokeAt } from './landing-payouts';
import {
  ASKER,
  INSIDE,
  SELLERS,
  SHARES,
  SPOILT,
  parcel,
  shareFor,
  total,
} from './product/payout-friday';

const values = SHARES.map((s) => s.cents);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

describe('one sum, a hundred shares', () => {
  it('cuts every share as large as what it is worth, and leaves nothing over', () => {
    const all = values.reduce((a, b) => a + b, 0);
    for (const [w, h] of [
      [1512, 500],
      [390, 540],
      [1920, 700],
    ] as const) {
      const { pieces, cuts } = cutUp(values, w, h);
      expect(cuts).toHaveLength(SELLERS - 1);
      pieces.forEach((p, i) => {
        expect(p.width * p.height).toBeCloseTo((values[i]! / all) * w * h, 4);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x + p.width).toBeLessThanOrEqual(w + 1e-6);
        expect(p.y + p.height).toBeLessThanOrEqual(h + 1e-6);
      });
      for (const [i, a] of pieces.entries())
        for (const b of pieces.slice(i + 1))
          expect(
            a.x + a.width <= b.x + 1e-6 ||
              b.x + b.width <= a.x + 1e-6 ||
              a.y + a.height <= b.y + 1e-6 ||
              b.y + b.height <= a.y + 1e-6,
          ).toBe(true);
    }
  });
  it('adds up to the sum on the slab', () => {
    const cents = values.reduce((a, b) => a + b, 0);
    expect(total.replace(/,/g, '')).toBe((cents / 100).toFixed(2));
  });
  it('finishes a stroke before the pieces it frees are cut again, and all before they go', () => {
    const depths = 1 + Math.max(...cutUp(values, 1512, 500).cuts.map((c) => c.depth));
    for (let d = 0; d < depths; d++) {
      expect(strokeAt(0, d, depths)).toBe(0);
      expect(near(strokeAt(1, d, depths), 1)).toBe(true);
    }
    expect(fridayAt(0.56)).toEqual({ cut: 1, gone: 0, back: 0 });
    expect(fridayAt(1)).toEqual({ cut: 1, gone: 1, back: 1 });
  });
  it('leaves out a sum too small to read', () => {
    expect(sizeOn({ x: 0, y: 0, width: 20, height: 20 }, 6)).toBe(0);
    expect(sizeOn({ x: 0, y: 0, width: 300, height: 90 }, 6)).toBe(64);
  });
});

describe('Monday', () => {
  it('has a line for the books for every share that was paid, and none for the rest', () => {
    expect(SHARES).toHaveLength(SELLERS);
    for (const s of SHARES) {
      if (s.fate === 'waits' || s.fate === 'back') expect(s.line).toBeNull();
      else expect(s.line).toMatch(new RegExp(`^${s.reference},2026-08-28,`));
    }
    expect(SHARES.filter((s) => s.fate === 'paid')).toHaveLength(96);
    expect(SHARES.find((s) => s.n === ASKER)!.fate).toBe('waits');
  });
  it('knows the card in the middle', () => {
    expect(cardAt(0, 360, 100)).toBe(0);
    expect(cardAt(539, 360, 100)).toBe(1);
    expect(cardAt(541, 360, 100)).toBe(2);
    expect(cardAt(1e6, 360, 100)).toBe(99);
  });
});

describe('the row and the parcel', () => {
  it('spoils a share with nothing but a comma', () => {
    SPOILT.forEach((amount, i) =>
      expect(amount.replace(',', '.')).toBe(shareFor(SHARES[i]!.n).requestedReceive.amount),
    );
    expect([0, 1, 99, 100].map(standing)).toEqual([
      'All down.',
      'One stands.',
      '99 stand.',
      'A hundred stand.',
    ]);
  });
  it('prints on the label nothing that is only inside', () => {
    const label = [parcel.account, parcel.sum, ...parcel.digest].join(' ');
    for (const hidden of [parcel.reference, INSIDE.name, INSIDE.message])
      expect(label).not.toContain(hidden);
    expect(parcel.digest.join('')).toHaveLength(64);
  });
});
