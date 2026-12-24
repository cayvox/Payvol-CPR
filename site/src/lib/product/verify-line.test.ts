import { describe, expect, it } from 'vitest';
import { exampleRequest } from '../front';
import {
  answerFor,
  answerWithPayee,
  answerWithSignature,
  asSignature,
  lineOf,
  partsOf,
  shortIds,
  type PartOfLine,
} from './verify-line';

const uri = exampleRequest.uri;
const input = {
  payee: exampleRequest.payee,
  instrumentAdmin: exampleRequest.instrument.admin,
  instrumentId: exampleRequest.instrument.id,
  amount: exampleRequest.amount!,
  reference: exampleRequest.reference!,
};
const now = new Date('2026-09-01T00:00:00Z');

describe('the line, spoiled one part at a time', () => {
  it('is the encoder’s own line when nothing is spoiled', () => {
    expect(lineOf(partsOf(uri, null))).toBe(uri);
    expect(answerFor(uri, now).outcome).toBe('valid');
  });

  const expected: Record<PartOfLine, [string, string, string]> = {
    scheme: ['wallet:', 'refused', 'MALFORMED'],
    payee: ['northwind-supply', 'warned', 'RECIPIENT_NOT_A_PARTY_ID'],
    asset: ['', 'refused', 'MISSING_INSTRUMENT'],
    amount: ['1,250.00', 'refused', 'BAD_AMOUNT'],
    number: ['INV-0054', 'valid', 'valid'],
    until: ['2026-08-31T23%3A59%3A59Z', 'refused', 'EXPIRED'],
  };
  for (const [id, [value, outcome, code]] of Object.entries(expected)) {
    it(`${id} becomes "${value}" and gives ${code}`, () => {
      const parts = partsOf(uri, id as PartOfLine);
      expect(parts.find((p) => p.id === id)!.value).toBe(value);
      const a = answerFor(lineOf(parts), now);
      expect([a.outcome, a.code]).toEqual([outcome, code]);
    });
    it(`${id} leaves every other part as it was`, () => {
      const rest = (spoiled: PartOfLine | null) => partsOf(uri, spoiled).filter((p) => p.id !== id);
      expect(rest(id as PartOfLine)).toEqual(rest(null));
    });
  }

  it('shortens both fingerprints for the eye, and nothing else', () => {
    const [, payee, asset, amount] = partsOf(uri, null).map((p) => shortIds(p.value));
    expect(payee).toBe('northwind-supply%3A%3A12200000…0000');
    expect(asset).toMatch(/^DSO%3A%3A1220[0-9a-f]{4}…[0-9a-f]{4}%2FAmulet$/);
    expect(amount).toBe('1250.00');
  });

  it('prints a warning’s first sentence, whole and unaltered', () => {
    expect(answerFor(lineOf(partsOf(uri, 'payee')), now).message).toBe(
      'recipient "northwind-supply" is not a Canton party id, so no wallet can pay it.',
    );
  });
});

describe('what a pass does not mean', () => {
  it('a request paid to another account passes with no warning', () => {
    const other = `northwind-supply::1220${'0123456789abcdef'.repeat(4)}`;
    expect(other).not.toBe(input.payee);
    expect(answerWithPayee({ ...input, label: 'Northwind Supply' }, other)).toEqual({
      valid: true,
      signatureVerified: 'absent',
      warnings: [],
    });
  });

  it('any words at all, sent as a signature, are reported as not checked', () => {
    for (const words of ['trust me, it’s fine', 'a', 'ödeme 💙', ' ']) {
      const signature = asSignature(words);
      expect(Buffer.from(signature, 'base64').toString('utf8')).toBe(words);
      expect(answerWithSignature(input, signature)).toEqual({
        valid: true,
        signatureVerified: 'not-checked',
        warnings: [],
      });
    }
  });

  it('nothing written is no signature', () => {
    expect(answerWithSignature(input, asSignature('')).signatureVerified).toBe('absent');
  });
});
