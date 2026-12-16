/**
 * A contract id is not evidence that value arrived (R02, R03).
 *
 * The first cut of `resolveOffer` took `receiverHoldingCids` from the accept
 * result, filtered it down to the ids it could find created in the same update,
 * and settled on whatever survived. The follow-up review showed three things
 * that accepts, each by mutating a real acceptance:
 *
 *   - an acceptance naming two credited holdings and creating one → settled;
 *   - a credited holding with its payload deleted → settled;
 *   - a credited holding created for **somebody else** → settled.
 *
 * Membership of a contract id in a list is not evidence. What the holding SAYS
 * is, and the token standard puts that in the `Holding` interface view —
 * `{owner, instrumentId, amount}`, the same shape for every registry. A
 * registry's private `createArgument` is not: Amulet states its amount as
 * `{initialAmount, createdAt, ratePerRound}`, which is one token's shape.
 *
 * R03 is the other half: a record whose lifecycle changed could not say which
 * event changed it. Every resolution now carries the update id, the contract,
 * the choice, the ledger time and a hash of the raw response.
 *
 * The shapes below are synthetic and say so. They are the CLASS; the real
 * ledger evidence is in `lifecycle.test.ts` and `examples/localnet-e2e/`.
 */
import { describe, expect, it } from 'vitest';

import { hashSource, recordFromUpdate, resolveOffer, toSettlementObservation } from './observe';
import type { ObservationRecord, RecordFromUpdateInput, TransferTrustPolicy } from './observe';

const PKG = 'fixture-package';
const IFACE = 'fixture-interface';
const HOLDING_IFACE = 'fixture-holding-interface';
const PAYEE = 'payvol-fixture-payee::1220ffff';
const INSTRUMENT = { admin: 'DSO::1220be58', id: 'Amulet' };

const TRUST: TransferTrustPolicy = {
  offerTemplates: [{ packageId: PKG, module: 'Fixture.Transfers', entity: 'TransferInstruction' }],
  offerInterfaces: [{ packageId: IFACE, module: 'Fixture.Api', entity: 'TransferInstruction' }],
  holdingInterfaces: [
    { packageId: HOLDING_IFACE, module: 'Fixture.Api.Holding', entity: 'Holding' },
  ],
  choices: { accept: ['Accept'], reject: ['Reject'], withdraw: ['Withdraw'] },
  completedResultTag: 'Completed',
};
const intake = (id: string): RecordFromUpdateInput => ({
  observationId: id,
  observedAt: '2026-09-12T12:00:00Z',
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  trust: TRUST,
});

const offerUpdate = {
  update: {
    Transaction: {
      value: {
        updateId: 'offer-update',
        effectiveAt: '2026-09-12T11:00:00Z',
        events: [
          {
            CreatedEvent: {
              templateId: `${PKG}:Fixture.Transfers:TransferInstruction`,
              contractId: 'offer-contract',
              createArgument: {
                transfer: {
                  receiver: PAYEE,
                  amount: '100',
                  instrumentId: INSTRUMENT,
                  meta: {
                    values: { 'payvol.xyz/request-digest': 'd', 'payvol.xyz/profile': '0.2-draft' },
                  },
                },
              },
            },
          },
        ],
      },
    },
  },
};

/** A credited holding as the token standard's interface view reports it. */
const holding = (
  contractId: string,
  over: { owner?: string; amount?: string; instrument?: unknown; viewCode?: number } = {},
): Record<string, unknown> => ({
  CreatedEvent: {
    templateId: `${PKG}:Fixture.Registry:Coin`,
    contractId,
    // A registry's own payload, in a shape only that registry knows.
    createArgument: { owner: over.owner ?? PAYEE, amount: { initialAmount: '100' } },
    interfaceViews: [
      {
        interfaceId: `${HOLDING_IFACE}:Fixture.Api.Holding:Holding`,
        viewStatus: { code: over.viewCode ?? 0, message: '', details: [] },
        viewValue: {
          owner: over.owner ?? PAYEE,
          instrumentId: over.instrument ?? INSTRUMENT,
          amount: over.amount ?? '100',
          lock: null,
        },
      },
    ],
  },
});

