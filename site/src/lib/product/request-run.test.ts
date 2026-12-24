/**
 * What the pages say about a request a reader broke or mistyped is what the
 * library answered, and a number is printed as the QR beside it carries it.
 */
import { describe, expect, it } from 'vitest';
import { exampleInput } from '../front';
import { amountAdvice, breakPart, readBack, referenceInUri, runRequest } from './request-run';
import type { RequestInput } from './request-shape';

const input = JSON.parse(exampleInput) as RequestInput;

describe('the reference in the printed link', () => {
  it.each([
    ['INV-0045', 'INV-0045'],
    ['PO 4471/B', 'PO%204471%2FB'],
    ['A&reference=B', 'A%26reference%3DB'],
    ['İNV-0045', '%C4%B0NV-0045'],
  ])('%s is printed as the QR carries it', (typed, printed) => {
    const outcome = runRequest({ ...input, reference: typed });
    if (!outcome.ok) throw new Error(outcome.code);
    const { uri, qr } = outcome.artifact;
    expect(referenceInUri(uri)).toBe(printed);
    expect(qr.endsWith(`&reference=${printed}`)).toBe(true);
    expect(readBack(uri)).toBe(typed);
  });
});

describe('one broken part', () => {
  it('is refused for the version and the amount, and warned about the other two', () => {
    const said = (['version', 'amount', 'payee', 'registry'] as const).map((part) => {
      const { code, refused } = breakPart(input, part);
      return [code, refused];
    });
    expect(said).toEqual([
      ['UNKNOWN_VERSION', true],
      ['BAD_AMOUNT', true],
      ['RECIPIENT_NOT_A_PARTY_ID', false],
      ['INSTRUMENT_ADMIN_NOT_A_PARTY_ID', false],
    ]);
  });

  it('works on a request with no amount and a payee that is already wrong', () => {
    const bare: RequestInput = { ...input, payee: 'bob' };
    delete bare.amount;
    expect(breakPart(bare, 'amount').code).toBe('BAD_AMOUNT');
    expect(breakPart(bare, 'registry').code).toBe('INSTRUMENT_ADMIN_NOT_A_PARTY_ID');
  });
});

describe('advice on a refused amount', () => {
  it('only advises an amount the encoder takes', () => {
    for (const typed of ['1,250.00', '1 250.00', '12,500', '1250,00', '1,234,567.5']) {
      const advised = /Write it as (\S+),/.exec(amountAdvice(typed) ?? '')?.[1];
      expect(advised, typed).toBeDefined();
      expect(runRequest({ ...input, amount: typed }).ok, typed).toBe(false);
      expect(runRequest({ ...input, amount: advised! }).ok, typed).toBe(true);
    }
    expect(amountAdvice('a lot')).toBeNull();
  });
});
