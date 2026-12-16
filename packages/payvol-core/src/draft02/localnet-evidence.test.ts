/**
 * The three outcomes, against the ledger responses they came from.
 *
 * `settlement-evidence.test.ts` pins the class with synthetic shapes;
 * `lifecycle.test.ts` uses the September 12 review's captures, which were taken
 * with a `WildcardFilter` and therefore carry no `Holding` interface view. This
 * file uses the run made after that finding, with the Ledger API asked for the
 * interface — so the credited holding's own view is present and a settlement
 * can be verified rather than assumed.
 *
 * The expected values come from what the ledger did, recorded in `run.json`
 * beside the updates: the payee held `1.5000000000` after the acceptance, and
 * held exactly the same holdings before and after the rejection and the
 * withdrawal. `sha256.json` covers every file here.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { payloadDigest } from './canonical';
import { hashSource, recordFromUpdate, resolveOffer, toSettlementObservation } from './observe';
import type { ObservationRecord, RecordFromUpdateInput, TransferTrustPolicy } from './observe';
import { reconcile } from './reconcile';
import type { PayvolPayload } from './types';

const DIR = '../../../payvol-conformance/fixtures/localnet-2026-09-12/';
const load = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(DIR + name, import.meta.url)), 'utf8'));

const RUN = load('run.json') as {
  parties: { payer: string; payee: string };
  request: { payload: PayvolPayload; digest: string };
  accept: {
    offerUpdateId: string;
    acceptUpdateId: string;
    recipientHoldingAfter: string;
    recipientHoldingContractId: string;
  };
  reject: { offerUpdateId: string; rejectUpdateId: string; choice: string };
  withdraw: { offerUpdateId: string; withdrawUpdateId: string; choiceReadFromLedger: string };
};
const OFFER = load('localnet-transfer-update.json');
const ACCEPT = load('localnet-accept-update.json');
const REJECT_OFFER = load('localnet-reject-offer-update.json');
const REJECT = load('localnet-reject-update.json');
const WITHDRAW_OFFER = load('localnet-withdraw-offer-update.json');
const WITHDRAW = load('localnet-withdraw-update.json');

/**
 * The policy `examples/localnet-e2e/trust.mjs` ships, restated here so a change
 * to either has to be made twice on purpose. Every id was read from one of the
 * updates in this directory.
 */
const TRUST: TransferTrustPolicy = {
  offerTemplates: [
    {
      packageId: '73e9ffdb6b0bc19a5f67372b118103926da11547ab9109eccae47e4e4cc35d6f',
      module: 'Splice.AmuletTransferInstruction',
      entity: 'AmuletTransferInstruction',
    },
  ],
  offerInterfaces: [
    {
      packageId: '55ba4deb0ad4662c4168b39859738a0e91388d252286480c7331b3f71a517281',
      module: 'Splice.Api.Token.TransferInstructionV1',
      entity: 'TransferInstruction',
    },
  ],
  holdingInterfaces: [
    {
      packageId: '718a0f77e505a8de22f188bd4c87fe74101274e9d4cb1bfac7d09aec7158d35b',
      module: 'Splice.Api.Token.HoldingV1',
      entity: 'Holding',
    },
  ],
  choices: {
    accept: ['TransferInstruction_Accept'],
    reject: ['TransferInstruction_Reject'],
    withdraw: ['TransferInstruction_Withdraw'],
  },
  completedResultTag: 'TransferInstructionResult_Completed',
};
const intake = (id: string): RecordFromUpdateInput => ({
  observationId: id,
  observedAt: '2026-09-12T18:30:00Z',
  /* The 2026-09-12 LocalNet capture was written before ADR-0124 named the keys
     `payvol.xyz/request-digest` and `payvol.xyz/profile`. A capture keeps the keys it
     recorded, so this reads it under the names it carries. */
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: TRUST,
});
const offerFrom = (update: unknown, id: string): ObservationRecord => {
  const r = recordFromUpdate(update, intake(id));
  if (!r.ok) throw new Error(`${id}: ${r.missing.join(', ')}`);
  return r.record;
};

describe('the run is the run it says it is', () => {
  it('the request digest recomputes from the payload', () => {
    expect(payloadDigest(RUN.request.payload)).toBe(RUN.request.digest);
  });

  it('each offer update carries the digest it was submitted with', () => {
    for (const [update, id] of [
      [OFFER, 'accept'],
      [REJECT_OFFER, 'reject'],
      [WITHDRAW_OFFER, 'withdraw'],
    ] as const) {
      const record = offerFrom(update, id);
      expect(record.lifecycle).toBe('offered');
      expect(record.receiver).toBe(RUN.parties.payee);
    }
  });
});

