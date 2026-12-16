import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { splitInstrument } from './instrument';
import { validate } from './validate';

const CC = 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a';

describe('splitInstrument splits at the first separator', () => {
  it('splits a plain admin/id', () => {
    expect(splitInstrument(`${CC}/Amulet`)).toEqual({ admin: CC, id: 'Amulet' });
  });

  it('keeps every later separator in the id', () => {
    expect(splitInstrument(`${CC}/a/b`)).toEqual({ admin: CC, id: 'a/b' });
  });

  it('never returns an admin containing a separator', () => {
    /* The input that made the two splitters disagree: a separator in front of a
       real admin. The admin is what comes before the FIRST one. */
    expect(splitInstrument(`x/${CC}/Amulet`)).toEqual({ admin: 'x', id: `${CC}/Amulet` });
  });

  it('returns undefined with no separator, and empty parts as they are', () => {
    expect(splitInstrument('Amulet')).toBeUndefined();
    expect(splitInstrument('/Amulet')).toEqual({ admin: '', id: 'Amulet' });
    expect(splitInstrument(`${CC}/`)).toEqual({ admin: CC, id: '' });
  });

  it('is the inverse of joining an admin without a separator to any id', () => {
    fc.assert(
      fc.property(
        fc.string().filter((a) => !a.includes('/')),
        fc.string(),
        (admin, id) => {
          expect(splitInstrument(`${admin}/${id}`)).toEqual({ admin, id });
        },
      ),
    );
  });
});

describe('validate() checks the admin splitInstrument returns', () => {
  const transfer = (instrument: string) => ({
    version: '0.1',
    type: 'transfer',
    recipient: `alice::1220${'a'.repeat(64)}`,
    instrument,
  });

  it('accepts a full party before the first separator, whatever follows', () => {
    const r = validate(transfer(`${CC}/Amulet/x`));
    expect(r.valid && (r.warnings ?? []).map((w) => w.code)).toEqual([]);
  });

  it('warns when the text before the first separator is not a party', () => {
    const r = validate(transfer(`x/${CC}/Amulet`));
    expect(r.valid && (r.warnings ?? []).map((w) => w.code)).toEqual([
      'INSTRUMENT_ADMIN_NOT_A_PARTY_ID',
    ]);
  });
});
