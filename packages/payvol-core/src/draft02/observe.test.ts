import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  REQUIRED_OBSERVATION_FIELDS,
  type TransferTrustPolicy,
  hashSource,
  recordFromUpdate,
  toSettlementObservation,
  windowCovers,
} from './observe';
import { reconcile } from './reconcile';
import type { PayvolPayload } from './types';

const FIXTURES = fileURLToPath(new URL('../../../payvol-conformance/fixtures/', import.meta.url));
const read = (n: string) => JSON.parse(readFileSync(FIXTURES + n, 'utf8'));

const adapter = read('observation-adapter-cases.json');
const capture = read('metadata-digest-devnet.json');
const available = adapter.cases.find((c: { name: string }) => c.name === 'update-available');
const unavailable = adapter.cases.find((c: { name: string }) => c.name === 'update-unavailable');

/**
 * The trust policy for the network THIS fixture came from (A03).
 *
 * Read from the fixture, beside the responses it was measured from, so the site
 * and this test cannot drift. The package id there is what DevNet had deployed;
 * the LocalNet updates in `lifecycle.test.ts` carry a different one, which is
 * why core ships no default and the caller states it.
 */
const DEVNET_TRUST = adapter.trust as TransferTrustPolicy;

const INPUT = {
  observationId: 'obs-1',
  observedAt: '2026-08-27T12:00:00Z',
  metadataKeys: adapter.metadataKeys,
  trust: DEVNET_TRUST,
};

describe('the adapter builds a durable record from a real update (ADR-0048)', () => {
  it('the available case yields a complete record', () => {
    const r = recordFromUpdate(available.rawResponse, INPUT);
    expect(r.ok, r.ok ? '' : `missing: ${r.missing.join(', ')}`).toBe(true);
  });

  it('the record carries every field required to survive pruning', () => {
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    for (const field of REQUIRED_OBSERVATION_FIELDS) {
      expect(r.record[field], `${field} is missing`).toBeDefined();
    }
  });

  it('the digest in the record is the one devnet actually returned', () => {
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    expect(r.record.digest).toBe(adapter.expectedDigest);
    expect(r.record.digest).toBe(capture.digest);
  });

  it('it records when the OFFER was made, and claims no settlement time (A01)', () => {
    /*
     * This assertion used to read `record.effectiveAt === capture.settlement
     * .effectiveAt` — the update's own timestamp under the name "effective
     * settlement time". The update creates a TransferInstruction, which is an
     * offer awaiting the receiver, so that timestamp is when the offer was
     * made. The record now says so, and carries no settlement time at all until
     * an acceptance is resolved against it.
     */
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    expect(r.record.lifecycle).toBe('offered');
    expect(r.record.offeredAt).toBe(capture.settlement.effectiveAt);
    expect(r.record.effectiveAt).toBeUndefined();
    expect(r.record.observedAt).toBe(INPUT.observedAt);
    expect(r.record.offeredAt).not.toBe(r.record.observedAt);
  });

  it('it declares the update stream as its source', () => {
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    expect(r.record.source).toBe('update-stream');
  });

  it('sourceHash is content-derived and stable', () => {
    const a = recordFromUpdate(available.rawResponse, INPUT);
    const b = recordFromUpdate(available.rawResponse, INPUT);
    if (!a.ok || !b.ok) throw new Error('expected records');
    expect(a.record.sourceHash).toBe(b.record.sourceHash);
    expect(a.record.sourceHash).toBe(hashSource(available.rawResponse));
    expect(hashSource({ ...available.rawResponse, tampered: 1 })).not.toBe(a.record.sourceHash);
  });
});

describe('verification reads the created contract, never the submitted payload', () => {
  it('a submitted payload carrying the digest yields NO record', () => {
    // This is the general rule the extraArgs result taught. A choice argument is
    // not a contract: extraArgs.meta.values reached the transaction and was
    // absent from the created contract. An adapter fed a submission must refuse.
    const submitted = {
      choiceArguments: {
        transfer: {
          receiver: 'payee::1220aa',
          amount: '0.1',
          instrumentId: { admin: 'DSO::1220be58', id: 'Amulet' },
          meta: { values: { [adapter.metadataKeys.digest]: adapter.expectedDigest } },
        },
      },
    };
    const r = recordFromUpdate(submitted, INPUT);
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error('unreachable');
    expect(r.missing).toContain('updateId');
    expect(r.missing).toContain('offeredAt');
  });

  it('an update with no created TransferInstruction yields no record', () => {
    const empty = {
      update: { Transaction: { value: { updateId: 'u-1', effectiveAt: 'x', events: [] } } },
    };
    const r = recordFromUpdate(empty, INPUT);
    expect(r.ok).toBe(false);
  });
});

describe('an unretrievable update is refused, and says what it lacked', () => {
  it('the unavailable case yields no record', () => {
    const r = recordFromUpdate(unavailable.rawResponse, INPUT);
    expect(r.ok).toBe(false);
  });

  it('the refusal names every missing field rather than returning a partial record', () => {
    const r = recordFromUpdate(unavailable.rawResponse, INPUT);
    if (r.ok) throw new Error('expected a refusal');
    // A partial record would store a false sense of evidence.
    expect(r.missing).toEqual(
      expect.arrayContaining([
        'updateId',
        'contractId',
        'offeredAt',
        'digest',
        'amount',
        'receiver',
      ]),
    );
  });

  it('the unavailable response is the shape a pruned update also produces', () => {
    expect(JSON.stringify(unavailable.rawResponse)).toContain('UPDATE_NOT_FOUND');
  });
});

