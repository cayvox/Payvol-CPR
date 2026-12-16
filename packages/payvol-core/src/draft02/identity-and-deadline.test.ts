/**
 * Two comparisons that were nearly right (A07, A08).
 *
 * A07: instruments were compared by `` `${admin}/${id}` ``, so
 * `{admin:'registry/asset', id:'USD'}` and `{admin:'registry', id:'asset/USD'}`
 * produced the same key and reconciled as `instrument: 'match'`. A separator
 * that can occur inside the fields it separates is not an identity.
 *
 * A08: `dueDate: '2026-09-13'` became the instant `23:59:59.000Z`, so a payment
 * that settled at `23:59:59.500Z` — inside the due date by any reading — was
 * `late` and the record went to `requires-review`. The last 999 milliseconds of
 * the day were outside the day.
 *
 * Both are tested as classes. A07 sweeps pairs that a concatenating key cannot
 * tell apart; A08 walks the boundary instant by instant, and asserts that
 * fixing the due date left `expiry`'s own boundary exactly where it was.
 */
import { describe, expect, it } from 'vitest';

import { payloadDigest, reconcile } from './index';
import type { InstrumentId, PayvolPayload, SettlementObservation } from './index';

const payloadFor = (instrument: InstrumentId, extra: Record<string, unknown> = {}): PayvolPayload =>
  ({
    version: '0.2-draft',
    type: 'transfer',
    executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
    payee: { party: 'payvol-demo-recipient::1220ffff' },
    requestedReceive: {
      instrument,
      amount: '100',
      destination: {
        owner: 'payvol-demo-recipient::1220ffff',
        provider: 'DSO::1220be58',
        id: '',
      },
    },
    securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
    expiry: '2027-01-01T00:00:00Z',
    ...extra,
  }) as unknown as PayvolPayload;

const observed = (
  digest: string,
  over: Partial<SettlementObservation> = {},
): SettlementObservation => ({
  observationId: 'obs-1',
  lifecycle: 'settled',
  updateId: 'update-1',
  effectiveAt: '2026-01-02T10:00:00Z',
  digest,
  profile: '0.2-draft',
  instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
  amount: '100',
  receiver: 'payvol-demo-recipient::1220ffff',
  ...over,
});

// --- A07 ---------------------------------------------------------------------

/** Pairs a `${admin}/${id}` key cannot tell apart, and one control pair. */
const COLLIDING: [InstrumentId, InstrumentId][] = [
  [
    { admin: 'registry/asset', id: 'USD' },
    { admin: 'registry', id: 'asset/USD' },
  ],
  [
    { admin: 'a/b/c', id: 'd' },
    { admin: 'a', id: 'b/c/d' },
  ],
  [
    { admin: '', id: 'a/b' },
    { admin: 'a', id: 'b' },
  ],
  [
    { admin: 'x/', id: 'y' },
    { admin: 'x', id: '/y' },
  ],
  [
    { admin: 'DSO::1220be58/Amulet', id: '' },
    { admin: 'DSO::1220be58', id: 'Amulet' },
  ],
];

describe('two instruments are the same only if both fields are', () => {
  it.each(COLLIDING.map(([a, b], i) => [`pair ${i + 1}`, a, b] as const))(
    '%s does not reconcile as a match',
    (_label, wanted, seen) => {
      const payload = payloadFor(wanted);
      const digest = payloadDigest(payload);
      const r = reconcile(payload, digest, [observed(digest, { instrument: seen })], {
        allowPartial: false,
      });
      expect(r.status.instrument).toBe('mismatch');
      expect(r.closureReadiness).not.toBe('eligible-for-closure');
    },
  );

  // An empty `admin` or `id` is already refused at intake (ADR-0109), so those
  // pairs read `unknown` rather than `match` and belong to A11, not here.
  const COMPLETE = COLLIDING.filter(([a]) => a.admin !== '' && a.id !== '');

  it.each(COMPLETE.map(([a], i) => [`complete pair ${i + 1}`, a] as const))(
    '%s still matches itself',
    (_label, instrument) => {
      const payload = payloadFor(instrument);
      const digest = payloadDigest(payload);
      const r = reconcile(payload, digest, [observed(digest, { instrument })], {
        allowPartial: false,
      });
      expect(r.status.instrument).toBe('match');
      expect(r.closureReadiness).toBe('eligible-for-closure');
    },
  );

  it('an accepted conversion names the instrument structurally, not by a joined key', () => {
    const wanted: InstrumentId = { admin: 'registry/asset', id: 'USD' };
    const other: InstrumentId = { admin: 'registry', id: 'asset/USD' };
    const payload = payloadFor(wanted);
    const digest = payloadDigest(payload);

    // A rate declared for `other` must not be found for the confusable pair…
    const r = reconcile(
      payload,
      digest,
      [observed(digest, { instrument: { admin: 'registry/asset', id: 'EUR' }, amount: '50' })],
      { allowPartial: false, acceptedConversions: [{ instrument: other, rate: '2' }] },
    );
    expect(r.status.amount).toBe('unknown');

    // …and the rate declared for the instrument actually observed is applied.
    const converted = reconcile(
      payload,
      digest,
      [observed(digest, { instrument: other, amount: '50' })],
      { allowPartial: false, acceptedConversions: [{ instrument: other, rate: '2' }] },
    );
    expect(converted.aggregate?.total).toBe('100');
  });
});

