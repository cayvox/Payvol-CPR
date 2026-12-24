/**
 * The Reconcile page words what the library returned. These hold the wording to
 * the verdict: an answer sits on the line only when the library's own word for
 * it is a good one, and the page's claims about rates, midnight and replaced
 * records are the library's behavior.
 */
import { describe, expect, it } from 'vitest';
import { invoice, invoiceDigest } from './invoice-0045';
import { postingLine } from './products-payment';
import {
  CHOICES,
  OPENING,
  apart,
  grouped,
  inTwoParts,
  rated,
  sumOf,
  timingAt,
  weigh,
  type Paid,
} from './reconcile-run';
import { ON_TIME_AT, PURCHASE_ORDER, SECOND_APPROVER, terms, termsDigest } from './route-request';
import { readPaid } from './route-terms';

const asked = {
  payload: terms,
  digest: termsDigest,
  held: [PURCHASE_ORDER, SECOND_APPROVER],
};
const off = (paid: Partial<Paid>) =>
  weigh(asked, { ...OPENING, day: '2026-08-30', ...paid })
    .answers.filter((a) => a.standing === 'off' || a.standing === 'blank')
    .map((a) => `${a.axis}: ${a.says}`);

describe('the payment is the site’s one payment', () => {
  const opening = weigh(asked, OPENING);

  it('carries the request with its two conditions, by its one 0.2 digest', () => {
    expect(terms.requirementDefs?.map((d) => d.id)).toEqual(asked.held);
    expect(opening.record.requestDigest).toBe(termsDigest);
    expect(termsDigest).toMatch(/^8bbedc49.*b63fac78$/);
    expect(terms).toMatchObject({ reference: 'INV-0045', dueDate: '2026-08-31' });
    expect(OPENING.day).toBe('2026-09-01');
  });

  it('is satisfied because the evidence is held, and can still be ready to close', () => {
    expect(opening.answers[4]).toEqual({
      axis: 'policy',
      asks: 'Conditions met?',
      says: 'Both',
      cause: 'You hold evidence for both conditions.',
      value: 'satisfied',
      standing: 'on',
    });
    const inTime = weigh(asked, { ...OPENING, day: '2026-08-31' });
    expect(inTime.record.closureReadiness).toBe('eligible-for-closure');
    expect(inTime.ready).toBe('Ready for\nyou to close.');
  });

  it('is the Modules page’s record when no evidence is stated, and another when it is', () => {
    const { record, answers } = weigh({ payload: terms, digest: termsDigest }, OPENING);
    expect(record.recordId).toBe(postingLine.record);
    expect(answers[4]).toMatchObject({ asks: 'Conditions met?', standing: 'blank' });
    expect(opening.record.recordId).not.toBe(postingLine.record);
  });

  it('is the record read on the day it settled and nine days later', () => {
    const at = `${OPENING.day}T10:00:00Z`;
    for (const day of ['2026-09-01', '2026-09-10'])
      expect(timingAt(asked, at, `${day}T10:05:00Z`)).toEqual({
        timing: 'late',
        recordId: opening.record.recordId,
      });
  });

  it('reads the payment in full on 30 Aug as the Route page does, with and without evidence', () => {
    const day = ON_TIME_AT.slice(0, 10);
    for (const held of [[], [PURCHASE_ORDER], [SECOND_APPROVER], asked.held]) {
      const { record } = weigh({ ...asked, held }, { ...OPENING, day });
      expect(record.closureReadiness).toBe(readPaid(terms, ON_TIME_AT, held).readiness);
      expect(record.closureReadiness === 'eligible-for-closure').toBe(held.length === 2);
    }
  });

  it('claims no evidence for a request that states no condition', () => {
    const { answers } = weigh({ payload: invoice, digest: invoiceDigest }, OPENING);
    expect(answers[4]).toMatchObject({ says: 'None stated', cause: '', standing: 'untold' });
  });
});

