import { describe, expect, it } from 'vitest';
import { live } from './landing-page';
import { LANES, RIGHT, drawn, told } from './landing-pay';
import { CHOICES, OPENING, weigh, type Asked, type Paid } from './product/reconcile-run';

const asked = JSON.parse(live) as Asked;
const answer = (over: Partial<Paid>) => {
  const said = weigh(asked, { ...OPENING, ...over });
  return { cells: told(said), ready: said.record.closureReadiness };
};

describe('the payment, drawn', () => {
  it('is as thick as the money', () => {
    expect(drawn(OPENING).share).toBe(1);
    expect(drawn({ ...OPENING, amount: '625.00' }).share).toBe(0.5);
    expect(drawn({ ...OPENING, amount: '1500.00' }).share).toBe(1.2);
  });
  it('shows the day it settled', () => {
    expect(drawn({ ...OPENING, day: '2026-08-31' })).toMatchObject({ month: 'Aug', date: '31' });
  });
  it.each(['desk', 'phone'] as const)('ends the %s road under the number, bent or not', (name) => {
    const lane = LANES[name];
    for (const k of [0, 0.4, 1]) {
      const [x, y] = lane.end(k);
      const last = lane.road(k).match(/([HV])(-?[\d.]+)$/)!;
      expect(Number(last[2])).toBe(last[1] === 'H' ? x : y);
      expect(x).toBeLessThanOrEqual(lane.wide);
      expect(y).toBeLessThanOrEqual(lane.tall);
    }
  });
});

describe('what the library makes of it', () => {
  it('opens a day late and right about the rest', () => {
    const { cells, ready } = answer({});
    expect(cells.map((c) => c.off)).toEqual([false, false, true, false, false]);
    expect(ready).toBe('requires-review');
  });
  it('takes two halves for the whole', () => {
    const { cells, ready } = answer({ amount: '625.00', times: 'twice', day: '2026-08-31' });
    expect(cells[0]).toMatchObject({ says: 'In full', off: false });
    expect(cells[3]).toMatchObject({ says: '1,250.00', cause: 'Two payments.' });
    expect(ready).toBe('eligible-for-closure');
  });
  it('says so when one payment was reported twice', () => {
    expect(answer({ times: 'reread' }).cells[3]).toMatchObject({
      says: '2,500.00',
      cause: 'One payment, reported twice.',
      off: true,
    });
  });
  it('has one payment that answers everything', () => {
    expect(weigh(asked, RIGHT).record.closureReadiness).toBe('eligible-for-closure');
    expect(told(weigh(asked, RIGHT)).some((a) => a.off)).toBe(false);
  });
  it('gives no total for an asset nobody accepted a rate for', () => {
    expect(answer({ asset: 'dollars' }).cells[3]).toMatchObject({ says: 'No total', off: true });
  });
  it('answers every payment the page offers', () => {
    for (const amount of CHOICES.amount)
      for (const asset of CHOICES.asset)
        for (const account of CHOICES.account)
          for (const day of CHOICES.day)
            for (const times of CHOICES.times) {
              const { cells } = answer({
                amount: amount.value,
                asset: asset.value,
                account: account.value,
                day: day.value,
                times: times.value,
              });
              expect(cells).toHaveLength(5);
              expect(cells.every((c) => c.says && c.asks)).toBe(true);
            }
  });
});