describe('an unusable conversion list is absorbed, never thrown', () => {
  /*
   * `reconcile()` exists to answer about evidence that is wrong in every way,
   * and that has to cover its own options. A caller still passing the old
   * `Record<"<admin>/<id>", string>` table must get a named, safe answer — no
   * accepted conversion — not a TypeError from inside `.map`.
   */
  const cases: [string, unknown][] = [
    ['the old keyed table', { 'fx/USD': '2' }],
    ['a string', 'fx/USD=2'],
    ['null', null],
    ['a list of nothing useful', [null, 42, {}]],
    ['a pair with no rate', [{ instrument: { admin: 'fx', id: 'USD' } }]],
    ['a pair whose rate is not a decimal', [{ instrument: { admin: 'fx', id: 'USD' }, rate: 'x' }]],
    ['a pair whose instrument is not an instrument', [{ instrument: 'fx/USD', rate: '2' }]],
    ['a negative rate', [{ instrument: { admin: 'fx', id: 'USD' }, rate: '-2' }]],
  ];

  it.each(cases)('%s is recorded and treated as no conversion', (_label, acceptedConversions) => {
    const payload = payloadFor({ admin: 'DSO::1220be58', id: 'Amulet' });
    const digest = payloadDigest(payload);
    let r: ReturnType<typeof reconcile> | undefined;
    expect(() => {
      r = reconcile(
        payload,
        digest,
        [observed(digest, { instrument: { admin: 'fx', id: 'USD' }, amount: '50' })],
        { allowPartial: false, acceptedConversions } as never,
      );
    }).not.toThrow();
    expect(r!.status.amount).toBe('unknown');
    expect(r!.closureReadiness).not.toBe('eligible-for-closure');
    expect(r!.malformed?.join(' ')).toMatch(/acceptedConversions/);
  });

  it('a well-formed list is applied, to the decimal', () => {
    // The precision claim the review pinned, under the new option shape.
    const payload = payloadFor({ admin: 'DSO::1220be58', id: 'Amulet' }, {});
    (payload as { requestedReceive: { amount: string } }).requestedReceive.amount =
      '0.00000000000000000006';
    const digest = payloadDigest(payload);
    const r = reconcile(
      payload,
      digest,
      [
        observed(digest, {
          instrument: { admin: 'fx', id: 'USD' },
          amount: '0.00000000000000000003',
        }),
      ],
      {
        allowPartial: false,
        acceptedConversions: [{ instrument: { admin: 'fx', id: 'USD' }, rate: '2' }],
      },
    );
    expect(r.aggregate?.total).toBe('0.00000000000000000006');
    expect(r.status.amount).toBe('exact');
    // Still not closable: the instrument axis is a mismatch, conversion or not.
    expect(r.closureReadiness).not.toBe('eligible-for-closure');
  });
});

// --- A08 ---------------------------------------------------------------------

describe('a due date ends when the day does', () => {
  const DUE = '2026-09-13';
  const boundary: [string, 'on-time' | 'late'][] = [
    ['2026-09-13T00:00:00.000Z', 'on-time'],
    ['2026-09-13T23:59:58.999Z', 'on-time'],
    ['2026-09-13T23:59:59.000Z', 'on-time'],
    ['2026-09-13T23:59:59.001Z', 'on-time'],
    ['2026-09-13T23:59:59.500Z', 'on-time'],
    ['2026-09-13T23:59:59.999Z', 'on-time'],
    ['2026-09-14T00:00:00.000Z', 'late'],
    ['2026-09-14T00:00:00.001Z', 'late'],
  ];

  it.each(boundary)('paid at %s is %s', (effectiveAt, expected) => {
    const payload = payloadFor({ admin: 'DSO::1220be58', id: 'Amulet' }, { dueDate: DUE });
    const digest = payloadDigest(payload);
    const r = reconcile(payload, digest, [observed(digest, { effectiveAt })], {
      allowPartial: false,
    });
    expect(r.status.timing).toBe(expected);
  });

  it('an on-time payment against a due date can close', () => {
    const payload = payloadFor({ admin: 'DSO::1220be58', id: 'Amulet' }, { dueDate: DUE });
    const digest = payloadDigest(payload);
    const r = reconcile(
      payload,
      digest,
      [observed(digest, { effectiveAt: '2026-09-13T23:59:59.999Z' })],
      { allowPartial: false },
    );
    expect(r.closureReadiness).toBe('eligible-for-closure');
  });
});

describe('expiry keeps the boundary it already had', () => {
  // The due date is a DAY and its bound is the start of the next day, exclusive.
  // `expiry` is an INSTANT, and an instant's own boundary is a different
  // question: settling exactly at it has always counted as on time. Fixing one
  // must not move the other, so both are pinned.
  const EXPIRY = '2026-09-13T12:00:00.000Z';
  const boundary: [string, 'on-time' | 'late'][] = [
    ['2026-09-13T11:59:59.999Z', 'on-time'],
    ['2026-09-13T12:00:00.000Z', 'on-time'],
    ['2026-09-13T12:00:00.001Z', 'late'],
  ];

  it.each(boundary)('paid at %s is %s', (effectiveAt, expected) => {
    const payload = payloadFor({ admin: 'DSO::1220be58', id: 'Amulet' }, { expiry: EXPIRY });
    const digest = payloadDigest(payload);
    const r = reconcile(payload, digest, [observed(digest, { effectiveAt })], {
      allowPartial: false,
    });
    expect(r.status.timing).toBe(expected);
  });

  it('the due date still wins when both are present', () => {
    // ADR: dueDate is the commercial deadline, expiry bounds validity.
    const payload = payloadFor(
      { admin: 'DSO::1220be58', id: 'Amulet' },
      { expiry: '2026-09-13T10:00:00Z', dueDate: '2026-09-20' },
    );
    const digest = payloadDigest(payload);
    const r = reconcile(
      payload,
      digest,
      [observed(digest, { effectiveAt: '2026-09-14T10:00:00Z' })],
      { allowPartial: false },
    );
    expect(r.status.timing).toBe('on-time');
  });
});
