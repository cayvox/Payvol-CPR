import { describe, expect, it } from 'vitest';
import { fallAt, landed, totalsAt } from './landing-observe';
import { capture } from './product/observe-capture';
import { refusedUpdates } from './product/observe-refused';

describe('the fall', () => {
  it('hangs over the account, lands in it, and fills the screen', () => {
    expect(fallAt(0)).toEqual({ sum: 22, rim: 50, nought: 75, where: 50 });
    expect(fallAt(0.6)).toMatchObject({ sum: 75, rim: 50 });
    expect(fallAt(1)).toEqual({ sum: 50, rim: 0, nought: 137, where: 25 });
  });
  it('says it arrived only once the whole sum is over the edge', () => {
    for (let k = 0; k <= 1; k += 0.01)
      if (landed(k)) expect(fallAt(k).sum - fallAt(k).rim).toBeGreaterThan(24);
    expect(landed(0.5)).toBe(false);
  });
  it('never lets the nought and the sum touch', () => {
    for (let k = 0; k <= 0.62; k += 0.01)
      expect(fallAt(k).nought - fallAt(k).sum).toBeGreaterThanOrEqual(50);
  });
});

describe('the seven seconds', () => {
  it('count each total from the moment the ledger gave', () => {
    const [first] = capture.offers;
    expect(totalsAt(capture.steps, 0)).toMatchObject({ offered: '1.50', arrived: '0.00' });
    expect(totalsAt(capture.steps, first!.ended - 0.01).arrived).toBe('0.00');
    expect(totalsAt(capture.steps, first!.ended).arrived).toBe('1.50');
    expect(totalsAt(capture.steps, 99)).toMatchObject({ offered: '3.50', arrived: '1.50' });
  });
});

describe('what it won’t record', () => {
  it('names what is missing in each', () => {
    const by = Object.fromEntries(refusedUpdates.map((r) => [r.id, r.missing]));
    expect(by.request).toEqual(['digest']);
    expect(by.trust).toEqual([
      'trust (no TransferTrustPolicy was supplied, so no template can be trusted)',
    ]);
    expect(by.package).toContain('contractId');
    expect(by.step).toContain('contractId');
  });
});
