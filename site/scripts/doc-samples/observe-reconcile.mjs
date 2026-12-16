// Turning a ledger update into evidence, and asking what it settles.
import {
  payloadDigest,
  recordFromUpdate,
  toSettlementObservation,
  reconcile,
} from '@payvol/core/draft02';

const payload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: 'payee::1220aabbcc' },
  requestedReceive: {
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '100',
    destination: { owner: 'payee::1220aabbcc', provider: 'DSO::1220be58', id: '' },
  },
  expiry: '2027-01-01T00:00:00Z',
};
const digest = payloadDigest(payload);
console.log('digest        ', digest.slice(0, 24), '…');

const observation = (id, amount, patch = {}) => ({
  observationId: id,
  // What this is evidence OF. Only 'settled' feeds the axes; an omitted
  // lifecycle reads as unknown, because a record that does not say cannot close.
  lifecycle: 'settled',
  updateId: `update-${id}`,
  digest,
  profile: '0.2-draft',
  instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
  amount,
  receiver: 'payee::1220aabbcc',
  effectiveAt: '2026-09-01T10:00:00Z',
  observedAt: '2026-09-01T10:00:05Z',
  ...patch,
});
const policy = {
  allowPartial: true,
  evidenceWindow: { from: '2026-01-01T00:00:00Z', to: '2028-01-01T00:00:00Z' },
};

// Two payments that together reach the amount asked for.
const whole = reconcile(payload, digest, [observation('a', '50'), observation('b', '50')], policy);
console.log(
  'two payments  ',
  whole.status.amount,
  '/',
  whole.closureReadiness,
  '/ flags',
  whole.flags.length,
);

// The same, with one payment whose settlement time cannot be read.
const partial = reconcile(
  payload,
  digest,
  [observation('a', '50'), observation('b', '50', { effectiveAt: 'invalid' })],
  policy,
);
console.log('one bad time  ', partial.status.timing, '/', partial.closureReadiness);
console.log('  named       ', partial.malformed?.[0]);

// Nothing observed at all, and no window that could have seen it.
const nothing = reconcile(payload, digest, [], { allowPartial: true });
console.log('no evidence   ', nothing.closureReadiness, '/', nothing.flags.join(','));

// The adapter refuses a malformed ledger response rather than throwing.
const refused = recordFromUpdate(
  { update: { Transaction: { value: { events: [null] } } } },
  {
    observationId: 'obs-1',
    observedAt: '2026-09-01T10:00:05Z',
    metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
    trust: {
      offerTemplates: [{ packageId: 'pkg', module: 'Registry', entity: 'TransferInstruction' }],
      offerInterfaces: [],
      holdingInterfaces: [],
      choices: { accept: ['Accept'], reject: ['Reject'], withdraw: [] },
      completedResultTag: 'Completed',
    },
  },
);

// And it refuses when no trust policy says what a transfer instruction IS.
const untrusted = recordFromUpdate(
  { update: { Transaction: { value: { events: [] } } } },
  {
    observationId: 'obs-2',
    observedAt: '2026-09-01T10:00:05Z',
    metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  },
);
console.log('no trust      ', 'ok =', untrusted.ok, '/', untrusted.ok ? '' : untrusted.missing[0]);
console.log(
  'bad response  ',
  'ok =',
  refused.ok,
  '/ missing',
  refused.ok ? 0 : refused.missing.length,
);
console.log('narrowed      ', typeof toSettlementObservation === 'function');
