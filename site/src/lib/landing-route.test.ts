import { describe, expect, it } from 'vitest';
import { changed, gatesAt, heightsOf, movedOf, openAt, paidTold } from './landing-route';
import {
  ON_TIME_AT,
  PURCHASE_ORDER,
  SECOND_APPROVER,
  SETTLED_AT,
  terms,
  termsDigest,
} from './product/route-request';
import { readTerms, withNeeds, writeChoice, writeWord } from './product/route-terms';

const digestOf = (t: typeof terms): string => {
  const r = readTerms(t);
  if (!r.ok) throw new Error(r.message);
  return r.digest;
};

describe('the gates', () => {
  it('stand closed at the start and open at the end', () => {
    expect(Object.values(gatesAt(0))).toEqual([0, 0, 0, 0, 0]);
    expect(Object.values(gatesAt(1))).toEqual([1, 1, 1, 1, 1]);
    expect([openAt(0), openAt(0.48), openAt(1)]).toEqual([0, 1, 2]);
  });
  it('never let an arrow past a gate that is still shut', () => {
    for (let k = 0; k <= 1; k += 0.01) {
      const g = gatesAt(k);
      if (g.standard > 0 || g.toSecond > 0) expect(g.first).toBeGreaterThan(0.5);
      if (g.sameDay > 0) expect(g.second).toBeGreaterThan(0.45);
    }
  });
});

describe('the identifier', () => {
  it('is drawn to its own 64 values', () => {
    const h = heightsOf(termsDigest);
    expect(h).toHaveLength(64);
    expect(h[0]).toBeCloseTo(Number.parseInt(termsDigest[0]!, 16) / 15);
    expect(Math.min(...h)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...h)).toBeLessThanOrEqual(1);
  });
  it('stays put when a way is chosen, because the choice is refused', () => {
    for (const { id } of terms.options!) {
      const answer = writeChoice(terms, id);
      expect(answer).toMatchObject({ ok: false, code: 'UNKNOWN_FIELD' });
      if (!answer.ok)
        expect(movedOf(termsDigest, digestOf(terms), answer)).toMatchObject({
          same: true,
          head: 'Nothing moved.',
        });
    }
  });
  it('moves when a way asks for something else, and comes back when it does not', () => {
    const other = withNeeds(terms, 'standard', [PURCHASE_ORDER, SECOND_APPROVER]);
    const n = changed(termsDigest, digestOf(other));
    expect(n).toBeGreaterThan(40);
    expect(movedOf(termsDigest, digestOf(other)).head).toBe(`${n} of 64 changed.`);
    /* The order somebody pressed them in is not part of the terms. */
    expect(withNeeds(other, 'same-day', [SECOND_APPROVER, PURCHASE_ORDER]).options![1]).toEqual(
      terms.options![1],
    );
    expect(
      movedOf(termsDigest, digestOf(withNeeds(other, 'standard', [PURCHASE_ORDER]))).same,
    ).toBe(true);
  });
  it('accepts every combination the page offers', () => {
    const sets = [[], [PURCHASE_ORDER], [SECOND_APPROVER], [PURCHASE_ORDER, SECOND_APPROVER]];
    for (const a of sets)
      for (const b of sets)
        expect(readTerms(withNeeds(withNeeds(terms, 'standard', a), 'same-day', b)).ok).toBe(true);
  });
});

it('no word beside a condition is a field', () => {
  for (const word of ['approved', 'satisfied', 'confirmed', 'waived'])
    expect(writeWord(terms, SECOND_APPROVER, word)).toEqual({
      ok: false,
      code: 'UNKNOWN_FIELD',
      message: `unknown field "${word}" in requirementDef`,
    });
});

describe('after it is paid', () => {
  const names = { [PURCHASE_ORDER]: 'the number', [SECOND_APPROVER]: 'the approval' };
  it('counts both conditions, and names the ones nobody vouched for', () => {
    expect(paidTold(terms, ON_TIME_AT, [], names).why).toBe(
      'Nobody has vouched for the number or the approval.',
    );
    expect(paidTold(terms, ON_TIME_AT, [PURCHASE_ORDER], names)).toMatchObject({
      ground: 'look',
      why: 'Nobody has vouched for the approval.',
    });
    expect(paidTold(terms, ON_TIME_AT, Object.keys(names), names)).toMatchObject({
      ground: 'close',
      code: 'eligible-for-closure',
    });
  });
  it('lets no yes make up for a late payment', () => {
    expect(paidTold(terms, SETTLED_AT, Object.keys(names), names)).toMatchObject({
      ground: 'look',
      why: 'It came a day late, and no yes makes up for that.',
    });
  });
});
