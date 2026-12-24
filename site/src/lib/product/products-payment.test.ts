/** The Modules page follows one payment, so all of its readings must agree. */
import { describe, expect, it } from 'vitest';
import { offer, postingLine, taken, weighed } from './products-payment';
import { OPENING } from './reconcile-run';
import { invoiceDigest } from './invoice-0045';
import { terms, termsDigest } from './route-request';

const { answers, record } = weighed;

/* The one payment every page tells. Another value here is another story. */
it('is the canonical INV-0045, to the character', () => {
  expect(offer.digest).toBe('8bbedc49…b63fac78');
  expect(record.recordId).toBe('822499e52cdc36b51ad60379d1b9a2f3');
  expect(offer.amount).toBe('1,250.00');
});

describe('the payment on the Modules page', () => {
  it('is one request: the sheet, the offer and the record carry the same digest', () => {
    expect(record.requestDigest).toBe(termsDigest);
    expect(offer.digest).toBe(`${termsDigest.slice(0, 8)}…${termsDigest.slice(-8)}`);
    expect(termsDigest).not.toBe(invoiceDigest);
  });

  it('has not arrived while it is offered, and has once it is accepted', () => {
    expect(offer).toMatchObject({ offered: '30 Aug 2026', lifecycle: 'offered', arrived: '0.00' });
    expect(taken).toEqual({ on: '1 Sep 2026', lifecycle: 'settled', arrived: offer.amount });
  });

  it('is settled a day late, and nobody has spoken for its conditions', () => {
    expect(OPENING.day > terms.dueDate!).toBe(true);
    expect(record.flags).toEqual(['missing-evidence']);
    expect(answers.map((a) => [a.axis, a.value, a.standing])).toEqual([
      ['amount', 'exact', 'on'],
      ['instrument', 'match', 'on'],
      ['receiver', 'match', 'on'],
      ['timing', 'late', 'off'],
      ['policy', 'unknown', 'blank'],
    ]);
  });

  it('says why it is late, from both days', () => {
    expect(answers[3]!.cause).toBe(
      'Offered 30 Aug, accepted 1 Sep. It was due by the end of 31 Aug, UTC.',
    );
  });

  it('puts into the books what the record says, and nothing better', () => {
    expect(postingLine).toEqual({
      invoice: 'INV-0045',
      due: '31 Aug 2026',
      settled: '1 Sep 2026',
      amount: '1,250.00',
      closes: 'Needs a look',
      readiness: 'requires-review',
      record: record.recordId,
    });
  });
});
