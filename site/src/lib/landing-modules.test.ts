import { describe, expect, it } from 'vitest';
import { exampleInput } from './front';
import { PASSED, checkAmount, differing } from './landing-modules';

const base = JSON.parse(exampleInput) as Parameters<typeof checkAmount>[0];

describe('the amount a reader types', () => {
  it('is let through when it is an exact decimal', () => {
    expect(checkAmount(base, '1250.00')).toEqual({ ok: true, ...PASSED });
  });
  it.each(['1250,00', '1.25e3', '-1250', '12 50', 'abc'])('is refused as %s', (amount) => {
    expect(checkAmount(base, amount)).toMatchObject({ ok: false, code: 'BAD_AMOUNT' });
  });
  it('is asked for when there is none', () => {
    expect(checkAmount(base, '').ok).toBe(false);
  });
});

describe('a sum held against another', () => {
  const off = (paid: string) =>
    differing('1,250.00', paid)
      .filter((p) => p.off)
      .map((p) => p.text);
  it('marks nothing when they are the same', () => expect(off('1,250.00')).toEqual([]));
  it('marks only what differs, from the right', () => {
    expect(off('1,249.99')).toEqual(['49', '99']);
    expect(off('1,500.00')).toEqual(['50']);
    expect(off('625.00')).toEqual(['625']);
  });
  it('loses no character', () => {
    expect(
      differing('1,250.00', '1,249.99')
        .map((p) => p.text)
        .join(''),
    ).toBe('1,249.99');
  });
});
