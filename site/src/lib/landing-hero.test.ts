import { describe, expect, it } from 'vitest';
import { REST, placeOf, sides } from './landing-hero';

const SCENES = 5;
const num = (clip: string) => [...clip.matchAll(/-?[\d.]+/g)].map(Number);
/** Where a mask stops showing and starts hiding: one place, or the edge is soft. */
const edges = (mask: string) => [...mask.matchAll(/(-?[\d.]+)px/g)].map((m) => Number(m[1]));

describe('the edge of a cut', () => {
  it('stands at one place for the page and for the bar', () => {
    for (const x of [1440, 700, 0]) {
      const page = sides(x, 0);
      const bar = sides(x, 96);
      expect(num(page.next)[3]).toBe(x);
      expect(edges(page.last)).toEqual([x, x]);
      expect(96 + num(bar.next)[3]!).toBe(x);
      expect(edges(bar.last)).toEqual([x - 96, x - 96]);
    }
  });
});

describe('what the scroll shows', () => {
  it('rests on every scene, whole and with no edge on it', () => {
    for (let i = 0; i < SCENES; i++) {
      expect(placeOf(i, SCENES)).toMatchObject({ at: i, cut: 0 });
      expect(placeOf(i + REST * 0.99, SCENES)).toMatchObject({ at: i, cut: 0 });
    }
  });

  it('has told all of a scene before the next one comes over it', () => {
    for (let i = 0; i < SCENES; i++) expect(placeOf(i + REST, SCENES).said(i)).toBe(1);
  });

  it('never jumps: the edge arrives where the next scene begins', () => {
    expect(placeOf(1.9999, SCENES).cut).toBeCloseTo(1, 3);
    expect(placeOf(2, SCENES)).toMatchObject({ at: 2, cut: 0 });
  });

  it('stays on the last scene, and its step ends full', () => {
    const end = placeOf(SCENES + 3, SCENES);
    expect(end).toMatchObject({ at: SCENES - 1, cut: 0 });
    expect(end.filled(SCENES - 1)).toBe(1);
  });
});
