/** One-shot generator for the R01 / R02 / R03 conformance vectors. */
import { readFileSync, writeFileSync } from 'node:fs';

import { payloadDigest } from '../packages/payvol-core/dist/draft02/index.js';

const DIR = new URL('../packages/payvol-conformance/vectors/', import.meta.url);
const REVIEW =
  'Lifted from the September 2026 follow-up review of the 0.4.0 candidate (tools/audit-2026-09-c';

const read = (file) => JSON.parse(readFileSync(new URL(file, DIR), 'utf8'));
const write = (file, data) =>
  writeFileSync(new URL(file, DIR), JSON.stringify(data, null, 2) + '\n');
const nextId = (vectors, prefix) => {
  const used = vectors
    .map((v) => v.id)
    .filter((id) => id.startsWith(prefix))
    .map((id) => Number(id.slice(prefix.length)))
    .filter((n) => Number.isFinite(n));
  return (n) => `${prefix}${String(Math.max(0, ...used) + n).padStart(4, '0')}`;
};

const PKG = 'vector-package';
const IFACE = 'vector-interface';
const HOLDING = 'vector-holding-interface';
const PAYEE = 'payvol-demo-recipient::1220ffff';
const INSTRUMENT = { admin: 'DSO::1220be58', id: 'Amulet' };

const TRUST = {
  offerTemplates: [{ packageId: PKG, module: 'Vector.Transfers', entity: 'TransferInstruction' }],
  offerInterfaces: [{ packageId: IFACE, module: 'Vector.Api', entity: 'TransferInstruction' }],
  holdingInterfaces: [{ packageId: HOLDING, module: 'Vector.Api.Holding', entity: 'Holding' }],
  choices: { accept: ['Accept'], reject: ['Reject'], withdraw: ['Withdraw'] },
  completedResultTag: 'Completed',
};
const recordInput = (over = {}) => ({
  observationId: 'obs-vector',
  observedAt: '2026-09-12T12:00:00Z',
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  trust: TRUST,
  ...over,
});

const payload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: PAYEE },
  requestedReceive: {
    instrument: INSTRUMENT,
    amount: '100',
    destination: { owner: PAYEE, provider: 'DSO::1220be58', id: '' },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
  expiry: '2027-01-01T00:00:00Z',
};
const digest = payloadDigest(payload);

// --- reconcile: an unstated lifecycle is unknown (R01) ----------------------
{
  const vectors = read('reconcile.json');
  const id = nextId(vectors, 'draft02-reconcile-');
  const observation = (over = {}) => ({
    observationId: 'obs-a',
    updateId: 'update-a',
    digest,
    profile: '0.2-draft',
    instrument: INSTRUMENT,
    amount: '100',
    receiver: PAYEE,
    effectiveAt: '2026-09-01T10:00:00Z',
    ...over,
  });
  const vector = (vid, description, observations, expect) => ({
    id: vid,
    category: 'draft02-reconcile',
    description: `${REVIEW}, ${description}`,
    specVersion: '0.2-draft',
    status: 'active',
    input: { payload, requestDigest: digest, observations, policy: { allowPartial: false } },
    expect,
    unverified: false,
  });

  vectors.push(
    vector(
      id(1),
      'R01). An observation that does not state a lifecycle used to read as settled, so a record written before 0.4.0 — which has no such field — reconciled as a payment. The reviewer’s persisted record of a transfer the recipient had REJECTED on a real ledger came back eligible-for-closure on reload. Absence is unknown.',
      [observation()],
      {
        closureReadiness: 'not-satisfied',
        status: { amount: 'unknown' },
        flags: ['malformed-metadata', 'missing-evidence'],
      },
    ),
    vector(
      id(2),
      'R01). null is not a lifecycle either, and JSON round-trips turn absent fields into null more often than into anything else.',
      [observation({ lifecycle: null })],
      { closureReadiness: 'not-satisfied', status: { amount: 'unknown' } },
    ),
    vector(
      id(3),
      'R01). A value that is nearly the word is not the word. Only the exact string settles.',
      [observation({ lifecycle: 'SETTLED' })],
      { closureReadiness: 'not-satisfied', status: { amount: 'unknown' } },
    ),
    vector(
      id(4),
      'R01). The control: a caller who states settled gets a settlement, which is a deliberate assertion rather than a default.',
      [observation({ lifecycle: 'settled' })],
      { closureReadiness: 'eligible-for-closure', status: { amount: 'exact' } },
    ),
  );
  write('reconcile.json', vectors);
  console.log('reconcile.json →', vectors.length);
}