const acceptUpdate = (
  creditedIds: string[],
  createdHoldings: Record<string, unknown>[],
): unknown => ({
  update: {
    Transaction: {
      value: {
        updateId: 'accept-update',
        effectiveAt: '2026-09-12T11:02:00Z',
        events: [
          {
            ExercisedEvent: {
              contractId: 'offer-contract',
              consuming: true,
              choice: 'Accept',
              templateId: `${PKG}:Fixture.Transfers:TransferInstruction`,
              interfaceId: `${IFACE}:Fixture.Api:TransferInstruction`,
              exerciseResult: {
                output: { tag: 'Completed', value: { receiverHoldingCids: creditedIds } },
              },
            },
          },
          ...createdHoldings,
        ],
      },
    },
  },
});

const offer = (): ObservationRecord => {
  const r = recordFromUpdate(offerUpdate, intake('offer'));
  if (!r.ok) throw new Error(r.missing.join(', '));
  return r.record;
};

describe('the happy path still works, and says what arrived', () => {
  const update = acceptUpdate(['holding-1'], [holding('holding-1')]);

  it('one credited holding, verified through its own view', () => {
    const r = resolveOffer(offer(), update, intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.lifecycle).toBe('settled');
    expect(r.record.settlement?.credited).toEqual([
      { contractId: 'holding-1', owner: PAYEE, instrument: INSTRUMENT, amount: '100' },
    ]);
  });

  it('the amount is what was credited, not what was asked for', () => {
    const short = acceptUpdate(['h1'], [holding('h1', { amount: '60' })]);
    const r = resolveOffer(offer(), short, intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // The offer asked for 100. Reconciliation decides partial; this records 60.
    expect(r.record.amount).toBe('60');
  });

  it('several credited holdings sum, exactly', () => {
    const split = acceptUpdate(
      ['h1', 'h2'],
      [holding('h1', { amount: '0.1' }), holding('h2', { amount: '0.2' })],
    );
    const r = resolveOffer(offer(), split, intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.amount).toBe('0.3');
  });
});

describe('incomplete evidence is not a settlement (R02)', () => {
  it('a named holding with no created event refuses, naming the id', () => {
    const update = acceptUpdate(['holding-1', 'never-created'], [holding('holding-1')]);
    const r = resolveOffer(offer(), update, intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/never-created/);
  });

  it('a credited holding with no interface view refuses', () => {
    const bare = { CreatedEvent: { templateId: `${PKG}:X:Y`, contractId: 'holding-1' } };
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [bare]), intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/no trusted holding interface view/);
  });

  it('a view for an interface the policy does not trust refuses', () => {
    const other = holding('holding-1');
    (
      (other.CreatedEvent as { interfaceViews: { interfaceId: string }[] }).interfaceViews[0] as {
        interfaceId: string;
      }
    ).interfaceId = 'someone-else:Not.The:Holding';
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [other]), intake('settled'));
    expect(r.ok).toBe(false);
  });

  it('a view that did not compute refuses', () => {
    const failed = holding('holding-1', { viewCode: 3 });
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [failed]), intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/did not compute/);
  });

  it('a holding credited to somebody else refuses, naming both parties', () => {
    const wrong = holding('holding-1', { owner: 'someone-else::1220aa' });
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [wrong]), intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/someone-else/);
    expect(r.missing.join(' ')).toMatch(/receiver/);
  });

  it('a holding in a different instrument refuses', () => {
    const other = holding('holding-1', { instrument: { admin: 'DSO::1220be58', id: 'NotAmulet' } });
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [other]), intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/NotAmulet/);
  });

  it('a view stating an unusable amount refuses', () => {
    for (const amount of ['-1', '', 'lots', '1e3']) {
      const bad = holding('holding-1', { amount });
      const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [bad]), intake('settled'));
      expect(r.ok, amount).toBe(false);
    }
  });

  it('the same holding named twice refuses, naming the repeat (R04)', () => {
    /*
     * The loop resolved every named id and nothing said they had to be
     * distinct, so one contract named twice was counted twice: a single 0.75
     * credit against a request for 1.50 totalled 1.50 and reconciled `exact`,
     * `eligible-for-closure`. Refused rather than de-duplicated — a result
     * that names one credited holding twice contradicts itself, and quietly
     * collapsing the repeat makes incoherent evidence look coherent.
     */
    const update = acceptUpdate(['h1', 'h1'], [holding('h1', { amount: '0.75' })]);
    const r = resolveOffer(offer(), update, intake('settled'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/h1 is named more than once/);
  });

  it('a repeat anywhere in a longer list is caught', () => {
    const update = acceptUpdate(
      ['h1', 'h2', 'h1'],
      [holding('h1', { amount: '0.5' }), holding('h2', { amount: '0.5' })],
    );
    expect(resolveOffer(offer(), update, intake('settled')).ok).toBe(false);
  });

  it('but two DISTINCT holdings of the same amount still sum', () => {
    // The control the refusal must not swallow: 0.75 + 0.75 really is 1.50
    // when they are two holdings.
    const update = acceptUpdate(
      ['h1', 'h2'],
      [holding('h1', { amount: '0.75' }), holding('h2', { amount: '0.75' })],
    );
    const r = resolveOffer(offer(), update, intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.amount).toBe('1.50');
    expect(r.record.settlement?.credited).toHaveLength(2);
  });

  it('and one holding named once is unchanged', () => {
    const r = resolveOffer(
      offer(),
      acceptUpdate(['h1'], [holding('h1', { amount: '0.75' })]),
      intake('settled'),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.amount).toBe('0.75');
    expect(r.record.settlement?.credited).toHaveLength(1);
  });

  it('no credited holdings at all is unknown, not settled', () => {
    const r = resolveOffer(offer(), acceptUpdate([], []), intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.lifecycle).toBe('unknown');
    expect(() => toSettlementObservation(r.record)).toThrow();
  });

  it('a policy naming no holding interface cannot verify a settlement', () => {
    const r = resolveOffer(offer(), acceptUpdate(['holding-1'], [holding('holding-1')]), {
      ...intake('settled'),
      trust: { ...TRUST, holdingInterfaces: [] },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/holdingInterfaces/);
  });
});