describe('the sentence', () => {
  it('opens one day late and otherwise right', () => {
    const { answers, record, ready } = weigh(asked, OPENING);
    expect(answers.map((a) => a.standing)).toEqual(['on', 'on', 'on', 'off', 'on']);
    expect(answers[3]).toMatchObject({ says: 'One day late', value: 'late' });
    expect(record.closureReadiness).toBe('requires-review');
    expect(ready).toBe('Someone should\nlook at this first.');
  });

  it('moves only what a word really changes', () => {
    expect(off({})).toEqual([]);
    expect(off({ amount: '1249.99' })).toEqual(['amount: 0.01 short', 'policy: One broken']);
    expect(off({ amount: '1500.00' })).toEqual(['amount: 250.00 over']);
    expect(off({ account: 'old' })).toEqual(['receiver: Old account']);
    expect(off({ day: '2026-09-02' })).toEqual(['timing: Two days late']);
    expect(off({ asset: 'dollars' })).toEqual(['amount: No total', 'instrument: Dollar tokens']);
    expect(off({ amount: '625.00', times: 'twice' })).toEqual([]);
  });

  it('two part payments that reach the total break no rule', () => {
    const { answers, record } = weigh(asked, {
      ...OPENING,
      day: '2026-08-30',
      amount: '625.00',
      times: 'twice',
    });
    expect(record.closureReadiness).toBe('eligible-for-closure');
    expect(answers.find((a) => a.axis === 'policy')).toMatchObject({
      value: 'satisfied',
      asks: 'Conditions met?',
    });
  });

  it('asks about a rule only when the caller’s own is what failed', () => {
    for (const { value: amount } of CHOICES.amount)
      for (const { value: asset } of CHOICES.asset)
        for (const { value: times } of CHOICES.times) {
          const { answers, record } = weigh(asked, { ...OPENING, amount, asset, times });
          const short = record.status.amount === 'partial';
          expect(answers[4]?.asks).toBe(short ? 'Against a rule?' : 'Conditions met?');
          expect(record.status.policy).toBe(short ? 'violated' : 'satisfied');
        }
  });

  it('never calls the rule one against part payments', () => {
    for (const { value: amount } of CHOICES.amount)
      for (const { value: asset } of CHOICES.asset)
        for (const { value: times } of CHOICES.times)
          for (const a of weigh(asked, { ...OPENING, amount, asset, times }).answers)
            expect(a.cause).not.toContain('part payments');
  });

  it('flags one update read twice, and not two updates', () => {
    const at = (times: Paid['times']) => weigh(asked, { ...OPENING, times });
    expect(at('reread').record.flags).toEqual(['duplicate-candidate']);
    expect(at('reread').answers[0]?.cause).toContain('Counted twice');
    expect(at('twice').record.flags).toEqual([]);
    expect(at('twice').answers[0]?.cause).not.toContain('Counted twice');
  });

  it('blames the word that did it, and never leaves a fallen answer unexplained', () => {
    const blame = (paid: Partial<Paid>) =>
      weigh(asked, { ...OPENING, day: '2026-08-30', ...paid }).causes;
    expect(weigh(asked, OPENING).causes).toEqual(['day']);
    expect(blame({})).toEqual([]);
    expect(blame({ amount: '500.00' })).toEqual(['amount']);
    expect(blame({ asset: 'dollars', amount: '500.00' })).toEqual(['asset']);
    expect(blame({ times: 'twice' })).toEqual(['times']);
    expect(blame({ amount: '625.00', times: 'twice' })).toEqual([]);
    expect(blame({ amount: '625.00', times: 'reread' })).toEqual(['times']);
    for (const { value: amount } of CHOICES.amount)
      for (const { value: asset } of CHOICES.asset)
        for (const { value: times } of CHOICES.times) {
          const w = weigh(asked, { ...OPENING, day: '2026-08-30', amount, asset, times });
          const fell = w.answers.some((a) => a.standing === 'off' || a.standing === 'blank');
          if (fell) expect(w.causes.length, `${amount} ${asset} ${times}`).toBeGreaterThan(0);
        }
  });

  it('never puts an answer on the line that the library did not call good', () => {
    const good = ['exact', 'match', 'on-time', 'satisfied'];
    for (const { value: amount } of CHOICES.amount)
      for (const { value: asset } of CHOICES.asset)
        for (const { value: account } of CHOICES.account)
          for (const { value: day } of CHOICES.day)
            for (const { value: times } of CHOICES.times)
              for (const a of weigh(asked, { amount, asset, account, day, times }).answers) {
                expect(a.standing === 'on', `${a.axis} ${a.value}`).toBe(good.includes(a.value));
                expect(a.standing).not.toBe('untold');
              }
  });
});

