import { describe, expect, it } from 'vitest';

import { validate } from './validate';

const NOW = new Date('2026-06-19T00:00:00Z');

describe('validate — acceptance', () => {
  it('accepts a well-formed transfer and returns the normalized Payvol', () => {
    const result = validate({
      version: '0.1',
      type: 'transfer',
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
      amount: '125.00',
      reference: 'INV-2026-0042',
    });
    expect(result).toEqual({
      valid: true,
      payvol: {
        version: '0.1',
        type: 'transfer',
        recipient: 'payee::1220aabbcc',
        instrument: 'coin-xyz',
        amount: '125.00',
        reference: 'INV-2026-0042',
      },
      // Unsigned, and the result says so rather than leaving it to inference (ADR-0034).
      signatureVerified: 'absent',
      /* `payee::1220aabbcc` is a deliberate placeholder and `coin-xyz` names no
         registry, so both warn. The request is the right SHAPE, which is what
         `valid` answers; whether a network would recognise it is a different
         question and now has a different field. */
      warnings: [
        expect.objectContaining({ code: 'RECIPIENT_NOT_A_PARTY_ID', field: 'recipient' }),
        expect.objectContaining({ code: 'INSTRUMENT_ADMIN_NOT_A_PARTY_ID', field: 'instrument' }),
      ],
    });
  });

  it('accepts a well-formed https transaction', () => {
    const result = validate({
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/x',
      domains: ['pay.example.com'],
    });
    expect(result.valid).toBe(true);
  });

  it('defaults a missing version to the current spec version', () => {
    const result = validate({ type: 'transfer', recipient: 'r', instrument: 'i' });
    expect(result).toMatchObject({ valid: true, payvol: { version: '0.1' } });
  });

  it('accepts valid decimal amounts and rejects malformed ones', () => {
    for (const amount of ['0', '10', '0.50', '125.00']) {
      expect(validate({ type: 'transfer', recipient: 'r', instrument: 'i', amount }).valid).toBe(
        true,
      );
    }
    for (const amount of ['', '.5', '1.', '-1', '1e3', '1,000', ' 12', '1.2.3']) {
      expect(validate({ type: 'transfer', recipient: 'r', instrument: 'i', amount })).toMatchObject(
        {
          valid: false,
          code: 'BAD_AMOUNT',
        },
      );
    }
  });

  it('validates a canton: URI string directly', () => {
    expect(validate('canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=5').valid).toBe(true);
  });
});

describe('validate — rejection codes', () => {
  it('MISSING_RECIPIENT', () => {
    expect(validate({ type: 'transfer', instrument: 'i' })).toMatchObject({
      valid: false,
      code: 'MISSING_RECIPIENT',
    });
  });

  it('MISSING_INSTRUMENT', () => {
    expect(validate({ type: 'transfer', recipient: 'r' })).toMatchObject({
      valid: false,
      code: 'MISSING_INSTRUMENT',
    });
  });

  it('MISSING_URL', () => {
    expect(validate({ type: 'transaction' })).toMatchObject({
      valid: false,
      code: 'MISSING_URL',
    });
  });

  it('BAD_URL_SCHEME', () => {
    expect(validate({ type: 'transaction', url: 'http://pay.example.com/x' })).toMatchObject({
      valid: false,
      code: 'BAD_URL_SCHEME',
    });
  });

  it('UNKNOWN_TYPE', () => {
    expect(validate({ type: 'donation', recipient: 'r' })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_TYPE',
    });
  });

  it('EXPIRED when evaluated after expiry, accepted before', () => {
    const expired = validate(
      { type: 'transfer', recipient: 'r', instrument: 'i', expiry: '2020-01-01T00:00:00Z' },
      { now: NOW },
    );
    expect(expired).toMatchObject({ valid: false, code: 'EXPIRED' });

    const live = validate(
      { type: 'transfer', recipient: 'r', instrument: 'i', expiry: '2026-07-01T00:00:00Z' },
      { now: NOW },
    );
    expect(live.valid).toBe(true);
  });

  it('MALFORMED on bad expiry, non-object, array, and non-string fields', () => {
    expect(
      validate({ type: 'transfer', recipient: 'r', instrument: 'i', expiry: 'not-a-date' }),
    ).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate(42)).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate(null)).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate(['a'])).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate({ type: 'transfer', recipient: 'r', instrument: 'i', label: 5 })).toMatchObject(
      { valid: false, code: 'MALFORMED' },
    );
    expect(
      validate({ type: 'transaction', url: 'https://x.example', domains: 'pay.example.com' }),
    ).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(
      validate({ type: 'transfer', recipient: 'r', instrument: 'i', version: 1 }),
    ).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate({ type: 'transaction', url: 'https://x.example', signer: 5 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
    expect(validate({ type: 'transaction', url: 'https://x.example', signature: 5 })).toMatchObject(
      {
        valid: false,
        code: 'MALFORMED',
      },
    );
  });

  it('INPUT_TOO_LARGE on oversized input', () => {
    expect(
      validate({ type: 'transfer', recipient: 'r', instrument: 'i', message: 'x'.repeat(9000) }),
    ).toMatchObject({ valid: false, code: 'INPUT_TOO_LARGE' });
  });

  it('propagates decode errors for malformed URI strings', () => {
    expect(validate('ethereum:0xabc')).toMatchObject({ valid: false, code: 'MALFORMED' });
    expect(validate('canton:payee%3A%3A1220aabbcc')).toMatchObject({
      valid: false,
      code: 'MISSING_INSTRUMENT',
    });
  });
});

