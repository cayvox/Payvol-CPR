/**
 * The Route page makes claims about what the package refuses and what it lets
 * through. Each one is run here, so a change in the package fails a test and
 * not a visitor.
 */
import { describe, expect, it } from 'vitest';
import {
  ON_TIME_AT,
  OWED,
  PURCHASE_ORDER,
  SECOND_APPROVER,
  SETTLED_AT,
  choiceRefusal,
  euroInvoice,
  notWritten,
  returnedText,
  settledRead,
  terms,
  termsDigest,
} from './route-request';
import { offer } from './products-payment';
import { dayShown } from './route-day';
import { sampleFor } from './samples';
import { SAMPLE_CLOCK } from './request-shape';
import { readTerms as sampleRead, returned } from './samples/route';
import {
  answerTo,
  lostWays,
  marked,
  readOwed,
  readPaid,
  readTerms,
  writeChoice,
  type StampTarget,
} from './route-terms';

const BOTH = [PURCHASE_ORDER, SECOND_APPROVER];

describe('the sheet', () => {
  it('is accepted as written', () => {
    expect(readTerms(terms)).toEqual({ ok: true, digest: termsDigest });
  });

  const stamps: [string, StampTarget, string][] = [
    [
      'a condition',
      { on: 'condition', id: SECOND_APPROVER },
      'unknown field "satisfied" in requirementDef',
    ],
    ['a way to pay', { on: 'way', id: 'same-day' }, 'unknown field "approved" in option'],
    ['the amount', { on: 'amount' }, 'unknown field "approved" in requestedReceive'],
    ['the paper', { on: 'sheet' }, 'unknown field "approved" in payload'],
  ];
  it.each(stamps)('refuses a stamp on %s', (_where, stamp, message) => {
    expect(readTerms(terms, { stamp })).toEqual({ ok: false, code: 'UNKNOWN_FIELD', message });
  });

  it('is refused when a condition a way needs is struck out, naming the way', () => {
    expect(readTerms(terms, { struck: [SECOND_APPROVER] })).toMatchObject({
      code: 'UNRESOLVED_REQUIREMENT_REF',
      message: 'option "same-day" references unknown requirement "second-approver"',
    });
    expect(readTerms(terms, { struck: [PURCHASE_ORDER] })).toMatchObject({
      message: 'option "standard" references unknown requirement "po"',
    });
  });

  it('loses exactly the ways that needed the struck condition', () => {
    expect(lostWays(terms, [SECOND_APPROVER])).toEqual(['same-day']);
    expect(lostWays(terms, [PURCHASE_ORDER])).toEqual(['standard', 'same-day']);
    expect(lostWays(terms, [])).toEqual([]);
  });

  it('never changes the payload it was given', () => {
    const before = JSON.stringify(terms);
    marked(terms, { struck: BOTH, stamp: { on: 'way', id: 'standard' } });
    expect(JSON.stringify(terms)).toBe(before);
  });

  /* The code decides the words. A struck condition is not on the request, so
     the ink has nothing to be refused on and the strike is what is wrong. */
  it('answers a stamp on a struck condition with the strike', () => {
    for (const id of BOTH) {
      const answer = answerTo(terms, { struck: BOTH, stamp: { on: 'condition', id } });
      expect(answer.result).toMatchObject({ code: 'UNRESOLVED_REQUIREMENT_REF' });
      expect(answer.head).toBe('There is nothing here to stamp.');
      expect(answer.why).toMatch(/^Both ways need what is struck out/);
    }
  });

  it.each([[[]], [[PURCHASE_ORDER]], [[SECOND_APPROVER]], [BOTH]])(
    'never blames the ink for another refusal, with %j struck',
    (struck) => {
      for (const [, stamp] of stamps) {
        const { result, head } = answerTo(terms, { struck, stamp });
        const ink = !result.ok && result.code === 'UNKNOWN_FIELD';
        expect(head === 'The ink does not take.').toBe(ink);
      }
    },
  );

  it('says so when a strike elsewhere is what the package met first', () => {
    const stamp: StampTarget = { on: 'way', id: 'same-day' };
    expect(answerTo(terms, { struck: [PURCHASE_ORDER], stamp }).head).toBe(
      'The strike is refused first.',
    );
  });

  it('names the ways a strike costs', () => {
    expect(answerTo(terms, { struck: [SECOND_APPROVER] }).why).toMatch(/^Same day needs/);
    expect(answerTo(terms, { struck: [PURCHASE_ORDER] }).why).toMatch(/^Both ways need/);
    expect(answerTo(terms, {}).head).toBe('Accepted as written.');
  });
});

/* The headline's limit, as the lede says it: any words, and still no field for them. */
it('accepts the word in a description, where nothing reads it', () => {
  const said = structuredClone(terms);
  said.requirementDefs![1]!.description = 'APPROVED by Acme Ltd';
  expect(readTerms(said).ok).toBe(true);
  expect(readPaid(said, ON_TIME_AT, [PURCHASE_ORDER]).readiness).toBe('requires-review');
});

