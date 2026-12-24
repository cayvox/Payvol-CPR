/**
 * The Reconcile page: the halves meet before the odd one opens, the due day ends
 * between two milliseconds, and no section says more than `reconcile()` returned.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EDGE, MEETS, OPENS, clockIn, halvesAt, wholeClock } from './landing-reconcile';
import { live, weighed } from './landing-page';
import { OPENING, seenOf, timingAt, weigh, type Asked } from './product/reconcile-run';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'components', 'landing', 'reconcile');
const page = readdirSync(dir)
  .map((f) => readFileSync(join(dir, f), 'utf8'))
  .join('\n');
const asked = JSON.parse(live) as Asked;

describe('the two halves', () => {
  it('start apart and end together, with only the day open', () => {
    expect(halvesAt(0)).toEqual({ sum: 40, who: -34, day: 46, open: 0 });
    const end = halvesAt(1);
    expect([end.sum, end.who, end.day].map(Math.abs)).toEqual([0, 0, 0]);
    expect(end.open).toBe(1);
  });

  it('are still when they are called a fit, and all met before the last opens', () => {
    const at = MEETS.map((k) => halvesAt(k));
    expect(Math.abs(at[0]!.sum)).toBe(0);
    expect(Math.abs(at[1]!.who)).toBe(0);
    expect(Math.abs(at[2]!.day)).toBe(0);
    expect(MEETS[2]).toBeLessThan(OPENS);
    expect(halvesAt(OPENS).open).toBe(0);
  });

  it('never go back on the way', () => {
    let before = halvesAt(0);
    for (let k = 0; k <= 1; k += 0.01) {
      const now = halvesAt(k);
      for (const half of ['sum', 'who', 'day'] as const)
        expect(Math.abs(now[half])).toBeLessThanOrEqual(Math.abs(before[half]));
      expect(now.open).toBeGreaterThanOrEqual(before.open);
      before = now;
    }
  });

  it('leave open exactly the one answer the library did not call good', () => {
    expect(weighed.answers.filter((a) => a.standing !== 'on').map((a) => a.axis)).toEqual([
      'timing',
    ]);
  });
});

describe('midnight', () => {
  it('is one millisecond wide, and the answer changes across it', () => {
    expect(Date.parse(EDGE[1]) - Date.parse(EDGE[0])).toBe(1);
    expect(EDGE.map((at) => timingAt(asked, at).timing)).toEqual(['on-time', 'late']);
  });

  it('is the same instant on every clock', () => {
    expect(EDGE.map((at) => clockIn('UTC', at))).toEqual([
      { time: '23:59:59.999', day: '31 Aug' },
      { time: '00:00:00.000', day: '1 Sep' },
    ]);
    expect(wholeClock(clockIn('America/New_York', EDGE[1]))).toEqual({
      time: '20:00:00',
      day: '31 Aug',
    });
    expect(wholeClock(clockIn('Asia/Tokyo', EDGE[0]))).toEqual({ time: '08:59:59', day: '1 Sep' });
  });

  it('does not care when the payment was read', () => {
    for (const at of EDGE)
      expect(timingAt(asked, at, '2026-09-10T10:00:00Z')).toEqual(timingAt(asked, at));
  });
});

describe('a payment reported twice', () => {
  const of = (times: 'once' | 'twice' | 'reread') => ({
    record: weigh(asked, { ...OPENING, times }).record,
    ids: seenOf(asked, { ...OPENING, times }).map((s) => s.updateId),
  });

  it('is counted twice and flagged when both reports name one update', () => {
    const { record, ids } = of('reread');
    expect(new Set(ids).size).toBe(1);
    expect(record.aggregate?.total).toBe('2500.00');
    expect(record.flags).toEqual(['duplicate-candidate']);
  });

  it('has no flag when they name two', () => {
    const { record, ids } = of('twice');
    expect(new Set(ids).size).toBe(2);
    expect(record.flags).toEqual([]);
  });
});

describe('the words', () => {
  const words = page.replace(/\/\*[\s\S]*?\*\//g, '');

  it('close nothing, and promise no safety', () => {
    expect(words).toContain('Reconcile closes no invoice and stores nothing.');
    expect(words).not.toMatch(/\b(?:safe|secure|guarantee[sd]?|automatic(?:ally)?|ERP)\b/i);
    expect(words).not.toMatch(/[–—]/);
  });

  it('say which parts are invented', () => {
    expect(words).toContain('the dollar token and the short update ids are invented');
  });
});
