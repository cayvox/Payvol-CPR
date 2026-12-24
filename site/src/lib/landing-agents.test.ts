/**
 * The Agent payments page: the city goes dark before the programs speak, every
 * order of the fields is one request, every fault has a bin, and the limit is
 * said to be the reader's own.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CITY,
  NEXT,
  OTHER,
  ROOM,
  restOf,
  cityAt,
  clockAt,
  goesOut,
  roomOf,
  saidAt,
  shuffled,
  thrown,
  waitsFor,
  windowsOf,
} from './landing-agents';
import { job as menuJob } from './landing-menu';
import { input } from './landing-page';
import {
  FAULTS,
  FIELDS,
  LIMIT,
  MOST,
  NIGHT,
  ORDERS,
  answerTo,
  centsOf,
  identified,
  jobInput,
  nightLines,
  under,
  writtenIn,
  type Fault,
  type Field,
} from './product/night-jobs';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'components', 'landing', 'solutions', 'agents');
const page = join(here, '..', '..', 'dist', 'solutions', 'agent-payments', 'index.html');
const job = jobInput(input);

describe('the city', () => {
  it('keeps every window inside its house and out of the programs’ rooms', () => {
    for (const h of CITY) {
      const room = roomOf(h);
      for (const w of windowsOf(h)) {
        expect(w.x).toBeGreaterThan(h.x);
        expect(w.x + 24).toBeLessThan(h.x + h.width);
        expect(w.y + 32).toBeLessThan(600);
        if (h.room) expect(w.y).toBeGreaterThan(room.y + ROOM.height);
      }
    }
    expect(CITY.filter((h) => h.room).map((h) => h.room)).toEqual(['asks', 'pays']);
    CITY.slice(1).forEach((h, i) => expect(h.x).toBe(CITY[i]!.x + CITY[i]!.width));
  });

  it('is dark before anybody asks, and is asked before it pays', () => {
    const windows = CITY.flatMap(windowsOf).length;
    for (let k = 0; k <= 1; k += 0.01) {
      const { night, awake, ask, pay } = cityAt(k);
      if (ask > 0) {
        expect([night, awake]).toEqual([1, 1]);
        for (let i = 0; i < windows; i++) expect(goesOut(i, windows)).toBeLessThan(1.02);
      }
      if (pay > 0) expect(ask, String(k)).toBe(1);
    }
    expect([0, 1].map((k) => clockAt(cityAt(k).night))).toEqual(['18:00', '03:12']);
    expect([0, 0.5, 0.7, 1].map(saidAt)).toEqual([0, 1, 2, 3]);
  });

  it('throws from one room into the other, and back the same way', () => {
    expect(thrown(1)).toEqual(thrown(0, true));
    expect(thrown(0)).toEqual(thrown(1, true));
    expect(thrown(0.5).y).toBeGreaterThan(40);
  });
});

describe('any order', () => {
  it('is one request in all of its orders', () => {
    const every = (rest: readonly Field[]): Field[][] =>
      rest.length
        ? rest.flatMap((f) => every(rest.filter((o) => o !== f)).map((t) => [f, ...t]))
        : [[]];
    const orders = every(FIELDS);
    expect(orders).toHaveLength(ORDERS);
    expect(new Set(orders.map((o) => JSON.stringify(writtenIn(o, job)))).size).toBe(ORDERS);
    expect(new Set(orders.map((o) => identified(o, job))).size).toBe(1);
  });

  it('is another request for one cent more', () => {
    expect(identified(FIELDS, { ...job, amount: OTHER })).not.toBe(identified(FIELDS, job));
  });

  it('moves every field when it is shuffled, and loses none', () => {
    let order: readonly Field[] = FIELDS;
    for (let i = 0; i < 50; i++) {
      const next = shuffled(order);
      expect([...next].sort()).toEqual([...FIELDS].sort());
      next.forEach((f, at) => expect(f).not.toBe(order[at]));
      order = next;
    }
  });
});

describe('the belt', () => {
  it('has one word for every fault, and something to do about each', () => {
    const codes = (Object.keys(FAULTS) as Fault[]).map((f) => answerTo(job, f));
    expect(codes).toEqual([
      'valid',
      'BAD_AMOUNT',
      'MISSING_RECIPIENT',
      'EXPIRED',
      'UNKNOWN_VERSION',
    ]);
    expect(Object.keys(NEXT)).toEqual(codes);
  });
});

describe('the limit', () => {
  it('counts whole cents, and leaves nothing out', () => {
    expect(nightLines(job)).toHaveLength(NIGHT.length);
    const all = NIGHT.reduce((n, [, a]) => n + centsOf(a), 0);
    expect(under(MOST)).toMatchObject({ spent: all, waits: 0 });
    expect(under(0)).toMatchObject({ spent: 0, waits: NIGHT.length });
    expect(under(LIMIT).waits).toBe(2);
    expect(under(240).goes[0]).toBe(true);
    expect(under(239).goes[0]).toBe(false);
    expect(() => centsOf('2.4')).toThrow(/2\.4/);
  });

  it('opens with the job the menu shows', () => {
    expect(NIGHT[0]).toEqual([menuJob.reference, menuJob.amount]);
    expect([job.reference, job.amount]).toEqual([menuJob.reference, menuJob.amount]);
  });

  it('says how many wait', () => {
    expect([0, 1, 2, 10].map(waitsFor)).toEqual([
      'Nothing waits for you.',
      'One waits for you.',
      'Two wait for you.',
      'Ten wait for you.',
    ]);
    expect([0, 1, 10].map(restOf)).toEqual([
      'All of it was paid while you slept.',
      'The rest was paid while you slept.',
      'None of them was paid.',
    ]);
  });
});

describe('the words', () => {
  it('promise no safety and use no dash for a pause', () => {
    for (const f of readdirSync(dir)) {
      const words = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(words, f).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?|trust)\b/i);
      expect(words, f).not.toMatch(/[–—]/);
    }
  });

  it.skipIf(!existsSync(page))('say whose limit it is', () => {
    const html = readFileSync(page, 'utf8');
    expect(html).toContain('Payvol has no limit to set');
    expect(html.match(/<h1/g)).toHaveLength(1);
  });
});
