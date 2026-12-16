/**
 * The class, not the instances (September 2026 second review, N01 to N05).
 *
 * The first review's fixes checked the shapes those findings showed, and the
 * second review produced five new failures of the same class through shapes
 * nobody had written down: a present-but-unparseable time, a null instrument, a
 * negative fraction. A test per shape is how that happened, so this is a test
 * over the class: EVERY judged field of EVERY observation in a known-good
 * two-payment set, mutated to every kind of unusable value, must never yield
 * `eligible-for-closure`, and must never throw.
 *
 * If a new way for a field to be wrong is discovered, it gets added to
 * MUTATIONS below, where it applies to all seven fields at once.
 */
import { describe, expect, it } from 'vitest';

import { payloadDigest, reconcile } from './index';
import type { PayvolPayload, SettlementObservation } from './index';

const PAYLOAD: PayvolPayload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: 'payvol-demo-recipient::1220ffff' },
  requestedReceive: {
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '100',
    destination: { owner: 'payvol-demo-recipient::1220ffff', provider: 'DSO::1220be58', id: '' },
  },
  expiry: '2027-01-01T00:00:00Z',
} as unknown as PayvolPayload;

const DIGEST = payloadDigest(PAYLOAD);

const good = (id: string): SettlementObservation => ({
  observationId: id,
  lifecycle: 'settled',
  updateId: `update-${id}`,
  digest: DIGEST,
  profile: '0.2-draft',
  instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
  amount: '50',
  receiver: 'payvol-demo-recipient::1220ffff',
  effectiveAt: '2026-09-01T10:00:00Z',
});

const POLICY = {
  allowPartial: true,
  evidenceWindow: { from: '2026-01-01T00:00:00Z', to: '2028-01-01T00:00:00Z' },
};

const JUDGED = [
  'digest',
  'profile',
  'updateId',
  'instrument',
  'amount',
  'receiver',
  'effectiveAt',
] as const;

/** Every kind of unusable value, applied uniformly to every field. */
const MUTATIONS: Record<string, unknown> = {
  undefined: undefined,
  null: null,
  'wrong type (number)': 42,
  'wrong type (object)': { nested: true },
  'empty string': '',
  'invalid value': 'invalid',
  // The N03 shape and the N01 shape, verbatim from the review.
  'negative amount / non-date': '-0.5',
  'NaN-producing string': '2027-99-99T99:99:99Z',
};

describe('the intake boundary closes the class', () => {
  it('the unmutated set is the control: two clean 50s close a 100', () => {
    const record = reconcile(PAYLOAD, DIGEST, [good('a'), good('b')], POLICY);
    expect(record.closureReadiness).toBe('eligible-for-closure');
    expect(record.flags).toEqual([]);
  });

  for (const field of JUDGED) {
    for (const [label, value] of Object.entries(MUTATIONS)) {
      /*
       * ONE DOCUMENTED EXEMPTION: `updateId` content is not validated.
       *
       * Every other judged field is either cross-checked against the request
       * (digest, profile, receiver, instrument) or has a grammar of its own
       * (amount, effectiveAt), so "invalid value" is definable. An update id is
       * the ledger's opaque identifier: no primary source in this repository
       * defines its format, and the ids seen on devnet and LocalNet (1220 + 64
       * hex) are observations, not a specification. Refusing formats we cannot
       * verify would reject real ledgers to satisfy a test (CONTRIBUTING.md, "Zero assumptions"), so
       * for `updateId` only the structural mutations apply: absent, null,
       * wrong type, empty. A content rule here needs a citation first.
       */
      if (field === 'updateId' && typeof value === 'string' && value !== '') continue;
      for (const victim of [0, 1]) {
        it(`${field} = ${label} on observation ${victim} never closes`, () => {
          const observations = [good('a'), good('b')];
          (observations[victim] as unknown as Record<string, unknown>)[field] = value;
          // Total first: malformed ledger data must never throw (F11, N03, N05).
          const record = reconcile(PAYLOAD, DIGEST, observations, POLICY);
          expect(record.closureReadiness).not.toBe('eligible-for-closure');
        });
      }
    }
  }

  it('a null element in the array is malformed, named, and does not close', () => {
    const record = reconcile(
      PAYLOAD,
      DIGEST,
      [null as unknown as SettlementObservation, good('b')],
      POLICY,
    );
    expect(record.closureReadiness).not.toBe('eligible-for-closure');
    expect(record.flags).toContain('malformed-metadata');
    expect(record.malformed?.[0]).toContain('observation[0]');
  });

  it('a malformed observation names its failing field', () => {
    const observations = [good('a'), { ...good('b'), effectiveAt: 'invalid' }];
    const record = reconcile(PAYLOAD, DIGEST, observations, POLICY);
    expect(record.malformed).toEqual(['b: effectiveAt is not an RFC 3339 date-time']);
    expect(record.status.timing).toBe('unknown');
  });

  it('a negative amount carries its own named flag (N03)', () => {
    const observations = [good('a'), { ...good('b'), amount: '-0.5' }];
    const record = reconcile(PAYLOAD, DIGEST, observations, POLICY);
    expect(record.flags).toContain('negative-amount');
    expect(record.status.amount).toBe('unknown');
  });

  it('a clean record has no malformed field, so pre-existing recordIds stand', () => {
    const record = reconcile(PAYLOAD, DIGEST, [good('a'), good('b')], POLICY);
    expect('malformed' in record).toBe(false);
  });
});