describe('windowCovers separates "looked and saw nothing" from "could not look"', () => {
  const deadline = '2026-08-31T23:59:59Z';

  it('no window at all cannot cover anything', () => {
    expect(windowCovers(undefined, deadline)).toBe(false);
  });

  it('a window spanning the deadline covers it', () => {
    expect(
      windowCovers({ from: '2026-08-01T00:00:00Z', to: '2026-09-30T00:00:00Z' }, deadline),
    ).toBe(true);
  });

  it('a window that starts after the deadline does not', () => {
    expect(windowCovers({ from: '2026-09-15T00:00:00Z' }, deadline)).toBe(false);
  });

  it('history pruned past the deadline does not, even inside from/to', () => {
    expect(
      windowCovers(
        {
          from: '2026-08-01T00:00:00Z',
          to: '2026-09-30T00:00:00Z',
          prunedBefore: '2026-09-10T00:00:00Z',
        },
        deadline,
      ),
    ).toBe(false);
  });
});

describe('a missed window is a named state, not a silent gap (ADR-0048)', () => {
  const payload = read('reconciliation-cases.json').request as PayvolPayload;
  const digest = read('reconciliation-cases.json').digest as string;

  it('covered window, nothing seen: unmatched, WITHOUT missing-evidence', () => {
    const r = reconcile(payload, digest, [], {
      allowPartial: false,
      evidenceWindow: { from: '2026-08-01T00:00:00Z', to: '2026-09-30T00:00:00Z' },
    });
    expect(r.flags).not.toContain('missing-evidence');
    expect(r.closureReadiness).toBe('not-satisfied');
  });

  it('window that could not have seen it: missing-evidence flag', () => {
    const r = reconcile(payload, digest, [], {
      allowPartial: false,
      evidenceWindow: { from: '2026-09-15T00:00:00Z' },
    });
    expect(r.flags).toContain('missing-evidence');
  });

  it('pruned history: missing-evidence, not an absence of payment', () => {
    const r = reconcile(payload, digest, [], {
      allowPartial: false,
      evidenceWindow: { from: '2026-08-01T00:00:00Z', prunedBefore: '2026-09-10T00:00:00Z' },
    });
    expect(r.flags).toContain('missing-evidence');
  });

  it('the two produce DIFFERENT records, which is the whole point', () => {
    const covered = reconcile(payload, digest, [], {
      allowPartial: false,
      evidenceWindow: { from: '2026-08-01T00:00:00Z', to: '2026-09-30T00:00:00Z' },
    });
    const missed = reconcile(payload, digest, [], {
      allowPartial: false,
      evidenceWindow: { from: '2026-09-15T00:00:00Z' },
    });
    expect(covered.recordId).not.toBe(missed.recordId);
  });

  it('no window stated at all is treated as the weaker claim', () => {
    // An adapter that cannot say what it covered gets the cautious reading.
    const r = reconcile(payload, digest, [], { allowPartial: false });
    expect(r.flags).toContain('missing-evidence');
  });
});

describe('a record feeds reconciliation unchanged', () => {
  it('the captured devnet update is an OFFER, and cannot be reconciled as a payment (A01)', () => {
    /*
     * This test used to convert the record and assert `amount: 'exact'`,
     * `receiver: 'match'`, `instrument: 'match'`. Every one of those was true
     * of the OFFER, and none of them was evidence that the payee had been paid:
     * the update creates a `TransferInstruction`, which the receiver had not
     * yet accepted. The third review made the same journey on a real ledger
     * with a transfer that was later REJECTED and got `eligible-for-closure`.
     *
     * What this fixture can still show is the refusal. The settled path needs
     * an acceptance update, and the only complete one we hold is LocalNet's, in
     * `lifecycle.test.ts`: `transfer-accept-devnet.json` is a submission
     * response (`{updateId, completionOffset}`), not the update itself. Capturing
     * a devnet acceptance is ROADMAP §6 work.
     */
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    expect(r.record.lifecycle).toBe('offered');
    expect(r.record.digest).toBe(capture.digest);
    expect(() => toSettlementObservation(r.record)).toThrow(/offered/);
  });

  it('an offer forced into reconcile as correlation evidence cannot close', () => {
    const r = recordFromUpdate(available.rawResponse, INPUT);
    if (!r.ok) throw new Error('expected a record');
    const result = reconcile(
      capture.request as PayvolPayload,
      capture.digest,
      [
        {
          observationId: r.record.observationId,
          lifecycle: r.record.lifecycle,
          updateId: r.record.updateId,
          digest: r.record.digest,
          profile: r.record.profile,
          instrument: r.record.instrument,
          amount: r.record.amount,
          receiver: r.record.receiver,
          effectiveAt: r.record.offeredAt,
          observedAt: r.record.observedAt,
        },
      ],
      { allowPartial: false, evidenceWindow: { from: '2026-08-01T00:00:00Z' } },
    );
    expect(result.closureReadiness).not.toBe('eligible-for-closure');
    expect(result.malformed?.join(' ')).toMatch(/lifecycle/);
  });
});
