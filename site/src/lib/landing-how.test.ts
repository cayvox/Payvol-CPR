import { describe, expect, it } from 'vitest';
import { WAYS, alongAt, placeAt, sizeFor, track, type Way } from './landing-how';

const gap = (a: readonly number[], b: readonly number[]) =>
  Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);

describe('a track', () => {
  const t = track(
    [
      [0, 0],
      [100, 0],
      [100, 100],
    ],
    20,
  );
  it('lies level, stands upright, and is between the two in the turn', () => {
    expect(t.at(10)[2]).toBe(0);
    expect(t.at(80 + 5 * Math.PI)[2]).toBeCloseTo(0.5);
    expect(t.at(t.length)[2]).toBe(1);
  });
  it('is as long as its runs and its quarter turn', () => {
    expect(t.length).toBeCloseTo(80 + 10 * Math.PI + 80);
  });
  it('turns the way the drawn arc does', () => {
    expect(t.d).toBe('M0 0L80 0A20 20 0 0 1 100 20L100 100');
    expect(
      gap(t.at(80 + 5 * Math.PI), [80 + 20 * Math.SQRT1_2, 20 - 20 * Math.SQRT1_2]),
    ).toBeLessThan(1e-6);
  });
});

describe.each(Object.entries(WAYS))('the way on a %s', (_name, way: Way) => {
  const total = way.asked.length + way.paid.length;

  it('has no gap, not even where the paying begins', () => {
    for (let s = 0; s < total; s += 5)
      expect(gap(placeAt(way, s), placeAt(way, s + 5))).toBeLessThan(5.001);
  });

  it('never goes back while the reader goes on', () => {
    let last = 0;
    for (let q = 0; q <= 1.0001; q += 0.01) {
      const s = alongAt(way, q);
      expect(s).toBeGreaterThanOrEqual(last);
      last = s;
    }
    expect(last).toBe(total);
  });

  it('keeps the number near the height the reader has come to', () => {
    const [top, end] = [placeAt(way, way.start)[1], placeAt(way, total)[1]];
    for (let q = 0; q <= 1; q += 0.02)
      expect(Math.abs(placeAt(way, alongAt(way, q))[1] - (top + q * (end - top)))).toBeLessThan(
        330,
      );
  });

  it('has room for the whole line at a size that can be read', () => {
    expect(sizeFor(way, 229)).toBeGreaterThan(12);
  });
});
