/**
 * An offer is not a settlement (A01, A03, A04, A05, A11).
 *
 * The third review created a real transfer on a fresh LocalNet, had the
 * recipient **reject** it with their own key, and then fed the persisted
 * observation back through this library:
 *
 *     closureReadiness: 'eligible-for-closure',  flags: []
 *
 * The ledger had enforced the rejection correctly. Our observation model had
 * nowhere to record that it happened: `recordFromUpdate` read the creation of a
 * `TransferInstruction` — an offer awaiting acceptance — and produced a record
 * whose `effectiveAt` was the moment the OFFER was made, which
 * `toSettlementObservation` then handed to `reconcile` as a settlement.
 *
 * These tests run against the reviewer's raw LocalNet updates, checked in under
 * `packages/payvol-conformance/fixtures/localnet-2026-09-12-review/`. The expected results are read from what
 * the ledger did, not from what this code produces: update
 * `1220f5eb…` is an offer that was **rejected** by `122017b9…`, and update
 * `1220b8af…` is an offer that was **accepted** by `12206ec4…`, crediting the
 * payee `1.5000000000` CC.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { payloadDigest } from './canonical';
import {
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  type ObservationRecord,
  type RecordFromUpdateInput,
  type TransferTrustPolicy,
} from './observe';
import { reconcile } from './reconcile';
import type { PayvolPayload } from './types';

const ART = (name: string): unknown =>
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(
          `../../../payvol-conformance/fixtures/localnet-2026-09-12-review/${name}`,
          import.meta.url,
        ),
      ),
      'utf8',
    ),
  );

const OFFER_ACCEPTED = ART('localnet-transfer-update.json');
const ACCEPT = ART('localnet-accept-update.json');
const OFFER_REJECTED = ART('localnet-rejected-offer-update.json');
const REJECT = ART('localnet-rejection-update.json');
const REJECTED_RUN = ART('localnet-rejected-payment.json') as {
  payload: PayvolPayload;
  digest: string;
};

/**
 * The trust policy for the network those updates came from.
 *
 * Every value is read from the updates themselves and nothing is generalised:
 * these package ids are what that LocalNet had deployed, and a different
 * network runs different ones. Core ships no default — this lives in a test,
 * and in `examples/localnet-e2e/`, because it is deployment configuration.
 *
 * `withdraw` is empty on purpose: the reviewer's run produced an accept and a
 * reject, so those two choice names are measured. No withdraw update exists to
 * read a name from, and inventing one would be the thing this file exists to
 * stop.
 */
const LOCALNET: TransferTrustPolicy = {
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
  choices: {
    accept: ['TransferInstruction_Accept'],
    reject: ['TransferInstruction_Reject'],
    withdraw: [],
  },
  /*
   * The Holding interface as the ledger reports it, read from a real
   * `CreatedEvent.interfaceViews` entry. The wallet SDK's own constant for the
   * same interface is a different package id, which is why a constant is not
   * evidence (R02).
   */
  holdingInterfaces: [
    {
      packageId: '718a0f77e505a8de22f188bd4c87fe74101274e9d4cb1bfac7d09aec7158d35b',
      module: 'Splice.Api.Token.HoldingV1',
      entity: 'Holding',
    },
  ],
  completedResultTag: 'TransferInstructionResult_Completed',
};

const intake = (observationId: string): RecordFromUpdateInput => ({
  observationId,
  observedAt: '2026-09-12T12:00:00Z',
  /* Real LocalNet captures under packages/payvol-conformance/fixtures/localnet-2026-09-12-review/, written before
     ADR-0124 named the keys payvol.xyz/request-digest and payvol.xyz/profile. A
     capture keeps the keys it recorded, so it is read under the names it carries. */
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: LOCALNET,
});

const offerRecord = (update: unknown, id = 'obs-offer'): ObservationRecord => {
  const r = recordFromUpdate(update, intake(id));
  if (!r.ok) throw new Error(`fixture did not parse: ${r.missing.join(', ')}`);
  return r.record;
};