describe('the other sections', () => {
  it('a due day ends at midnight UTC, whatever clock wrote the time', () => {
    expect(timingAt(asked, '2026-08-31T23:59:59.999Z').timing).toBe('on-time');
    expect(timingAt(asked, '2026-09-01T00:00:00Z').timing).toBe('late');
    expect(timingAt(asked, '2026-09-01T01:30:00+02:00').timing).toBe('on-time');
  });

  it('the second record names the first', () => {
    const [first, second] = inTwoParts(asked, [
      { amount: '500.00', day: '2026-08-28' },
      { amount: '750.00', day: '2026-08-30' },
    ]);
    expect(first?.closureReadiness).toBe('not-satisfied');
    expect(second?.closureReadiness).toBe('eligible-for-closure');
    expect(second?.supersedes).toBe(first?.recordId);
    const { instrument } = terms.requestedReceive;
    expect([first, second].map((r) => r?.aggregate)).toMatchObject([
      { instrument, total: '500.00' },
      { instrument, total: '1250.00' },
    ]);
  });

  it('an accepted rate gives a total and still settles nothing', () => {
    expect(sumOf(asked)).toMatchObject({ total: null, readiness: 'not-satisfied' });
    const one = sumOf(asked, '1');
    expect(grouped(one.total ?? '')).toBe('1,250.00');
    expect(one).toMatchObject({ instrument: 'mismatch', readiness: 'not-satisfied' });
    expect(sumOf(asked, 'about one')).toMatchObject({ total: null, unusable: true });
  });

  it('a rate is used as typed, or refused whole', () => {
    for (const typed of ['0.98765', '1', '0.5', '0.9876543210', '99999', '0']) {
      const { total, says } = rated(asked, typed);
      expect(total, typed).toBe(grouped(sumOf(asked, typed).total ?? ''));
      expect(says).toContain(` ${typed} `);
    }
    expect(rated(asked, '0.98765')).toMatchObject({
      total: '1,246.9125',
      says: expect.stringContaining('250.00 at 0.98765 is 246.9125.') as string,
    });
    expect(rated(asked, '0')).toEqual({
      total: '1,000.00',
      rate: '0',
      says: 'At a rate of 0 the dollar tokens count for nothing.',
    });
    expect(rated(asked, '0.98765432109')).toMatchObject({ total: null });
    expect(rated(asked, '0.98765432109').says).toBe('Use 12 characters at most.');
    for (const typed of ['about one', '-1', '1,2,3', '1,250.5', '1.2,3', '1,', ',5'])
      expect(rated(asked, typed)).toEqual({
        total: null,
        says: 'Write it as a plain decimal, like 0.5.',
      });
    expect(rated(asked, '')).toEqual({ total: null, says: 'Type a rate first.' });
  });

  it('reads one comma as the decimal point, and gives the rate back with a point', () => {
    expect(rated(asked, '1,5')).toEqual({
      total: '1,375.00',
      rate: '1.5',
      says: '250.00 at 1.5 is 375.00. That is your rate, not a guess.',
    });
    for (const typed of ['0,985', '1,25', '12,5', '0,98765', '1000,125'])
      expect(rated(asked, typed), typed).toEqual(rated(asked, typed.replace(',', '.')));
  });

  it('asks when a comma could be a decimal point or a thousand', () => {
    const says = (typed: string) => rated(asked, typed);
    expect(says('1,250')).toEqual({ total: null, says: '1.25 or 1250? Type the one you mean.' });
    expect(says('10,000')).toEqual({ total: null, says: '10 or 10000? Type the one you mean.' });
  });
});

it('words a decimal without a float', () => {
  expect(grouped('1250.0000000000')).toBe('1,250.00');
  expect(grouped('0.125')).toBe('0.125');
  expect(apart('1249.99', '1250.00')).toBe('0.01');
  expect(apart('2500', '1250.00')).toBe('1,250.00');
});