describe('the record says which event resolved it (R03)', () => {
  const accept = acceptUpdate(['holding-1'], [holding('holding-1')]);
  const rejectUpdate = {
    update: {
      Transaction: {
        value: {
          updateId: 'reject-update',
          effectiveAt: '2026-09-12T11:03:00Z',
          events: [
            {
              ExercisedEvent: {
                contractId: 'offer-contract',
                consuming: true,
                choice: 'Reject',
                templateId: `${PKG}:Fixture.Transfers:TransferInstruction`,
                interfaceId: `${IFACE}:Fixture.Api:TransferInstruction`,
              },
            },
          ],
        },
      },
    },
  };

  it('a settled record carries the acceptance source hash, not only the offer’s', () => {
    const r = resolveOffer(offer(), accept, intake('settled'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.resolution?.sourceHash).toBe(hashSource(accept));
    expect(r.record.sourceHash).toBe(hashSource(offerUpdate));
    expect(r.record.resolution?.sourceHash).not.toBe(r.record.sourceHash);
  });

  it('and the update, the contract, the choice and the ledger time', () => {
    const r = resolveOffer(offer(), accept, intake('settled'));
    if (!r.ok) return;
    expect(r.record.resolution).toEqual({
      updateId: 'accept-update',
      contractId: 'offer-contract',
      choice: 'Accept',
      effectiveAt: '2026-09-12T11:02:00Z',
      sourceHash: hashSource(accept),
    });
  });

  it('a terminal record carries the same, which it used to carry none of', () => {
    const r = resolveOffer(offer(), rejectUpdate, intake('rejected'));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.lifecycle).toBe('rejected');
    expect(r.record.resolution).toEqual({
      updateId: 'reject-update',
      contractId: 'offer-contract',
      choice: 'Reject',
      effectiveAt: '2026-09-12T11:03:00Z',
      sourceHash: hashSource(rejectUpdate),
    });
  });

  it('an offer record carries no resolution, because nothing has resolved it', () => {
    expect(offer().resolution).toBeUndefined();
  });

  it('the evidence survives a round trip through JSON, which is the point', () => {
    const r = resolveOffer(offer(), accept, intake('settled'));
    if (!r.ok) return;
    const reloaded = JSON.parse(JSON.stringify(r.record)) as ObservationRecord;
    expect(reloaded.resolution?.sourceHash).toBe(hashSource(accept));
    expect(reloaded.settlement?.credited?.[0]?.owner).toBe(PAYEE);
    expect(() => toSettlementObservation(reloaded)).not.toThrow();
  });
});