describe('the offer the ledger REJECTED never closes anything', () => {
  const payload = REJECTED_RUN.payload;
  const digest = REJECTED_RUN.digest;

  it('the fixture is the run the reviewer made: digest recomputes', () => {
    expect(payloadDigest(payload)).toBe(digest);
  });

  it('reading the offer update produces an offer, not a settlement', () => {
    const record = offerRecord(OFFER_REJECTED);
    expect(record.lifecycle).toBe('offered');
    expect(record.digest).toBe(digest);
    // The offer's own creation time is recorded as what it is, and is not
    // presented as a settlement time.
    expect(record.offeredAt).toBe('2026-09-12T11:53:59.270156Z');
    expect(record.effectiveAt).toBeUndefined();
  });

  it('an offer cannot be turned into a settlement observation', () => {
    const record = offerRecord(OFFER_REJECTED);
    expect(() => toSettlementObservation(record)).toThrow(/offered/);
  });

  it('the rejection update resolves the offer to rejected', () => {
    const resolved = resolveOffer(offerRecord(OFFER_REJECTED), REJECT, intake('obs-rejected'));
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    expect(resolved.record.lifecycle).toBe('rejected');
    expect(resolved.record.effectiveAt).toBeUndefined();
  });

  it('a rejected offer cannot become a settlement observation either', () => {
    const resolved = resolveOffer(offerRecord(OFFER_REJECTED), REJECT, intake('obs-rejected'));
    if (!resolved.ok) throw new Error('fixture did not resolve');
    expect(() => toSettlementObservation(resolved.record)).toThrow(/rejected/);
  });

  it('reconcile refuses an observation that does not say it settled', () => {
    for (const lifecycle of ['offered', 'rejected', 'withdrawn', 'unknown'] as const) {
      const r = reconcile(
        payload,
        digest,
        [
          {
            observationId: 'obs-1',
            updateId: 'update-1',
            lifecycle,
            digest,
            profile: '0.2-draft',
            instrument: payload.requestedReceive.instrument,
            amount: payload.requestedReceive.amount,
            receiver: payload.payee.party,
            effectiveAt: '2026-09-12T11:53:59.270156Z',
          },
        ],
        { allowPartial: false },
      );
      expect(r.closureReadiness).not.toBe('eligible-for-closure');
      expect(r.flags).toContain('missing-evidence');
    }
  });

  it('the record persisted before the rejection stays unusable after a reload', () => {
    // The exact shape the review reported: a persisted offer observation, read
    // back from JSON, must not produce eligibility a second time.
    const record = offerRecord(OFFER_REJECTED);
    const reloaded = JSON.parse(JSON.stringify(record)) as ObservationRecord;
    expect(reloaded.lifecycle).toBe('offered');
    expect(() => toSettlementObservation(reloaded)).toThrow();
  });
});

describe('an acceptance captured without the Holding view cannot be verified (R02)', () => {
  /*
   * The September 12 review captured its updates with a `WildcardFilter`, so
   * every `CreatedEvent` in them has `interfaceViews: []`. The contract ids of
   * the credited holdings are there; what those holdings SAY is not. The first
   * cut of `resolveOffer` settled on the ids alone, and the follow-up review
   * showed what that accepts: a named holding with no created event, a created
   * holding with no payload, and a holding created for somebody else.
   *
   * So this capture now refuses, and says why. The settled path is proved
   * against our own capture, which asks the Ledger API for the interface.
   */
  it('refuses, naming the missing view rather than settling on a contract id', () => {
    const resolved = resolveOffer(offerRecord(OFFER_ACCEPTED), ACCEPT, intake('obs-settled'));
    expect(resolved.ok).toBe(false);
    if (resolved.ok) return;
    expect(resolved.missing.join(' ')).toMatch(/no trusted holding interface view/);
  });

  it('the ids it names are real, which is exactly why they are not enough', () => {
    const named = JSON.stringify(ACCEPT).includes(
      '0003464b16549ee432330239261d474572eec50e892e5b5608eb2f3baaa1a68379ca1212200badd1cbf94a08dab2f3149b1047ef6a392502be819259a0af11479b00ba3508',
    );
    expect(named).toBe(true);
  });
});

describe('trust comes from configuration, never from the update', () => {
  it('no policy means no record at all', () => {
    const r = recordFromUpdate(OFFER_ACCEPTED, {
      observationId: 'obs',
      observedAt: '2026-09-12T12:00:00Z',
      metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/trust/i);
  });

  it('a template whose NAME merely contains TransferInstruction is refused (A03)', () => {
    const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: { Transaction: { value: { events: { CreatedEvent?: { templateId: string } }[] } } };
    };
    tampered.update.Transaction.value.events[0]!.CreatedEvent!.templateId =
      'untrusted:FakeTransferInstruction:SomethingElse';
    expect(recordFromUpdate(tampered, intake('obs')).ok).toBe(false);
  });

  it('the right module and entity under the WRONG package id is refused', () => {
    const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: { Transaction: { value: { events: { CreatedEvent?: { templateId: string } }[] } } };
    };
    tampered.update.Transaction.value.events[0]!.CreatedEvent!.templateId =
      'deadbeef:Splice.AmuletTransferInstruction:AmuletTransferInstruction';
    expect(recordFromUpdate(tampered, intake('obs')).ok).toBe(false);
  });

  it('a second trusted package id is honoured, so one network is not hard-coded', () => {
    const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: { Transaction: { value: { events: { CreatedEvent?: { templateId: string } }[] } } };
    };
    tampered.update.Transaction.value.events[0]!.CreatedEvent!.templateId =
      'aaaa1111:Splice.AmuletTransferInstruction:AmuletTransferInstruction';
    const twoPackages: TransferTrustPolicy = {
      ...LOCALNET,
      offerTemplates: [
        ...LOCALNET.offerTemplates,
        {
          packageId: 'aaaa1111',
          module: 'Splice.AmuletTransferInstruction',
          entity: 'AmuletTransferInstruction',
        },
      ],
    };
    const r = recordFromUpdate(tampered, { ...intake('obs'), trust: twoPackages });
    expect(r.ok).toBe(true);
  });
});