describe('a choice', () => {
  /* "No field records which one was used": the page writes it down and is refused. */
  it.each(terms.options!.map((way) => way.id))('cannot be written down: %s', (way) => {
    expect(writeChoice(terms, way)).toEqual(choiceRefusal);
    expect(choiceRefusal).toMatchObject({
      code: 'UNKNOWN_FIELD',
      message: 'unknown field "chosen" in payload',
    });
    expect(readTerms(terms)).toEqual({ ok: true, digest: termsDigest });
  });
});

/* "Route does not route": the four places printed as empty are refused by name. */
it('has no field for a choice, a rate, a conversion or a transfer', () => {
  expect(notWritten.map(({ code, message }) => [code, message])).toEqual([
    ['UNKNOWN_FIELD', 'unknown field "chosen" in payload'],
    ['UNKNOWN_FIELD', 'unknown field "rate" in option'],
    ['UNKNOWN_FIELD', 'unknown field "conversion" in requestedReceive'],
    ['UNKNOWN_FIELD', 'unknown field "transfer" in payload'],
  ]);
});

describe('two amounts', () => {
  it('needs the currency, and says why', () => {
    expect(readOwed(euroInvoice, OWED.value, OWED.currency).ok).toBe(true);
    expect(readOwed(euroInvoice, OWED.value)).toEqual({
      ok: false,
      code: 'MALFORMED',
      message:
        'commercialAmount.currency is required, so it cannot be mistaken for the settlement amount',
    });
  });

  /* INV-0045 is billed in Canton Coin everywhere, so it cannot owe euros here. */
  it('belong to another invoice', () => {
    expect(euroInvoice.reference).toBe('INV-0046');
    expect(euroInvoice.requestedReceive.amount).not.toBe(terms.requestedReceive.amount);
    expect(terms.commercialAmount).toBeUndefined();
  });
});

/* The one payment every page tells. Another value here is another story. */
describe('INV-0045', () => {
  it('is the request the whole site prints', () => {
    expect(terms).toMatchObject({ reference: 'INV-0045', dueDate: '2026-08-31' });
    expect(terms.requestedReceive.amount).toBe('1250.00');
    expect(terms.requirementDefs).toHaveLength(2);
    expect(termsDigest).toMatch(/^8bbedc49.*b63fac78$/);
  });

  it('settled one day late, and no evidence makes up for that', () => {
    expect(dayShown(SETTLED_AT)).toBe('1 Sep 2026');
    const last = Date.parse(terms.dueDate!);
    expect(Date.parse(SETTLED_AT.slice(0, 10)) - last).toBe(86_400_000);
    expect(settledRead).toEqual({
      readiness: 'requires-review',
      status: {
        amount: 'exact',
        timing: 'late',
        instrument: 'match',
        receiver: 'match',
        policy: 'satisfied',
      },
    });
  });

  it('is asked about on the day it was offered, where the page says "had it"', () => {
    expect(dayShown(ON_TIME_AT)).toBe(offer.offered);
  });
});

describe('paid in full and on time', () => {
  it.each([
    [[], 'unknown', 'requires-review'],
    [[PURCHASE_ORDER], 'unknown', 'requires-review'],
    [[SECOND_APPROVER], 'unknown', 'requires-review'],
    [BOTH, 'satisfied', 'eligible-for-closure'],
  ])('with evidence for %j the conditions are %s', (given, policy, readiness) => {
    const r = readPaid(terms, ON_TIME_AT, given);
    expect(r.readiness).toBe(readiness);
    expect(r.status).toEqual({
      amount: 'exact',
      timing: 'on-time',
      instrument: 'match',
      receiver: 'match',
      policy,
    });
  });

  /* The page says every condition counts, whichever way was used. */
  it('reads no way to pay', () => {
    const noWays = { ...terms, options: [] };
    expect(readPaid(noWays, ON_TIME_AT, [PURCHASE_ORDER]).readiness).toBe('requires-review');
  });
});

describe('the printed result', () => {
  const { options, requirementDefs } = terms;

  it('is what the sample returned, whole, with every entry on its own line', () => {
    expect(returned).toEqual({ options, requirementDefs });
    const text = returnedText(returned);
    expect(JSON.parse(text)).toEqual(returned);
    for (const { id } of [...options!, ...requirementDefs!]) {
      expect(text).toContain(`\n    { "id": "${id}", `);
    }
  });

  /* The page says which day it was read, and what a reader gets after the last. */
  it('belongs to the day the page names', () => {
    const request = { payload: terms };
    const code = sampleFor('route');
    expect(code).toContain(`as of ${dayShown(SAMPLE_CLOCK.toISOString())}`);
    expect(code).toContain(`new Date('${SAMPLE_CLOCK.toISOString().slice(0, 10)}')`);
    expect(sampleRead(request, SAMPLE_CLOCK)).toEqual(returned);
    expect(sampleRead(request, new Date(terms.expiry!))).toEqual(returned);
    expect(sampleRead(request, new Date('2026-10-01'))).toBe('EXPIRED');
    expect(() => returnedText('EXPIRED')).toThrow(/EXPIRED/);
  });
});
