import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { PayvolError } from './types';
import { decode, encode, percentDecode, percentEncode } from './uri';
import type { TransactionPayvol, TransferPayvol } from './types';

describe('percentEncode / percentDecode', () => {
  it('encodes only the RFC 3986 unreserved set verbatim', () => {
    expect(percentEncode('AZaz09-._~')).toBe('AZaz09-._~');
    expect(percentEncode(' ')).toBe('%20');
    expect(percentEncode(':')).toBe('%3A');
    // Sub-delims that encodeURIComponent leaves alone — we encode them (determinism).
    expect(percentEncode("!*'()")).toBe('%21%2A%27%28%29');
    expect(percentEncode('é')).toBe('%C3%A9');
  });

  it("does not treat '+' as a space (round-trips literally)", () => {
    expect(percentEncode('a+b')).toBe('a%2Bb');
    expect(percentDecode('a+b')).toBe('a+b');
    expect(percentDecode('%2B')).toBe('+');
  });

  it('rejects truncated or non-hex escapes', () => {
    expect(() => percentDecode('%2')).toThrow(PayvolError);
    expect(() => percentDecode('%ZZ')).toThrow(PayvolError);
  });

  it('rejects percent-escapes that decode to invalid UTF-8', () => {
    expect(() => percentDecode('%FF')).toThrowError(expect.objectContaining({ code: 'MALFORMED' }));
  });

  it('round-trips arbitrary unicode', () => {
    fc.assert(
      fc.property(fc.fullUnicodeString(), (s) => {
        expect(percentDecode(percentEncode(s))).toBe(s);
      }),
    );
  });
});

describe('encode (static transfer)', () => {
  it('pins the canonical field order and percent-encoding', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '125.00',
      reference: 'INV-2026-0042',
      expiry: '2026-07-01T00:00:00Z',
      label: 'Acme Ltd',
    };
    expect(encode(payvol)).toBe(
      'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=125.00' +
        '&reference=INV-2026-0042&expiry=2026-07-01T00%3A00%3A00Z&label=Acme%20Ltd',
    );
  });

  it('percent-encodes reserved characters and unicode in values', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '10',
      reason: 'Café & Bar 100%',
      message: 'a=b&c?d#e',
    };
    expect(encode(payvol)).toBe(
      'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=10' +
        '&reason=Caf%C3%A9%20%26%20Bar%20100%25&message=a%3Db%26c%3Fd%23e',
    );
  });

  it('omits absent optional fields', () => {
    const payvol: TransferPayvol = {
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      reference: 'INV-9',
      dueDate: '2026-07-01',
    };
    expect(encode(payvol)).toBe(
      'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&reference=INV-9&dueDate=2026-07-01',
    );
  });

  it('throws on missing structural fields', () => {
    expect(() =>
      encode({ version: '0.1', type: 'transfer', recipient: '', instrument: 'x' }),
    ).toThrow(PayvolError);
    expect(() =>
      encode({ version: '0.1', type: 'transfer', recipient: 'p', instrument: '' }),
    ).toThrow(PayvolError);
  });
});

describe('encode (dynamic transaction)', () => {
  it('emits the https URL verbatim after the scheme', () => {
    const payvol: TransactionPayvol = {
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/payvol/abc123',
    };
    expect(encode(payvol)).toBe('canton:https://pay.example.com/payvol/abc123');
  });

  it('does not serialize JSON-only fields (domains/signer/signature)', () => {
    const payvol: TransactionPayvol = {
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/x',
      domains: ['pay.example.com'],
      signer: 'payee::1220aabbcc',
      signature: 'AAAA',
    };
    expect(encode(payvol)).toBe('canton:https://pay.example.com/x');
  });

  it('throws on missing url', () => {
    expect(() => encode({ version: '0.1', type: 'transaction', url: '' })).toThrow(PayvolError);
  });

  it('throws UNKNOWN_TYPE on an unknown discriminant', () => {
    const bogus = { version: '0.1', type: 'donation', recipient: 'r' } as unknown as Parameters<
      typeof encode
    >[0];
    expect(() => encode(bogus)).toThrowError(expect.objectContaining({ code: 'UNKNOWN_TYPE' }));
  });
});