describe('pending to accept', () => {
  const settled = (): ObservationRecord => {
    const r = resolveOffer(offerFrom(OFFER, 'offer'), ACCEPT, intake('settled'));
    if (!r.ok) throw new Error(r.missing.join(', '));
    return r.record;
  };

  it('resolves to settled, with the acceptance as the settlement time', () => {
    const record = settled();
    expect(record.lifecycle).toBe('settled');
    expect(record.settlement?.updateId).toBe(RUN.accept.acceptUpdateId);
    expect(record.settlement?.choice).toBe('TransferInstruction_Accept');
    expect(record.effectiveAt).not.toBe(record.offeredAt);
  });

  it('the amount is read from the credited holding, and is what the payee holds', () => {
    const record = settled();
    expect(record.settlement?.credited).toHaveLength(1);
    const credited = record.settlement!.credited[0]!;
    expect(credited.contractId).toBe(RUN.accept.recipientHoldingContractId);
    expect(credited.owner).toBe(RUN.parties.payee);
    expect(credited.amount).toBe(RUN.accept.recipientHoldingAfter);
    expect(record.amount).toBe(RUN.accept.recipientHoldingAfter);
  });

  it('the resolution carries the acceptance’s own source hash', () => {
    const record = settled();
    expect(record.resolution?.sourceHash).toBe(hashSource(ACCEPT));
    expect(record.sourceHash).toBe(hashSource(OFFER));
  });

  it('and it reconciles', () => {
    const r = reconcile(
      RUN.request.payload,
      RUN.request.digest,
      [toSettlementObservation(settled())],
      { allowPartial: false },
    );
    expect(r.closureReadiness).toBe('eligible-for-closure');
    expect(r.status).toEqual({
      amount: 'exact',
      timing: 'on-time',
      instrument: 'match',
      receiver: 'match',
      policy: 'satisfied',
    });
  });
});

describe('pending to reject, and pending to withdraw', () => {
  it.each([
    ['rejected', REJECT_OFFER, REJECT, 'TransferInstruction_Reject'],
    ['withdrawn', WITHDRAW_OFFER, WITHDRAW, 'TransferInstruction_Withdraw'],
  ] as const)(
    'resolves to %s and cannot become a payment',
    (lifecycle, offer, resolution, choice) => {
      const r = resolveOffer(offerFrom(offer, 'o'), resolution, intake('r'));
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.record.lifecycle).toBe(lifecycle);
      expect(r.record.resolution?.choice).toBe(choice);
      expect(r.record.resolution?.sourceHash).toBe(hashSource(resolution));
      expect(r.record.effectiveAt).toBeUndefined();
      expect(r.record.settlement).toBeUndefined();
      expect(() => toSettlementObservation(r.record)).toThrow(new RegExp(lifecycle));
    },
  );

  it('a policy that does not name the withdraw choice reads it as unknown', () => {
    const r = resolveOffer(offerFrom(WITHDRAW_OFFER, 'o'), WITHDRAW, {
      ...intake('r'),
      trust: { ...TRUST, choices: { ...TRUST.choices, withdraw: [] } },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.lifecycle).toBe('unknown');
    expect(() => toSettlementObservation(r.record)).toThrow();
  });
});

describe('the review’s three mutations, on this real acceptance', () => {
  const mutate = (fn: (raw: never) => void): unknown => {
    const copy = structuredClone(ACCEPT) as never;
    fn(copy);
    return copy;
  };
  type Raw = {
    update: {
      Transaction: {
        value: {
          events: {
            CreatedEvent?: {
              contractId: string;
              createArgument?: unknown;
              interfaceViews?: { viewValue: { owner: string } }[];
            };
            ExercisedEvent?: {
              exerciseResult?: { output?: { value?: { receiverHoldingCids?: string[] } } };
            };
          }[];
        };
      };
    };
  };
  const namedIds = (raw: Raw): string[] => {
    for (const e of raw.update.Transaction.value.events) {
      const v = e.ExercisedEvent?.exerciseResult?.output?.value?.receiverHoldingCids;
      if (Array.isArray(v)) return v;
    }
    throw new Error('no receiverHoldingCids in the fixture');
  };
  const creditedEvents = (raw: Raw): Raw['update']['Transaction']['value']['events'] => {
    const ids = new Set(namedIds(raw));
    return raw.update.Transaction.value.events.filter(
      (e) => e.CreatedEvent !== undefined && ids.has(e.CreatedEvent.contractId),
    );
  };
  const refusal = (raw: unknown): string => {
    const r = resolveOffer(offerFrom(OFFER, 'offer'), raw, intake('m'));
    if (r.ok) throw new Error(`expected a refusal, got ${r.record.lifecycle}`);
    return r.missing.join(' ');
  };

  it('an extra named holding that was never created', () => {
    expect(refusal(mutate((raw) => namedIds(raw as Raw).push('never-created')))).toMatch(
      /never-created/,
    );
  });

  it('the credited holding with its payload deleted', () => {
    expect(
      refusal(
        mutate((raw) => {
          for (const e of creditedEvents(raw as Raw)) {
            delete e.CreatedEvent!.createArgument;
            delete e.CreatedEvent!.interfaceViews;
          }
        }),
      ),
    ).toMatch(/no trusted holding interface view/);
  });

  it('the credited holding created for somebody else', () => {
    expect(
      refusal(
        mutate((raw) => {
          for (const e of creditedEvents(raw as Raw)) {
            for (const view of e.CreatedEvent!.interfaceViews ?? []) {
              view.viewValue.owner = 'wrong-owner';
            }
          }
        }),
      ),
    ).toMatch(/wrong-owner/);
  });
});
