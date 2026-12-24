import { describe, expect, it } from 'vitest';
import { toldOf, twinsOf } from './landing-verify';
import { uri } from './landing-page';
import { invoice } from './product/invoice-0045';
import { SAMPLE_CLOCK } from './product/request-shape';
import { answerFor, lineOf, partsOf } from './product/verify-line';
import { HIDDEN } from './product/verify-twins';

describe('the two numbers', () => {
  for (const hidden of HIDDEN) {
    it(`${hidden.name}: the copy differs by that one character and is told apart`, () => {
      const [real, copy] = twinsOf(invoice, hidden, SAMPLE_CLOCK);
      expect(real).toMatchObject({ number: 'INV-0045', ground: 'close', code: 'valid' });
      expect(copy.number).toBe(`INV-0045${hidden.char}`);
      expect(copy.says).toContain(
        `Character 9 is a ${hidden.name.toLowerCase()}, ${hidden.point}.`,
      );
      /* The one the draft lets through is shown as let through. */
      expect([copy.ground, copy.code]).toEqual(
        hidden.id === 'nbsp' ? ['look', 'valid'] : ['open', 'INVISIBLE_CHARACTER'],
      );
    });
  }
});

describe('the answer to a line', () => {
  const told = (part: Parameters<typeof toldOf>[1]) =>
    toldOf(answerFor(lineOf(partsOf(uri, part)), SAMPLE_CLOCK), part);
  it('takes its ground from the outcome', () => {
    expect(told(null).ground).toBe('close');
    expect(told('payee').ground).toBe('look');
    expect(told('amount').ground).toBe('open');
  });
  it('says what a pass cannot know when only the number changed', () => {
    expect(told('number')).toMatchObject({ word: 'Passes', code: 'valid' });
    expect(told('number').why).toContain('cannot know which invoice');
  });
  it('never calls anything safe', () => {
    for (const p of [null, 'scheme', 'payee', 'asset', 'amount', 'number', 'until'] as const)
      expect(JSON.stringify(told(p))).not.toMatch(/safe|secure|trusted/i);
  });
});