describe('decode', () => {
  it('parses a static transfer with the full field set', () => {
    expect(
      decode(
        'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=125.00' +
          '&reference=INV-2026-0042&expiry=2026-07-01T00%3A00%3A00Z&label=Acme%20Ltd',
      ),
    ).toEqual({
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '125.00',
      reference: 'INV-2026-0042',
      expiry: '2026-07-01T00:00:00Z',
      label: 'Acme Ltd',
    });
  });

  it('parses a dynamic transaction (https and, structurally, http)', () => {
    expect(decode('canton:https://pay.example.com/payvol/abc123')).toEqual({
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/payvol/abc123',
    });
    // http is parsed structurally; validate() flags BAD_URL_SCHEME later.
    expect(decode('canton:http://pay.example.com/x')).toEqual({
      version: '0.1',
      type: 'transaction',
      url: 'http://pay.example.com/x',
    });
  });

  it('accepts the web+canton: scheme', () => {
    expect(decode('web+canton:payee%3A%3A1220aabbcc?instrument=coin-xyz')).toEqual({
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
    });
  });

  it('ignores unknown query keys (forward compatibility)', () => {
    expect(decode('canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&foo=bar&amount=5')).toEqual({
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '5',
    });
  });

  it('throws structural errors with stable codes', () => {
    expect(() => decode('canton:payee%3A%3A1220aabbcc')).toThrowError(
      expect.objectContaining({ code: 'MISSING_INSTRUMENT' }),
    );
    expect(() => decode('canton:?instrument=coin-xyz')).toThrowError(
      expect.objectContaining({ code: 'MISSING_RECIPIENT' }),
    );
    expect(() => decode('canton:payee%ZZ?instrument=coin-xyz')).toThrowError(
      expect.objectContaining({ code: 'MALFORMED' }),
    );
    expect(() => decode('ethereum:0xabc')).toThrowError(
      expect.objectContaining({ code: 'MALFORMED' }),
    );
    expect(() => decode('canton:' + 'a'.repeat(9000))).toThrowError(
      expect.objectContaining({ code: 'INPUT_TOO_LARGE' }),
    );
  });

  it('normalizes predictably on re-encode (drops unknown keys, fixes order)', () => {
    const input = 'canton:payee%3A%3A1220aabbcc?amount=5&foo=bar&instrument=coin-xyz';
    expect(encode(decode(input))).toBe('canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=5');
  });
});

describe('round-trip stability (decode ∘ encode = id over URI-expressible Payvols)', () => {
  const stripUndefined = <T extends Record<string, unknown>>(o: T): T =>
    Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

  const optional = fc.option(fc.fullUnicodeString({ maxLength: 40 }), { nil: undefined });

  const transferArb = fc
    .record({
      recipient: fc.fullUnicodeString({ minLength: 1, maxLength: 40 }),
      instrument: fc.fullUnicodeString({ minLength: 1, maxLength: 40 }),
      amount: optional,
      reason: optional,
      reference: optional,
      expiry: optional,
      dueDate: optional,
      label: optional,
      message: optional,
    })
    .map((fields) => stripUndefined({ version: '0.1', type: 'transfer' as const, ...fields }));

  const transactionArb = fc
    .webUrl()
    .filter((u) => /^https?:\/\//i.test(u))
    .map((url) => ({ version: '0.1', type: 'transaction' as const, url }));

  it('round-trips static transfers', () => {
    fc.assert(
      fc.property(transferArb, (payvol) => {
        expect(decode(encode(payvol))).toEqual(payvol);
      }),
    );
  });

  it('round-trips dynamic transactions', () => {
    fc.assert(
      fc.property(transactionArb, (payvol) => {
        expect(decode(encode(payvol))).toEqual(payvol);
      }),
    );
  });
});
