/**
 * A record written before 0.4.0 says nothing about whether it settled (R01).
 *
 * The follow-up review took the September 12 reviewer's **persisted record of a
 * transfer the recipient had rejected on a real ledger**, wrote it to JSON, read
 * it back, and passed it to `reconcile`. The record carries no `lifecycle`,
 * `reconcile` read the absence as `'settled'`, and the answer was
 * `closureReadiness: 'eligible-for-closure'` with no flags — the exact finding
 * A01 exists to close, reached by the one route `toSettlementObservation` does
 * not guard.
 *
 * The closing criterion had said this in advance: *a persisted offer record
 * reloaded must not produce eligibility again*. Documenting the default as
 * backwards compatibility did not satisfy it, so the default is gone: absence
 * is `'unknown'`, and `migrateLegacyRecord` is the way back — against the
 * updates, not against an assumption.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { payloadDigest } from './canonical';
import { migrateLegacyRecord, toSettlementObservation } from './observe';
import type { RecordFromUpdateInput, TransferTrustPolicy } from './observe';
import { reconcile } from './reconcile';
import type { PayvolPayload, SettlementObservation } from './index';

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

/** The reviewer's real rejected payment, exactly as they persisted it. */
const LEGACY = ART('localnet-rejected-payment.json') as {
  payload: PayvolPayload;
  digest: string;
  observation: Record<string, unknown>;
  rejection: { updateId: string };
  rejectionIndependentlyVerified: boolean;
};
const REJECTED_OFFER_UPDATE = ART('localnet-rejected-offer-update.json');
const REJECT_UPDATE = ART('localnet-rejection-update.json');
const ACCEPTED_OFFER_UPDATE = ART('localnet-transfer-update.json');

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
  observedAt: '2026-09-12T18:00:00Z',
  /* Real LocalNet captures under packages/payvol-conformance/fixtures/localnet-2026-09-12-review/, written before
     ADR-0124 named the keys payvol.xyz/request-digest and payvol.xyz/profile. A
     capture keeps the keys it recorded, so it is read under the names it carries. */
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: TRUST,
});

const judge = (observations: unknown[]): ReturnType<typeof reconcile> =>
  reconcile(LEGACY.payload, LEGACY.digest, observations as SettlementObservation[], {
    allowPartial: false,
  });

describe('the fixture is the run it claims to be', () => {
  it('the reviewer verified the rejection against the ledger', () => {
    expect(LEGACY.rejectionIndependentlyVerified).toBe(true);
    expect(LEGACY.rejection.updateId).toBe(
      '122017b91dce56dccd3306214a3244377e22113554d5ff95c8a2268145f5fc600e8c',
    );
  });

  it('the digest recomputes from the payload', () => {
    expect(payloadDigest(LEGACY.payload)).toBe(LEGACY.digest);
  });

  it('the persisted record predates lifecycle, which is the whole problem', () => {
    expect('lifecycle' in LEGACY.observation).toBe(false);
  });
});

describe('an unstated lifecycle is unknown, never settled', () => {
  it('the persisted rejected offer, reloaded from JSON, cannot close', () => {
    const reloaded = JSON.parse(JSON.stringify(LEGACY.observation)) as Record<string, unknown>;
    const r = judge([reloaded]);
    expect(r.closureReadiness).not.toBe('eligible-for-closure');
    expect(r.malformed?.join(' ')).toMatch(/lifecycle is not stated/);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['the empty string', ''],
    ['a near miss', 'SETTLED'],
    ['a plausible synonym', 'complete'],
    ['a number', 42],
    ['an object', {}],
  ])('%s does not mean settled', (_label, lifecycle) => {
    const r = judge([{ ...LEGACY.observation, lifecycle }]);
    expect(r.closureReadiness).not.toBe('eligible-for-closure');
  });

  it('the refusal points at the migration rather than just refusing', () => {
    const r = judge([{ ...LEGACY.observation, lifecycle: undefined }]);
    expect(r.malformed?.join(' ')).toMatch(/migrateLegacyRecord/);
  });

  it('a caller who states settled still gets a settlement, deliberately', () => {
    const r = judge([{ ...LEGACY.observation, lifecycle: 'settled' }]);
    expect(r.status.amount).toBe('exact');
  });
});

describe('migration goes back to the updates, not to an assumption', () => {
  it('the offer update alone yields an offer, which closes nothing', () => {
    const migrated = migrateLegacyRecord(
      LEGACY.observation,
      { offer: REJECTED_OFFER_UPDATE },
      intake('migrated'),
    );
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.record.lifecycle).toBe('offered');
    expect(() => toSettlementObservation(migrated.record)).toThrow(/offered/);
    expect(judge([migrated.record]).closureReadiness).not.toBe('eligible-for-closure');
  });

  it('with the rejection update it comes back rejected, as the ledger recorded', () => {
    const migrated = migrateLegacyRecord(
      LEGACY.observation,
      { offer: REJECTED_OFFER_UPDATE, resolution: REJECT_UPDATE },
      intake('migrated'),
    );
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.record.lifecycle).toBe('rejected');
    expect(migrated.record.resolution?.updateId).toBe(LEGACY.rejection.updateId);
    expect(() => toSettlementObservation(migrated.record)).toThrow(/rejected/);
  });

  it('migrating against the WRONG transfer is refused, with the field named', () => {
    // The other offer from the same run: a real update, and not this record's.
    const migrated = migrateLegacyRecord(
      LEGACY.observation,
      { offer: ACCEPTED_OFFER_UPDATE },
      intake('migrated'),
    );
    expect(migrated.ok).toBe(false);
    if (migrated.ok) return;
    expect(migrated.missing.join(' ')).toMatch(/updateId|digest/);
  });

  it('a legacy record whose stored fields disagree with the update is refused', () => {
    const tampered = { ...LEGACY.observation, receiver: 'someone-else' };
    const migrated = migrateLegacyRecord(
      tampered,
      { offer: REJECTED_OFFER_UPDATE },
      intake('migrated'),
    );
    expect(migrated.ok).toBe(false);
    if (migrated.ok) return;
    expect(migrated.missing.join(' ')).toMatch(/receiver/);
  });

  it('without the offer update there is no migration at all', () => {
    const migrated = migrateLegacyRecord(LEGACY.observation, { offer: {} }, intake('migrated'));
    expect(migrated.ok).toBe(false);
    if (migrated.ok) return;
    expect(migrated.missing.join(' ')).toMatch(/offer update/);
  });
});