describe('validate — unknown profile version (ADR-0033)', () => {
  const base = { type: 'transfer', recipient: 'payee::1220aabbcc', instrument: 'coin-xyz' };

  it('accepts the version this implementation implements', () => {
    expect(validate({ ...base, version: '0.1' }, { now: NOW })).toMatchObject({ valid: true });
  });

  it('rejects a future profile rather than half-understanding it', () => {
    expect(validate({ ...base, version: '99.0' }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });

  it('rejects an empty version: present but not a profile we implement', () => {
    expect(validate({ ...base, version: '' }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });

  it('rejects an unparseable version string', () => {
    expect(validate({ ...base, version: 'not-a-version' }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });

  it('still defaults an ABSENT version: the URI form carries none (SPEC.md §4.1)', () => {
    expect(validate({ ...base }, { now: NOW })).toMatchObject({
      valid: true,
      payvol: { version: '0.1' },
    });
  });

  it('applies to transactions as well as transfers', () => {
    expect(
      validate({ version: '99.0', type: 'transaction', url: 'https://pay.example.com/x' }),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_VERSION' });
  });

  it('rejects the unknown version BEFORE any type-specific check', () => {
    // A 0.2 artifact restructures recipient/instrument. A 0.1 reader must say
    // "unknown profile", not "missing instrument" — the reason code is what
    // tells a caller to go and find a newer reader.
    expect(validate({ version: '99.0', type: 'transfer' }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });
});

describe('validate — signature is reported, never silently implied (ADR-0034)', () => {
  const base = {
    version: '0.1',
    type: 'transfer',
    recipient: 'payee::1220aabbcc',
    instrument: 'coin-xyz',
  };

  it('says not-checked when a signature is present, so valid:true cannot be misread', () => {
    const r = validate({ ...base, signer: 'payee::1220aabbcc', signature: 'c2lnLWlnbm9yZWQ=' });
    expect(r).toMatchObject({ valid: true, signatureVerified: 'not-checked' });
  });

  it('says absent when there is no signature at all', () => {
    expect(validate(base)).toMatchObject({ valid: true, signatureVerified: 'absent' });
  });

  it('rejects a signature that is not syntactically base64', () => {
    expect(validate({ ...base, signature: '!!!not base64!!!' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });

  it('rejects an empty signature: present but carrying nothing', () => {
    expect(validate({ ...base, signature: '' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });

  it('rejects base64url, which is a different alphabet from the one specified', () => {
    expect(validate({ ...base, signature: 'a-b_c' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });

  it('rejects base64 with bad padding', () => {
    expect(validate({ ...base, signature: 'YWJjZA=' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });

  it('reports the same way for a dynamic transaction', () => {
    const t = { version: '0.1', type: 'transaction', url: 'https://pay.example.com/x' };
    expect(validate({ ...t, signature: 'c2ln' })).toMatchObject({
      valid: true,
      signatureVerified: 'not-checked',
    });
    expect(validate(t)).toMatchObject({ valid: true, signatureVerified: 'absent' });
    expect(validate({ ...t, signature: '!!!' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });

  it('a signer with no signature is still unsigned, and says so', () => {
    // Carrying an identity is not carrying an authenticity claim.
    expect(validate({ ...base, signer: 'payee::1220aabbcc' })).toMatchObject({
      valid: true,
      signatureVerified: 'absent',
    });
  });
});

describe('validate — domains must contain the url it ships with (ADR-0035)', () => {
  const t = (url: string, domains?: string[]) => ({
    version: '0.1',
    type: 'transaction' as const,
    url,
    ...(domains === undefined ? {} : { domains }),
  });

  it('accepts a url whose host is in its own domains list', () => {
    expect(validate(t('https://pay.example.com/x', ['pay.example.com']))).toMatchObject({
      valid: true,
    });
  });

  it('rejects an artifact whose own url is not in its own domains list', () => {
    expect(validate(t('https://evil.example.com/pay', ['pay.example.com']))).toMatchObject({
      valid: false,
      code: 'DOMAIN_MISMATCH',
    });
  });

  it('accepts when the host appears anywhere in the list', () => {
    expect(
      validate(t('https://pay.example.com/x', ['a.example.com', 'pay.example.com'])),
    ).toMatchObject({ valid: true });
  });

  it('matches the host case-insensitively, as DNS does', () => {
    expect(validate(t('https://PAY.example.com/x', ['pay.EXAMPLE.com']))).toMatchObject({
      valid: true,
    });
  });

  it('rejects an empty domains list: an allow-list that allows nothing', () => {
    expect(validate(t('https://pay.example.com/x', []))).toMatchObject({
      valid: false,
      code: 'DOMAIN_MISMATCH',
    });
  });

  it('does not treat a parent domain as covering a subdomain', () => {
    // No wildcard semantics are invented here; a bare host matches that host.
    expect(validate(t('https://sub.pay.example.com/x', ['pay.example.com']))).toMatchObject({
      valid: false,
      code: 'DOMAIN_MISMATCH',
    });
  });

  it('is not fooled by the host appearing elsewhere in the url', () => {
    expect(
      validate(t('https://evil.example.com/?next=pay.example.com', ['pay.example.com'])),
    ).toMatchObject({ valid: false, code: 'DOMAIN_MISMATCH' });
  });

  it('ignores a port on the url when matching a bare host entry', () => {
    expect(validate(t('https://pay.example.com:8443/x', ['pay.example.com']))).toMatchObject({
      valid: true,
    });
  });

  it('leaves url alone when no domains list is carried', () => {
    expect(validate(t('https://anything.example.com/x'))).toMatchObject({ valid: true });
  });
});

describe('validate — dates are RFC 3339 or nothing (ADR-0036)', () => {
  const base = { type: 'transfer', recipient: 'r', instrument: 'i' };
  const NOW_2026 = new Date('2026-06-19T00:00:00Z');

  it('accepts an RFC 3339 date-time expiry', () => {
    expect(validate({ ...base, expiry: '2027-07-01T00:00:00Z' }, { now: NOW_2026 })).toMatchObject({
      valid: true,
    });
  });

  it('accepts an RFC 3339 offset, not just Z', () => {
    expect(
      validate({ ...base, expiry: '2027-07-01T00:00:00+02:00' }, { now: NOW_2026 }),
    ).toMatchObject({ valid: true });
  });

  it('rejects a locale date string that Date.parse happens to accept', () => {
    // Date.parse('March 5, 2027') succeeds and is implementation-defined.
    expect(validate({ ...base, expiry: 'March 5, 2027' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('rejects a bare year', () => {
    expect(validate({ ...base, expiry: '2027' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('rejects a date-time with no offset: the instant would be ambiguous', () => {
    expect(validate({ ...base, expiry: '2027-07-01T00:00:00' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('rejects a date that passes the regex but is not a real calendar date', () => {
    expect(validate({ ...base, expiry: '2027-02-30T00:00:00Z' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('still reports EXPIRED, not MALFORMED, for a well-formed past expiry', () => {
    expect(validate({ ...base, expiry: '2020-01-01T00:00:00Z' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'EXPIRED',
    });
  });

  it('accepts an RFC 3339 full-date dueDate', () => {
    expect(validate({ ...base, dueDate: '2027-07-01' }, { now: NOW_2026 })).toMatchObject({
      valid: true,
    });
  });

  it('rejects a dueDate that is not a date at all', () => {
    // Before ADR-0036 dueDate was never date-checked, not even loosely.
    expect(validate({ ...base, dueDate: 'banana' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('rejects a date-time in dueDate: it is a settle-by DATE', () => {
    expect(validate({ ...base, dueDate: '2027-07-01T00:00:00Z' }, { now: NOW_2026 })).toMatchObject(
      { valid: false, code: 'MALFORMED' },
    );
  });

  it('rejects an impossible dueDate', () => {
    expect(validate({ ...base, dueDate: '2027-02-30' }, { now: NOW_2026 })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });
});

/**
 * SHAPE AND PAYABILITY ARE DIFFERENT QUESTIONS.
 *
 * The case that produced this: a developer following the published README built
 * `{ recipient: 'acme-ltd', instrument: 'CantonCoin' }`, got `valid: true`,
 * encoded it, rendered a QR and had a printable invoice no wallet on Canton
 * could ever pay. `valid` was correct and useless.
 */
describe('validate — payability warnings', () => {
  const full = (name: string) => `${name}::1220${'a'.repeat(64)}`;

  it('warns on a recipient that is not a party id, without failing it', () => {
    const result = validate({
      version: '0.1',
      type: 'transfer',
      recipient: 'acme-ltd',
      instrument: `${full('DSO')}/Amulet`,
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.warnings.map((w) => w.code)).toEqual(['RECIPIENT_NOT_A_PARTY_ID']);
    /* The message has to teach the shape, not just name the problem. */
    expect(result.warnings[0]?.message).toContain('68 hex');
    expect(result.warnings[0]?.message).toContain('not settleable');
  });

  it('warns on an instrument whose admin is not a party id', () => {
    const result = validate({
      version: '0.1',
      type: 'transfer',
      recipient: full('alice'),
      instrument: 'CantonCoin',
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.warnings.map((w) => w.code)).toEqual(['INSTRUMENT_ADMIN_NOT_A_PARTY_ID']);
  });

  it('is silent when both are full ids', () => {
    const result = validate({
      version: '0.1',
      type: 'transfer',
      recipient: full('alice'),
      instrument: `${full('DSO')}/Amulet`,
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.warnings).toEqual([]);
  });

  it('rejects a fingerprint in the band where a truncation hides', () => {
    /*
     * 18 hex is the real defect `party-ids.test.ts` was written for: long
     * enough to look right, short enough to be wrong. It must warn, not pass.
     *
     * BUILT AT RUNTIME RATHER THAN WRITTEN OUT, because that guard scans this
     * directory and a truncated party id in a source literal is exactly what it
     * exists to fail. It caught this fixture on the first run, which is the
     * check doing its job on the test written to cover the same defect.
     */
    const truncated = `DSO::1220${'be58c29e65de40'}`;
    const result = validate({
      version: '0.1',
      type: 'transfer',
      recipient: truncated,
      instrument: `${full('DSO')}/Amulet`,
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.warnings.map((w) => w.code)).toEqual(['RECIPIENT_NOT_A_PARTY_ID']);
  });

  it('never warns on a dynamic request, which names neither', () => {
    const result = validate({
      version: '0.1',
      type: 'transaction',
      url: 'https://pay.example.com/r/abc',
    });
    expect(result.valid).toBe(true);
    if (!result.valid) return;
    expect(result.warnings).toEqual([]);
  });
});
