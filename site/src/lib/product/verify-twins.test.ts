import { describe, expect, it } from 'vitest';
import { invoice } from './invoice-0045';
import { SAMPLE_CLOCK } from './request-shape';
import {
  HIDDEN,
  aboutCopy,
  cellsOf,
  checkReference,
  checkReference01,
  verdictOf,
} from './verify-twins';

const good = invoice.reference!;
const by = (id: string) => HIDDEN.find((h) => h.id === id)!;

describe('the two slips', () => {
  it('passes the invoice as written', () => {
    expect(checkReference(invoice, good, SAMPLE_CLOCK).valid).toBe(true);
  });

  for (const id of ['zwsp', 'shy', 'bom']) {
    it(`refuses ${id} by name and gives it another identifier`, () => {
      const h = by(id);
      const a = checkReference(invoice, good + h.char, SAMPLE_CLOCK);
      expect(a).toMatchObject({ valid: false, code: 'INVISIBLE_CHARACTER' });
      expect(a.valid ? '' : a.message).toContain(`payload.reference contains ${h.point}`);
      expect(a.digest).not.toBe(checkReference(invoice, good, SAMPLE_CLOCK).digest);
    });
  }

  it('lets the no-break space through, which the page says out loud', () => {
    const a = checkReference(invoice, good + by('nbsp').char, SAMPLE_CLOCK);
    expect(a.valid).toBe(true);
    expect(a.digest).not.toBe(checkReference(invoice, good, SAMPLE_CLOCK).digest);
  });

  it('prints the answer it was given, on the slip and beside the choice', () => {
    const on = (id: string) => checkReference(invoice, good + by(id).char, SAMPLE_CLOCK);
    for (const id of ['zwsp', 'shy', 'bom']) {
      expect(verdictOf(on(id))).toEqual({ word: 'Refused', code: 'INVISIBLE_CHARACTER' });
      expect(aboutCopy(on(id), false)).toBe('The 0.2 draft check refuses the copy.');
      expect(aboutCopy(on(id), true)).toBe('The 0.2 draft check refuses it.');
    }
    expect(verdictOf(on('nbsp'))).toEqual({ word: 'Passes', code: 'valid' });
    expect(aboutCopy(on('nbsp'), false)).toBe('The copy gets past the check too.');
    expect(aboutCopy(on('nbsp'), true)).toBe('It gets past the check too.');
  });

  it('is a rule of the draft: the 0.1 check accepts all of them, and the invoice', () => {
    expect(checkReference01(invoice, good, SAMPLE_CLOCK)).toBe('valid');
    for (const h of HIDDEN) {
      expect(checkReference01(invoice, good + h.char, SAMPLE_CLOCK), h.id).toBe('valid');
    }
  });

  it('opens into eight cells and nine, naming only the one that draws nothing', () => {
    expect(cellsOf(good)).toHaveLength(8);
    const nine = cellsOf(good + by('zwsp').char);
    expect(nine).toHaveLength(9);
    expect(nine.filter((c) => c.point)).toEqual([{ char: '\u200B', point: 'U+200B' }]);
  });
});
