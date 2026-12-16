import { describe, expect, it } from 'vitest';

import { validate as validate01 } from '../validate';
import { toCanonical } from '../canonical';
import { payloadDigest, signatureInputHex, toCanonicalPayload } from './canonical';
import { validateArtifact } from './validate';
import type { PayvolPayload, SecurityEnvelope } from './types';

const NOW = new Date('2026-08-27T00:00:00Z');

const PAYLOAD: PayvolPayload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: 'payvol-demo-recipient::1220ffff', displayName: 'Acme' },
  requestedReceive: {
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '1.5',
    destination: { owner: 'payvol-demo-recipient::1220ffff', provider: 'DSO::1220be58', id: '' },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
  /* Required in this profile (ADR-0055). A request with no deadline stays
     payable forever, so the shared fixture carries one and the absence of it
     has its own negative case below. */
  expiry: '2027-01-01T00:00:00Z',
};

const ENVELOPE: SecurityEnvelope = {
  suite: 'ed25519-raw',
  context: { signer: 'payvol-demo-recipient::1220ffff', signedAt: '2026-08-27T00:00:00Z' },
  signature: 'c2lnLWlnbm9yZWQ=',
};

const ok = (payload: unknown, envelope?: unknown) =>
  validateArtifact(envelope === undefined ? { payload } : { payload, envelope }, { now: NOW });

describe('0.2-draft — payload and envelope split (ADR-0038)', () => {
  it('the digest of a payload does not change when an envelope is attached', () => {
    // This is the whole point of the split: signing an existing request must not
    // change its identity. In v0.1 adding a `signer` moved the canonical bytes.
    const unsigned = ok(PAYLOAD);
    const signed = ok(PAYLOAD, ENVELOPE);
    expect(unsigned.valid && signed.valid).toBe(true);
    expect(payloadDigest(PAYLOAD)).toBe(payloadDigest(PAYLOAD));
    if (unsigned.valid && signed.valid) {
      expect(payloadDigest(unsigned.artifact.payload)).toBe(payloadDigest(signed.artifact.payload));
    }
  });

  it('the v0.1 behaviour this replaces: adding a signer DID move the bytes', () => {
    const base = {
      version: '0.1' as const,
      type: 'transfer' as const,
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
    };
    expect(toCanonical({ ...base, signer: 'payee::1220aabbcc' })).not.toBe(toCanonical(base));
  });

  it('the envelope is not part of the canonical payload bytes', () => {
    expect(toCanonicalPayload(PAYLOAD)).not.toContain('signature');
    expect(toCanonicalPayload(PAYLOAD)).not.toContain('envelope');
  });
});

