/**
 * Seven questions, never one tick, and one of them says `not checked`.
 *
 * The failure this screen exists to argue against is a verifier that reports
 * "valid" and tells a payer nothing about which question it asked. So the
 * assertions here are mostly about SEPARATION: that the verdicts stay
 * independent, that a structural failure does not silently pass a downstream
 * row, and above all that the check nobody can perform today reports
 * `not-checked` rather than passing quietly.
 *
 * The subject is the committed devnet capture, so these run against the payload
 * that actually settled rather than a hand written sample.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { draft02Verdicts, VERDICT_IDS, NOT_CHECKABLE_TODAY } from './draft02-verdicts';
import type { PayvolPayload, SecurityEnvelope } from '@payvol/core/draft02';

const FIXTURES = fileURLToPath(
  new URL('../../../../packages/payvol-conformance/fixtures/', import.meta.url),
);
const capture = JSON.parse(readFileSync(FIXTURES + 'metadata-digest-devnet.json', 'utf8'));
/*
 * The capture, plus the deadline ADR-0055 now requires.
 *
 * The fixture on disk is NOT edited: it records a settlement from 2026-08-01
 * and the rule came afterwards, so retrofitting it would turn evidence into
 * decoration. But these cases are about the envelope, policy and destination
 * rules, and without a deadline every one of them would now stop at
 * MISSING_EXPIRY before reaching the rule under test. So the deadline is added
 * HERE, in memory, and `metadata-fixture.test.ts` is what pins the capture's
 * own status.
 */
const PAYLOAD = {
  ...(capture.request as object),
  expiry: '2027-01-01T00:00:00Z',
} as PayvolPayload;

/** The capture exactly as recorded, for the rows that are about the capture. */
const CAPTURED = capture.request as PayvolPayload;
const NOW = new Date('2026-08-27T09:00:00Z');

const run = (payload: unknown, envelope?: unknown) =>
  draft02Verdicts({
    artifact: (envelope === undefined ? { payload } : { payload, envelope }) as never,
    now: NOW,
  });
const byId = (payload: unknown, id: string, envelope?: unknown) => {
  const v = run(payload, envelope).find((x) => x.id === id);
  if (!v) throw new Error(`no verdict "${id}"`);
  return v;
};

describe('the verdicts stay separate', () => {
  it('asks all seven questions, in a fixed order', () => {
    expect(run(PAYLOAD).map((v) => v.id)).toEqual(VERDICT_IDS);
  });

  it('every verdict carries its own state, question and explanation', () => {
    for (const v of run(PAYLOAD)) {
      expect(['pass', 'fail', 'not-checked']).toContain(v.state);
      expect(v.question.length).toBeGreaterThan(10);
      expect(v.detail.length).toBeGreaterThan(10);
      expect(v.rule.length).toBeGreaterThan(3);
    }
  });

  it('never collapses to one answer', () => {
    // The captured request passes six and cannot check one. A verifier that
    // returned a single boolean would have lost that distinction entirely.
    const states = new Set(run(PAYLOAD).map((v) => v.state));
    expect(states.size).toBeGreaterThan(1);
  });
});

describe('the check nobody can perform today says so', () => {
  it('signing-key is not-checked even for a well formed signature', () => {
    const requiring = {
      ...PAYLOAD,
      securityRequirement: { mode: 'signatureRequired', allowedSuites: ['ed25519-raw'] },
    };
    const envelope: SecurityEnvelope = {
      suite: 'ed25519-raw',
      context: { signer: PAYLOAD.payee.party, signedAt: '2026-08-27T00:00:00Z' },
      signature: 'c2lnLWlnbm9yZWQ=',
    };
    expect(byId(requiring, 'signing-key', envelope).state).toBe('not-checked');
  });

  it('and not-checked when there is no signature at all', () => {
    expect(byId(PAYLOAD, 'signing-key').state).toBe('not-checked');
  });

  it('not-checked is never counted as a pass anywhere', () => {
    const v = byId(PAYLOAD, 'signing-key');
    expect(v.state).not.toBe('pass');
    expect(NOT_CHECKABLE_TODAY).toContain('signing-key');
  });

  it('it is the ONLY row that cannot be computed, so the list stays honest', () => {
    const notChecked = run(PAYLOAD)
      .filter((v) => v.state === 'not-checked')
      .map((v) => v.id);
    expect(notChecked).toEqual([...NOT_CHECKABLE_TODAY]);
  });
});

describe('what the library computes, it computes for real', () => {
  it('the digest matches the one written to the ledger in the capture', () => {
    /*
     * CAPTURED, not PAYLOAD, and the difference is the whole point of keeping
     * both. This row is about the settlement that happened, so it must run over
     * the bytes that settled. Adding the now-required deadline changes the
     * canonical form and therefore the digest, which is exactly what this test
     * caught when it was pointed at the wrong one.
     */
    expect(byId(CAPTURED, 'digest').value).toBe(capture.digest);
  });

  it('a sub account destination fails, and the policy row names the code', () => {
    const sub = {
      ...PAYLOAD,
      requestedReceive: {
        ...PAYLOAD.requestedReceive,
        destination: { ...PAYLOAD.requestedReceive.destination, id: 'sub-1' },
      },
    };
    expect(byId(sub, 'destination').state).toBe('fail');
    expect(byId(sub, 'policy').value).toBe('NON_BASIC_ACCOUNT');
  });

  it('a payload requiring a signature with no envelope fails the envelope row', () => {
    const requiring = {
      ...PAYLOAD,
      securityRequirement: { mode: 'signatureRequired', allowedSuites: ['ed25519-raw'] },
    };
    expect(byId(requiring, 'envelope').state).toBe('fail');
    expect(byId(requiring, 'policy').value).toBe('MISSING_ENVELOPE');
  });

  it('an envelope with a suite the payload does not allow fails', () => {
    const requiring = {
      ...PAYLOAD,
      securityRequirement: { mode: 'signatureRequired', allowedSuites: ['ed25519-raw'] },
    };
    const wrong = {
      suite: 'some-other-suite',
      context: { signer: PAYLOAD.payee.party, signedAt: '2026-08-27T00:00:00Z' },
      signature: 'c2ln',
    };
    expect(byId(requiring, 'envelope', wrong).state).toBe('fail');
  });

  it('a structural failure does not quietly pass the rows downstream of it', () => {
    // An unknown key is rejected, so the artifact is not acceptable. The digest
    // still computes, because canonicalisation does not care, and the row says
    // so rather than inventing a failure it did not observe.
    const evil = { ...PAYLOAD, evil: 1 };
    expect(byId(evil, 'policy').state).toBe('fail');
    expect(byId(evil, 'policy').value).toBe('UNKNOWN_FIELD');
    expect(byId(evil, 'canonicalisation').state).toBe('pass');
  });
});

describe('the screen makes no claim it cannot support', () => {
  it('the payee row does not claim the party was resolved anywhere', () => {
    const detail = byId(PAYLOAD, 'payee-identity').detail;
    expect(detail).toMatch(/not an offline question|nothing here has contacted/i);
  });

  it('the policy pass row separates acceptable from authentic', () => {
    expect(byId(PAYLOAD, 'policy').detail).toMatch(/not the same as authentic/i);
  });
});
