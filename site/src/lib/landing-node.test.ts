import { describe, expect, it } from 'vitest';
import {
  MINE,
  closeUp,
  digitBars,
  lens,
  nextLamp,
  onDrawer,
  roomAt,
  strideAt,
  WORDS,
} from './landing-node';
import {
  DARK,
  MONTHS,
  ROWS,
  SERVICES,
  accepted,
  arrived,
  billFor,
  july,
  pruned,
  slabs,
  wall,
} from './product/node-bills';

const screen = { width: 1512, height: 728, edge: 156 };

describe('the room', () => {
  it('ends with the drawer open at the edge of the words, inside the screen', () => {
    for (const [width, height, edge] of [
      [1512, 728, 156],
      [1024, 706, 24],
      [1920, 1018, 360],
      [390, 782, 24],
    ] as const) {
      const { drawer } = roomAt({ width, height, edge, walked: 1, pulled: 1 });
      expect(drawer.x).toBeCloseTo(edge, 3);
      expect(drawer.y).toBeGreaterThan(height * 0.55);
      expect(drawer.y + drawer.height).toBeLessThan(height);
    }
  });
  it('shows the shut drawer in its machine and no more of it', () => {
    const { d, drawer } = roomAt({ ...screen, walked: 0.5, pulled: 0 });
    expect(drawer.width).toBeCloseTo(0, 6);
    expect(d.top).toBe('');
    expect(d.end).not.toBe('');
  });
  it('draws only finite numbers at every step', () => {
    for (let i = 0; i <= 40; i++) {
      const { d } = roomAt({ ...screen, walked: i / 40, pulled: 0 });
      expect(Object.values(d).join('')).not.toMatch(/NaN|Infinity/);
    }
  });
  it('writes a number so that it reads from the far end of its machine', () => {
    const { put } = lens({ ...screen, walked: 0 });
    /* Farther away on the right wall is farther left on the screen. */
    expect(put([1.5, 2, 6])[0]).toBeLessThan(put([1.5, 2, 5])[0]);
    expect(digitBars(8)).toHaveLength(7);
    expect(digitBars(1)).toHaveLength(2);
    expect(MINE).toBe(12);
  });
  it('walks first and opens after it has stopped', () => {
    expect(strideAt(0)).toEqual({ walked: 0, pulled: 0 });
    expect(strideAt(0.62)).toEqual({ walked: 1, pulled: 0 });
    expect(strideAt(1)).toEqual({ walked: 1, pulled: 1 });
  });
  it('keeps the sum and its coin on a narrow screen', () => {
    const scale = Number(
      /scale\(([\d.]+)\)/.exec(onDrawer({ x: 24, y: 500, height: 150 }, 354))![1],
    );
    expect(scale * WORDS).toBeLessThanOrEqual(354.1);
  });
});

describe('the wall', () => {
  it('is both updates whole, with four values set apart', () => {
    expect(wall.flatMap((w) => w.pick ?? [])).toEqual(['bill', 'when', 'who', 'sum']);
    const [first, second] = wall
      .map((w) => w.text)
      .join('')
      .split('\n');
    expect(() => [first, second].map((t) => JSON.parse(t!) as unknown)).not.toThrow();
    expect(wall.find((w) => w.pick === 'bill')!.text).toBe(july.digest);
    expect(wall.map((w) => w.text).join('')).not.toContain(july.payload.reference);
    expect(arrived.amount).toBe('900.00');
  });
  it('brings a value to the middle of the frame', () => {
    const found = { x: 700, y: 300, width: 80, height: 11 };
    const { x, y, scale } = closeUp({ width: 1512, height: 400 }, found);
    expect(x + (found.x + found.width / 2) * scale).toBeCloseTo(756);
    expect(y + (found.y + found.height / 2) * scale).toBeCloseTo(200);
    expect(found.width * scale).toBeLessThanOrEqual(1512 * 0.8);
  });
});

describe('the lamps', () => {
  it('has a lamp for every month a service was asked for, each a request of its own', () => {
    const lamps = ROWS.flatMap((r) => r.lamps);
    expect(lamps).toHaveLength(SERVICES.length * MONTHS.length - 4);
    expect(new Set(lamps.map((l) => l.reference)).size).toBe(lamps.length);
    const digests = SERVICES.flatMap((s) => MONTHS.map((_, i) => billFor(s, i + 1).digest));
    expect(new Set(digests).size).toBe(digests.length);
  });
  it('leaves dark what reconcile() does not close, and lights the offer once it is accepted', () => {
    expect(DARK.map((l) => l.reference)).toEqual(['NODE-2026-09', 'SPARE-2026-06', 'KEYS-2026-08']);
    expect(DARK.every((l) => l.word === 'not-satisfied')).toBe(true);
    expect(accepted.word).toBe('eligible-for-closure');
  });
  it('moves by arrow key and stops at the ends', () => {
    const rows = [9, 5, 9];
    expect(nextLamp(rows, [0, 3], 'ArrowRight')).toEqual([0, 4]);
    expect(nextLamp(rows, [0, 8], 'ArrowRight')).toBeNull();
    expect(nextLamp(rows, [0, 8], 'ArrowDown')).toEqual([1, 4]);
    expect(nextLamp(rows, [0, 0], 'ArrowUp')).toBeNull();
    expect(nextLamp(rows, [2, 4], 'Home')).toEqual([2, 0]);
    expect(nextLamp(rows, [2, 4], 'a')).toBeNull();
  });
});

describe('the pruning', () => {
  it('tells a lost history from a bill that was not paid', () => {
    expect(pruned.lost).toContain('missing-evidence');
    expect(pruned.written).toBe(pruned.before);
    expect(slabs).toHaveLength(MONTHS.length);
  });
});