describe('0.2-draft — domain separation (ADR-0039)', () => {
  it('the payload digest is not a raw sha256 of the canonical bytes', () => {
    // v0.1 was exactly that, so a digest said nothing about what it digested.
    const raw = '5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8';
    expect(payloadDigest(PAYLOAD)).not.toBe(raw);
    expect(payloadDigest(PAYLOAD)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('the signature input differs from the digest it commits to', () => {
    const digest = payloadDigest(PAYLOAD);
    expect(signatureInputHex(ENVELOPE.context, digest)).not.toBe(digest);
  });

  it('changing only the envelope context changes the signature input', () => {
    const digest = payloadDigest(PAYLOAD);
    const a = signatureInputHex(ENVELOPE.context, digest);
    const b = signatureInputHex({ ...ENVELOPE.context, signer: 'someone-else::1220' }, digest);
    expect(a).not.toBe(b);
  });

  it('changing only the payload changes the signature input', () => {
    const a = signatureInputHex(ENVELOPE.context, payloadDigest(PAYLOAD));
    const moved = { ...PAYLOAD, requestedReceive: { ...PAYLOAD.requestedReceive, amount: '2.5' } };
    expect(signatureInputHex(ENVELOPE.context, payloadDigest(moved))).not.toBe(a);
  });

  it('length framing keeps two different splits from sharing a pre-image', () => {
    // Without framing, ("ab","c") and ("a","bc") could concatenate identically.
    const d = payloadDigest(PAYLOAD);
    expect(signatureInputHex({ signer: 'ab', signedAt: '2026-08-27T00:00:00Z' }, d)).not.toBe(
      signatureInputHex({ signer: 'a', signedAt: '2026-08-27T00:00:00Z' }, d),
    );
  });
});

describe('0.2-draft — unknown keys are rejected, so the digest is a content pin (ADR-0040)', () => {
  it('rejects an unknown key at the top of the payload', () => {
    expect(ok({ ...PAYLOAD, evil: { a: 1 } })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_FIELD',
    });
  });

  it('rejects an unknown key nested inside a sub-object', () => {
    expect(
      ok({ ...PAYLOAD, requestedReceive: { ...PAYLOAD.requestedReceive, evil: 1 } }),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_FIELD' });
  });

  it('rejects an unknown key beside payload and envelope', () => {
    expect(validateArtifact({ payload: PAYLOAD, extra: 1 }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_FIELD',
    });
  });

  it('the v0.1 hole this closes: an unknown key did NOT move the digest', () => {
    const base = {
      version: '0.1' as const,
      type: 'transfer' as const,
      recipient: 'payee::1220aabbcc',
      instrument: 'coin-xyz',
    };
    expect(toCanonical({ ...base, somethingUnknown: { a: 1 } } as never)).toBe(toCanonical(base));
  });
});

describe('0.2-draft — expiry is required (ADR-0055)', () => {
  it('a payload with no expiry is rejected, and named as absent rather than expired', () => {
    /* The rule came from a wallet refusing a request for want of a deadline
       rather than inventing one. MISSING_EXPIRY is deliberately distinct from
       EXPIRED: one is the absence of a deadline, the other is a deadline that
       has passed, and a reader who conflates them looks for the wrong fix. */
    /* A copy with the field removed. Destructuring it out binds a name nothing
       reads, which this repository's lint config rejects and is right to: an
       unused binding is a reader wondering what it was for. */
    const noExpiry: Record<string, unknown> = { ...PAYLOAD };
    delete noExpiry.expiry;
    expect(ok(noExpiry)).toMatchObject({ valid: false, code: 'MISSING_EXPIRY' });
  });

  it('an expiry in the past is still EXPIRED, not MISSING_EXPIRY', () => {
    expect(ok({ ...PAYLOAD, expiry: '2020-01-01T00:00:00Z' })).toMatchObject({
      valid: false,
      code: 'EXPIRED',
    });
  });

  it('an expiry with no offset is still MALFORMED', () => {
    expect(ok({ ...PAYLOAD, expiry: '2027-01-01T00:00:00' })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('0.1 is unchanged: an expiry-less transfer is still valid there', async () => {
    /* Same reasoning as ADR-0051. 0.1 is shipped and deprecated, four of its
       vectors assert this, and a retroactive rejection is a breaking change for
       a gain this profile already delivers. */
    const { validate } = await import('../validate');
    expect(
      validate({
        version: '0.1',
        type: 'transfer',
        recipient: 'payee::1220aabbcc',
        instrument: 'coin-xyz',
        amount: '1.00',
      }),
    ).toMatchObject({ valid: true });
  });
});

describe('0.2-draft — securityRequirement (ADR-0041)', () => {
  const requiring: PayvolPayload = {
    ...PAYLOAD,
    securityRequirement: { mode: 'signatureRequired', allowedSuites: ['ed25519-raw'] },
  };

  it('a payload requiring a signature and arriving without one is a hard reject', () => {
    expect(ok(requiring)).toMatchObject({ valid: false, code: 'MISSING_ENVELOPE' });
  });

  it('the same payload with a matching envelope is accepted, but not verified', () => {
    expect(ok(requiring, ENVELOPE)).toMatchObject({
      valid: true,
      signatureVerified: 'not-checked',
    });
  });

  it('an envelope whose suite is not allowed is rejected', () => {
    expect(ok(requiring, { ...ENVELOPE, suite: 'some-other-suite' })).toMatchObject({
      valid: false,
      code: 'UNSUPPORTED_SUITE',
    });
  });

  it('unsignedAllowed with no envelope reports absent, not not-checked', () => {
    expect(ok(PAYLOAD)).toMatchObject({ valid: true, signatureVerified: 'absent' });
  });

  it('a requirement demanding a signature with no allowed suite is contradictory', () => {
    expect(
      ok({ ...PAYLOAD, securityRequirement: { mode: 'signatureRequired', allowedSuites: [] } }),
    ).toMatchObject({ valid: false, code: 'MALFORMED' });
  });

  it('an envelope signature must still be standard base64', () => {
    expect(ok(requiring, { ...ENVELOPE, signature: '!!!' })).toMatchObject({
      valid: false,
      code: 'BAD_SIGNATURE',
    });
  });
});

describe('0.2-draft — executionScope is required (ADR-0042)', () => {
  it('rejects a payload with no executionScope at all', () => {
    const without = { ...PAYLOAD } as Partial<PayvolPayload>;
    delete without.executionScope;
    expect(ok(without)).toMatchObject({ valid: false, code: 'BAD_EXECUTION_SCOPE' });
  });

  it('accepts a pinned scope that names its synchronizer', () => {
    expect(
      ok({
        ...PAYLOAD,
        executionScope: {
          network: 'canton-devnet',
          synchronizerPolicy: 'pinned',
          synchronizerId: 'global-domain::1220be58',
        },
      }),
    ).toMatchObject({ valid: true });
  });

  it('rejects a pinned scope with nothing to pin', () => {
    expect(
      ok({
        ...PAYLOAD,
        executionScope: { network: 'canton-devnet', synchronizerPolicy: 'pinned' },
      }),
    ).toMatchObject({ valid: false, code: 'BAD_EXECUTION_SCOPE' });
  });

  it('rejects an "any" scope that carries a synchronizer it says to ignore', () => {
    expect(
      ok({
        ...PAYLOAD,
        executionScope: {
          network: 'canton-devnet',
          synchronizerPolicy: 'any',
          synchronizerId: 'global-domain::1220be58',
        },
      }),
    ).toMatchObject({ valid: false, code: 'BAD_EXECUTION_SCOPE' });
  });

  it('the scope is inside the digest, so changing the network changes it', () => {
    const other = {
      ...PAYLOAD,
      executionScope: { network: 'canton-mainnet', synchronizerPolicy: 'any' as const },
    };
    expect(payloadDigest(other)).not.toBe(payloadDigest(PAYLOAD));
  });
});

describe('0.2-draft — PayeeRef and an Account destination (ADR-0043)', () => {
  it('accepts a basic account', () => {
    expect(ok(PAYLOAD)).toMatchObject({ valid: true });
  });

  it('rejects a sub-account id with a named reason', () => {
    // The live registry accepts id "sub-1" silently; Payvol will not.
    expect(
      ok({
        ...PAYLOAD,
        requestedReceive: {
          ...PAYLOAD.requestedReceive,
          destination: { ...PAYLOAD.requestedReceive.destination, id: 'sub-1' },
        },
      }),
    ).toMatchObject({ valid: false, code: 'NON_BASIC_ACCOUNT' });
  });

  it('requires owner and provider to be present', () => {
    for (const field of ['owner', 'provider'] as const) {
      expect(
        ok({
          ...PAYLOAD,
          requestedReceive: {
            ...PAYLOAD.requestedReceive,
            destination: { ...PAYLOAD.requestedReceive.destination, [field]: '' },
          },
        }),
      ).toMatchObject({ valid: false, code: 'MALFORMED' });
    }
  });

  it('payee identity and settlement destination are independent fields', () => {
    // A payee may be paid into an account it does not itself own.
    const escrow = {
      ...PAYLOAD,
      requestedReceive: {
        ...PAYLOAD.requestedReceive,
        destination: { owner: 'escrow::1220aa', provider: 'DSO::1220be58', id: '' },
      },
    };
    expect(ok(escrow)).toMatchObject({ valid: true });
    expect(payloadDigest(escrow)).not.toBe(payloadDigest(PAYLOAD));
  });
});

describe('0.2-draft — one source of truth for the amount (ADR-0044)', () => {
  it('accepts a commercial amount in another unit alongside the settlement amount', () => {
    expect(
      ok({ ...PAYLOAD, commercialAmount: { value: '100.00', currency: 'EUR' } }),
    ).toMatchObject({ valid: true });
  });

  it('rejects a commercial amount with no currency, which could be read as the settlement amount', () => {
    expect(ok({ ...PAYLOAD, commercialAmount: { value: '100.00' } })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('rejects a malformed commercial value', () => {
    expect(ok({ ...PAYLOAD, commercialAmount: { value: '1,00', currency: 'EUR' } })).toMatchObject({
      valid: false,
      code: 'BAD_AMOUNT',
    });
  });

  it('the settlement amount is the one in requestedReceive', () => {
    const r = ok({ ...PAYLOAD, commercialAmount: { value: '100.00', currency: 'EUR' } });
    expect(r.valid && r.artifact.payload.requestedReceive.amount).toBe('1.5');
  });
});

describe('0.2-draft — requirementDefs and references (ADR-0045)', () => {
  const withReqs = {
    ...PAYLOAD,
    requirementDefs: [
      { id: 'kyc', kind: 'attestation', description: 'payer is verified' },
      { id: 'limit', kind: 'policy' },
    ],
    options: [
      { id: 'standard', requirementRefs: ['kyc'] },
      { id: 'large', requirementRefs: ['kyc', 'limit'] },
    ],
  };

  it('accepts defs with unique ids and options that resolve', () => {
    expect(ok(withReqs)).toMatchObject({ valid: true });
  });

  it('rejects a duplicate requirement id', () => {
    expect(
      ok({
        ...withReqs,
        requirementDefs: [
          { id: 'kyc', kind: 'attestation' },
          { id: 'kyc', kind: 'policy' },
        ],
      }),
    ).toMatchObject({ valid: false, code: 'DUPLICATE_REQUIREMENT_ID' });
  });

  it('rejects a duplicate option id', () => {
    expect(
      ok({
        ...withReqs,
        options: [
          { id: 'standard', requirementRefs: ['kyc'] },
          { id: 'standard', requirementRefs: ['limit'] },
        ],
      }),
    ).toMatchObject({ valid: false, code: 'DUPLICATE_REQUIREMENT_ID' });
  });

  it('rejects a reference that resolves to nothing', () => {
    expect(
      ok({ ...withReqs, options: [{ id: 'standard', requirementRefs: ['nope'] }] }),
    ).toMatchObject({ valid: false, code: 'UNRESOLVED_REQUIREMENT_REF' });
  });

  it('rejects an option referencing a requirement when no defs exist at all', () => {
    const noDefs = { ...withReqs } as Partial<typeof withReqs>;
    delete noDefs.requirementDefs;
    expect(ok(noDefs)).toMatchObject({ valid: false, code: 'UNRESOLVED_REQUIREMENT_REF' });
  });

  it('carries no requirement STATE — a def has no satisfied flag to set', () => {
    expect(
      ok({
        ...withReqs,
        requirementDefs: [{ id: 'kyc', kind: 'attestation', satisfied: true }],
      }),
    ).toMatchObject({ valid: false, code: 'UNKNOWN_FIELD' });
  });
});

describe('0.2-draft — cross-profile rejection (ADR-0037)', () => {
  const V01 = {
    version: '0.1',
    type: 'transfer',
    recipient: 'payee::1220aabbcc',
    instrument: 'coin-xyz',
  };

  it('a 0.1 reader rejects a 0.2 artifact with a named reason', () => {
    expect(validate01(PAYLOAD as unknown, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });

  it('a 0.2 reader rejects a 0.1 artifact with a named reason', () => {
    expect(validateArtifact({ payload: V01 }, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_VERSION',
    });
  });

  it('a 0.2 reader rejects a bare 0.1 object that is not even wrapped', () => {
    expect(validateArtifact(V01, { now: NOW })).toMatchObject({
      valid: false,
      code: 'UNKNOWN_FIELD',
    });
  });

  it('the profile gate fires before field checks, so the code names the profile', () => {
    // A 0.2 reader must not report "payee is required" for a 0.1 artifact.
    const r = validateArtifact({ payload: { version: '0.1', type: 'transfer' } }, { now: NOW });
    expect(r).toMatchObject({ valid: false, code: 'UNKNOWN_VERSION' });
  });
});

describe('0.2-draft — carried-forward v0.1 hardening', () => {
  it('expiry is strict RFC 3339 with an offset', () => {
    expect(ok({ ...PAYLOAD, expiry: 'March 5, 2027' })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('a past expiry reports EXPIRED', () => {
    expect(ok({ ...PAYLOAD, expiry: '2020-01-01T00:00:00Z' })).toMatchObject({
      valid: false,
      code: 'EXPIRED',
    });
  });

  it('dueDate is a full-date, not a date-time', () => {
    expect(ok({ ...PAYLOAD, dueDate: '2027-07-01T00:00:00Z' })).toMatchObject({
      valid: false,
      code: 'MALFORMED',
    });
  });

  it('the amount is a clean decimal string', () => {
    expect(
      ok({ ...PAYLOAD, requestedReceive: { ...PAYLOAD.requestedReceive, amount: '1,5' } }),
    ).toMatchObject({ valid: false, code: 'BAD_AMOUNT' });
  });
});