describe('two transfers in one update are two, not one (A04)', () => {
  it('a second candidate creation is an ambiguity, not something to drop', () => {
    const doubled = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: { Transaction: { value: { events: { CreatedEvent?: { contractId: string } }[] } } };
    };
    const copy = JSON.parse(JSON.stringify(doubled.update.Transaction.value.events[0])) as {
      CreatedEvent: { contractId: string };
    };
    copy.CreatedEvent.contractId = 'a-different-contract';
    doubled.update.Transaction.value.events.push(copy);
    const r = recordFromUpdate(doubled, intake('obs'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/two|ambiguous|more than one/i);
  });

  it('the same event seen twice is not two transfers', () => {
    // Two entries naming the SAME contract are one transfer reported twice, and
    // that is not the ambiguity above.
    const doubled = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: { Transaction: { value: { events: unknown[] } } };
    };
    doubled.update.Transaction.value.events.push(
      JSON.parse(JSON.stringify(doubled.update.Transaction.value.events[0])),
    );
    expect(recordFromUpdate(doubled, intake('obs')).ok).toBe(true);
  });
});

describe('an observation identity is required and unique (A05)', () => {
  const payload = REJECTED_RUN.payload;
  const digest = REJECTED_RUN.digest;
  const settled = (over: Record<string, unknown>): Record<string, unknown> => ({
    observationId: 'obs-1',
    updateId: 'update-1',
    lifecycle: 'settled',
    digest,
    profile: '0.2-draft',
    instrument: payload.requestedReceive.instrument,
    amount: '0.625',
    receiver: payload.payee.party,
    effectiveAt: '2026-09-12T11:53:59.270156Z',
    ...over,
  });

  it('an empty observationId is refused by the adapter', () => {
    expect(recordFromUpdate(OFFER_ACCEPTED, { ...intake(''), observationId: '' }).ok).toBe(false);
  });

  it('two observations sharing one id cannot close', () => {
    const r = reconcile(
      payload,
      digest,
      [settled({}), settled({ updateId: 'update-2' })] as never,
      { allowPartial: true },
    );
    expect(r.closureReadiness).not.toBe('eligible-for-closure');
  });

  it('a missing observationId cannot close, and is not reported as null', () => {
    const without = settled({});
    delete without.observationId;
    const r = reconcile(payload, digest, [without] as never, { allowPartial: false });
    expect(r.closureReadiness).not.toBe('eligible-for-closure');
    expect(r.observations).not.toContain(null);
  });

  it('two distinct ids over two distinct updates still sum', () => {
    const r = reconcile(
      payload,
      digest,
      [settled({}), settled({ observationId: 'obs-2', updateId: 'update-2' })] as never,
      { allowPartial: true },
    );
    expect(r.aggregate?.total).toBe('1.250');
  });
});

describe('nested required fields are required (A11)', () => {
  it('an empty instrument admin or id is refused', () => {
    for (const instrumentId of [
      { admin: '', id: '' },
      { admin: '', id: 'Amulet' },
      { admin: 'DSO::1220', id: '' },
      { admin: '   ', id: 'Amulet' },
    ]) {
      const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
        update: {
          Transaction: {
            value: {
              events: {
                CreatedEvent?: { createArgument: { transfer: { instrumentId: unknown } } };
              }[];
            };
          };
        };
      };
      tampered.update.Transaction.value.events[0]!.CreatedEvent!.createArgument.transfer.instrumentId =
        instrumentId;
      const r = recordFromUpdate(tampered, intake('obs'));
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.missing.join(' ')).toMatch(/instrument/);
    }
  });

  it('an empty receiver is refused', () => {
    const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
      update: {
        Transaction: {
          value: {
            events: { CreatedEvent?: { createArgument: { transfer: { receiver: string } } } }[];
          };
        };
      };
    };
    tampered.update.Transaction.value.events[0]!.CreatedEvent!.createArgument.transfer.receiver =
      '';
    expect(recordFromUpdate(tampered, intake('obs')).ok).toBe(false);
  });

  it('an unknown provenance source is refused', () => {
    const r = recordFromUpdate(OFFER_ACCEPTED, {
      ...intake('obs'),
      source: 'from-a-spreadsheet' as never,
    });
    expect(r.ok).toBe(false);
  });

  it('an unparseable observedAt is refused', () => {
    const r = recordFromUpdate(OFFER_ACCEPTED, { ...intake('obs'), observedAt: 'yesterday' });
    expect(r.ok).toBe(false);
  });
});

