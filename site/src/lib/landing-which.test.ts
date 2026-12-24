import { describe, expect, it } from 'vitest';
import { beginnings, standsAt } from './landing-which';

/** How much of the room each sheet has, read off where the next begins. */
const widths = (from: number[]) => from.map((f, i) => (from[i + 1] ?? 1) - f);

describe('the room four payments share', () => {
  it('is shared equally until one is asked for', () => {
    for (const w of widths(beginnings([0, 0, 1, 0], 0, 1 / 6))) expect(w).toBeCloseTo(0.25);
  });

  it('goes to the one that was asked for, and the rest keep the same', () => {
    const w = widths(beginnings([0, 0, 1, 0], 1, 1 / 6));
    expect(w[2]).toBeCloseTo(0.5);
    for (const i of [0, 1, 3]) expect(w[i]).toBeCloseTo(1 / 6);
  });

  it('is filled at every moment of the way from one to another', () => {
    for (const c of [0, 0.3, 0.5, 0.9])
      for (const room of [0, 0.4, 1]) {
        const w = widths(beginnings([c, 0, 1 - c, 0], room, 0.155));
        expect(Math.min(...w)).toBeGreaterThan(0.15);
        expect(w.reduce((a, b) => a + b)).toBeCloseTo(1);
      }
  });
});

describe('what the scroll shows', () => {
  it('starts with four that are the same, and ends with every one told apart', () => {
    expect(standsAt(0)).toEqual({ edge: 0, room: 0 });
    expect(standsAt(1)).toEqual({ edge: 1, room: 1 });
  });

  it('gives no sheet room before the edge has reached the one asked about', () => {
    for (let p = 0; p <= 1; p += 0.01) {
      const { edge, room } = standsAt(p);
      if (edge < 0.6) expect(room).toBe(0);
    }
  });
});