// --- observe: credited evidence must be complete and readable (R02, R03) ----
{
  const vectors = read('observe.json');
  const id = nextId(vectors, 'draft02-observe-');

  const offerEvent = {
    CreatedEvent: {
      templateId: `${PKG}:Vector.Transfers:TransferInstruction`,
      contractId: 'offer-contract',
      createArgument: {
        transfer: {
          receiver: PAYEE,
          amount: '100',
          instrumentId: INSTRUMENT,
          meta: {
            values: { 'payvol.xyz/request-digest': digest, 'payvol.xyz/profile': '0.2-draft' },
          },
        },
      },
    },
  };
  const offerUpdate = {
    update: {
      Transaction: {
        value: {
          updateId: 'offer-update',
          effectiveAt: '2026-09-12T11:00:00Z',
          events: [offerEvent],
        },
      },
    },
  };
  const holding = (contractId, over = {}) => ({
    CreatedEvent: {
      templateId: `${PKG}:Vector.Registry:Coin`,
      contractId,
      createArgument: { owner: over.owner ?? PAYEE, amount: { initialAmount: '100' } },
      interfaceViews: [
        {
          interfaceId: `${HOLDING}:Vector.Api.Holding:Holding`,
          viewStatus: { code: 0, message: '', details: [] },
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
  const acceptUpdate = (creditedIds, holdings) => ({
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
                templateId: `${PKG}:Vector.Transfers:TransferInstruction`,
                interfaceId: `${IFACE}:Vector.Api:TransferInstruction`,
                exerciseResult: {
                  output: { tag: 'Completed', value: { receiverHoldingCids: creditedIds } },
                },
              },
            },
            ...holdings,
          ],
        },
      },
    },
  });

  const vector = (vid, description, resolution, expect) => ({
    id: vid,
    category: 'draft02-resolve',
    description: `${REVIEW}, ${description}`,
    specVersion: '0.2-draft',
    status: 'active',
    input: { offerUpdate, resolvingUpdate: resolution, recordInput: recordInput() },
    expect,
    unverified: false,
  });

  vectors.push(
    vector(
      id(1),
      'R02). The credited holding is read through the token standard’s Holding view, and the settled record’s amount is what arrived rather than what was asked for.',
      acceptUpdate(['holding-1'], [holding('holding-1')]),
      { ok: true, lifecycle: 'settled', amount: '100' },
    ),
    vector(
      id(2),
      'R02). A named credited holding with no created event is incomplete evidence. This filtered the list down to what it could find and settled on the remainder, so an acceptance naming two holdings and creating one settled.',
      acceptUpdate(['holding-1', 'never-created'], [holding('holding-1')]),
      { ok: false, missingIncludes: ['never-created'] },
    ),
    vector(
      id(3),
      'R02). A credited contract with no trusted holding view states nothing about who was credited. A contract id in a list is not evidence that value arrived.',
      acceptUpdate(
        ['holding-1'],
        [{ CreatedEvent: { templateId: `${PKG}:X:Y`, contractId: 'holding-1' } }],
      ),
      { ok: false, missingIncludes: ['no trusted holding interface view'] },
    ),
    vector(
      id(4),
      'R02). A holding credited to somebody else is not a resolution of this offer, and the refusal names both parties.',
      acceptUpdate(['holding-1'], [holding('holding-1', { owner: 'someone-else::1220aa' })]),
      { ok: false, missingIncludes: ['someone-else::1220aa'] },
    ),
    vector(
      id(5),
      'R02). A holding in a different instrument likewise. Whether the AMOUNT matches is reconciliation’s question, so a short credit settles and is judged there; whether it reached the right party in the right instrument is this one’s.',
      acceptUpdate(
        ['holding-1'],
        [holding('holding-1', { instrument: { admin: 'DSO::1220be58', id: 'NotAmulet' } })],
      ),
      { ok: false, missingIncludes: ['NotAmulet'] },
    ),
    vector(
      id(6),
      'R02). A short credit is settled, with the credited amount recorded. Partial payment is a reconciliation outcome and not broken evidence.',
      acceptUpdate(['holding-1'], [holding('holding-1', { amount: '60' })]),
      { ok: true, lifecycle: 'settled', amount: '60' },
    ),
    vector(
      id(7),
      'R04). The same credited holding named twice was resolved twice and summed twice: one 0.75 credit against a request for 1.50 totalled 1.50 and reconciled exact. Refused rather than de-duplicated — a result naming one holding twice contradicts itself, and collapsing the repeat makes incoherent evidence look coherent.',
      acceptUpdate(['holding-1', 'holding-1'], [holding('holding-1', { amount: '0.75' })]),
      { ok: false, missingIncludes: ['named more than once'] },
    ),
    vector(
      id(8),
      'R04). The control the refusal must not swallow: two DISTINCT holdings of 0.75 really do sum to 1.50.',
      acceptUpdate(
        ['holding-1', 'holding-2'],
        [holding('holding-1', { amount: '0.75' }), holding('holding-2', { amount: '0.75' })],
      ),
      { ok: true, lifecycle: 'settled', amount: '1.50' },
    ),
    vector(
      id(9),
      'R03). Every resolution carries the update, the contract, the choice, the ledger time and a hash of the raw response. A settled record used to keep the OFFER’s source hash and nothing of the acceptance’s.',
      acceptUpdate(['holding-1'], [holding('holding-1')]),
      {
        ok: true,
        lifecycle: 'settled',
        resolution: {
          updateId: 'accept-update',
          contractId: 'offer-contract',
          choice: 'Accept',
          effectiveAt: '2026-09-12T11:02:00Z',
        },
      },
    ),
    vector(
      id(10),
      'R03). A terminal record carries the same, which it used to carry none of: a record whose lifecycle had changed could not say which event changed it.',
      {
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
                    templateId: `${PKG}:Vector.Transfers:TransferInstruction`,
                    interfaceId: `${IFACE}:Vector.Api:TransferInstruction`,
                  },
                },
              ],
            },
          },
        },
      },
      {
        ok: true,
        lifecycle: 'rejected',
        resolution: {
          updateId: 'reject-update',
          contractId: 'offer-contract',
          choice: 'Reject',
          effectiveAt: '2026-09-12T11:03:00Z',
        },
      },
    ),
  );
  write('observe.json', vectors);
  console.log('observe.json →', vectors.length);
}