describe('resolveOffer refuses, and says which of its rules failed', () => {
  it('no trust policy, no resolution', () => {
    const r = resolveOffer(offerRecord(OFFER_ACCEPTED), ACCEPT, {
      observationId: 'obs',
      observedAt: '2026-09-12T12:00:00Z',
      metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/trust/i);
  });

  it('a record that is already resolved has nothing left to resolve', () => {
    const rejected = resolveOffer(offerRecord(OFFER_REJECTED), REJECT, intake('obs-rejected'));
    if (!rejected.ok) throw new Error('fixture did not resolve');
    const again = resolveOffer(rejected.record, REJECT, intake('obs-again'));
    expect(again.ok).toBe(false);
    if (again.ok) return;
    expect(again.missing.join(' ')).toMatch(/rejected/);
  });

  it('an update that consumes nothing of ours is not this offer’s outcome', () => {
    // The acceptance of the OTHER transfer, against this offer's record.
    const r = resolveOffer(offerRecord(OFFER_REJECTED), ACCEPT, intake('obs'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/consumes no trusted transfer contract/);
  });

  it('an update consuming the same contract twice is an ambiguity', () => {
    const doubled = JSON.parse(JSON.stringify(ACCEPT)) as {
      update: { Transaction: { value: { events: Record<string, unknown>[] } } };
    };
    const accept = doubled.update.Transaction.value.events.find(
      (e) =>
        (e.ExercisedEvent as { choice?: string } | undefined)?.choice ===
        'TransferInstruction_Accept',
    );
    if (accept === undefined) throw new Error('fixture has no accept exercise');
    doubled.update.Transaction.value.events.push(JSON.parse(JSON.stringify(accept)));
    const r = resolveOffer(offerRecord(OFFER_ACCEPTED), doubled, intake('obs'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.missing.join(' ')).toMatch(/more than once/);
  });

  it('a resolving exercise through an untrusted interface is not trusted', () => {
    const tampered = JSON.parse(JSON.stringify(ACCEPT)) as {
      update: { Transaction: { value: { events: Record<string, unknown>[] } } };
    };
    for (const event of tampered.update.Transaction.value.events) {
      const exercised = event.ExercisedEvent as { interfaceId?: string } | undefined;
      if (exercised?.interfaceId !== undefined) exercised.interfaceId = 'nope:Not.An:Interface';
    }
    const r = resolveOffer(offerRecord(OFFER_ACCEPTED), tampered, intake('obs'));
    expect(r.ok).toBe(false);
  });

  it('a withdraw choice the policy names resolves to withdrawn', () => {
    // Synthetic: no withdraw update has been captured on any network we run, so
    // `trust.mjs` lists no withdraw choice name and this exercises the mapping
    // rather than a measured name (CONTRIBUTING.md, "Zero assumptions").
    const offer = offerRecord(OFFER_ACCEPTED);
    const withdrawn = {
      update: {
        Transaction: {
          value: {
            updateId: 'withdraw-update',
            effectiveAt: '2026-09-12T11:55:00Z',
            events: [
              {
                ExercisedEvent: {
                  contractId: offer.contractId,
                  consuming: true,
                  choice: 'TransferInstruction_Withdraw',
                  templateId:
                    '73e9ffdb6b0bc19a5f67372b118103926da11547ab9109eccae47e4e4cc35d6f:Splice.AmuletTransferInstruction:AmuletTransferInstruction',
                },
              },
            ],
          },
        },
      },
    };
    const policy: TransferTrustPolicy = {
      ...LOCALNET,
      choices: { ...LOCALNET.choices, withdraw: ['TransferInstruction_Withdraw'] },
    };
    const r = resolveOffer(offer, withdrawn, { ...intake('obs'), trust: policy });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.record.lifecycle).toBe('withdrawn');
    expect(() => toSettlementObservation(r.record)).toThrow(/withdrawn/);
  });

  it('an amount the ledger reports as unusable is refused at intake', () => {
    for (const amount of ['-1', '1e3', 'NaN', '', '1,25']) {
      const tampered = JSON.parse(JSON.stringify(OFFER_ACCEPTED)) as {
        update: {
          Transaction: {
            value: {
              events: { CreatedEvent?: { createArgument: { transfer: { amount: string } } } }[];
            };
          };
        };
      };
      tampered.update.Transaction.value.events[0]!.CreatedEvent!.createArgument.transfer.amount =
        amount;
      expect(recordFromUpdate(tampered, intake('obs')).ok, amount).toBe(false);
    }
  });
});
