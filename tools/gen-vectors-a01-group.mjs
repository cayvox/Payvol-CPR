/** One-shot generator for the A01 / A03 / A04 / A05 / A11 conformance vectors. */
import { readFileSync, writeFileSync } from 'node:fs';

import { payloadDigest } from '../packages/payvol-core/dist/draft02/index.js';

const DIR = new URL('../packages/payvol-conformance/vectors/', import.meta.url);
const REVIEW = 'Lifted from the September 2026 third independent review (tools/audit-2026-09-c';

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

/**
 * A synthetic trust policy for synthetic updates.
 *
 * `vector-package` is not a package any network has deployed, and that is the
 * point: these vectors pin the RULE, and the identities a deployment trusts are
 * its own configuration. The measured LocalNet and DevNet policies live beside
 * the updates they were read from.
 */
const TRUST = {
  offerTemplates: [
    { packageId: 'vector-package', module: 'Vector.Transfers', entity: 'TransferInstruction' },
  ],
  offerInterfaces: [
    { packageId: 'vector-interface', module: 'Vector.Api', entity: 'TransferInstruction' },
  ],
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

const offerEvent = (over = {}) => ({
  CreatedEvent: {
    templateId: 'vector-package:Vector.Transfers:TransferInstruction',
    contractId: 'contract-1',
    createArgument: {
      transfer: {
        receiver: 'payvol-demo-recipient::1220ffff',
        amount: '100',
        instrumentId: { admin: 'DSO::1220be58', id: 'Amulet' },
        meta: {
          values: {
            'payvol.xyz/request-digest': 'digest-placeholder',
            'payvol.xyz/profile': '0.2-draft',
          },
        },
      },
    },
    ...over,
  },
});

const update = (events) => ({
  update: {
    Transaction: { value: { updateId: 'update-1', effectiveAt: '2026-09-12T11:00:00Z', events } },
  },
});

const observeVector = (id, description, input, expect) => ({
  id,
  category: 'draft02-observe',
  description: `${REVIEW}, ${description}`,
  specVersion: '0.2-draft',
  status: 'active',
  input,
  expect,
  unverified: false,
});

{
  const vectors = read('observe.json');
  const id = nextId(vectors, 'draft02-observe-');

  // The N05 vector predates the trust policy. Its subject is unchanged — a null
  // event must not throw — so it gains the policy rather than being replaced.
  const n05 = vectors.find((v) => v.id === 'draft02-observe-n05');
  if (n05 === undefined) throw new Error('draft02-observe-n05 is missing');
  n05.input.recordInput.trust = TRUST;

  vectors.push(
    observeVector(
      id(1),
      'A01). Creating a TransferInstruction is an OFFER awaiting the receiver, not a payment. The record says so, records when the offer was made, and carries no settlement time.',
      { rawResponse: update([offerEvent()]), recordInput: recordInput() },
      { ok: true, lifecycle: 'offered' },
    ),
    observeVector(
      id(2),
      'A03). Selection was `String(templateId).includes("TransferInstruction")`, so an unrelated template whose NAME contains a trusted one became a payment observation. A substring of a name the update supplies is not an identity.',
      {
        rawResponse: update([
          offerEvent({ templateId: 'untrusted:FakeTransferInstruction:SomethingElse' }),
        ]),
        recordInput: recordInput(),
      },
      { ok: false, missingIncludes: ['contractId'] },
    ),
    observeVector(
      id(3),
      'A03). The right module and entity under a package id the policy does not list is different code. The package id is part of the identity and is compared.',
      {
        rawResponse: update([
          offerEvent({ templateId: 'other-package:Vector.Transfers:TransferInstruction' }),
        ]),
        recordInput: recordInput(),
      },
      { ok: false, missingIncludes: ['contractId'] },
    ),
    observeVector(
      id(4),
      'A03). No trust configuration means no trusted observation. The alternative — parse anyway and mark the result untrusted — fails in exactly the way this finding is about.',
      { rawResponse: update([offerEvent()]), recordInput: recordInput({ trust: undefined }) },
      { ok: false, missingIncludes: ['trust'] },
    ),
    observeVector(
      id(5),
      'A04). Selection was `.find()`, so an update carrying two transfers produced a record of the first and dropped the other without a word. A single-record API cannot answer for two, so it refuses and names both contracts.',
      {
        rawResponse: update([offerEvent(), offerEvent({ contractId: 'contract-2' })]),
        recordInput: recordInput(),
      },
      { ok: false, missingIncludes: ['more than one'] },
    ),
    observeVector(
      id(6),
      'A04). The same contract reported twice in one update is one transfer seen twice, which is not the ambiguity above.',
      { rawResponse: update([offerEvent(), offerEvent()]), recordInput: recordInput() },
      { ok: true, lifecycle: 'offered' },
    ),
    observeVector(
      id(7),
      'A11). `{admin: "", id: ""}` satisfied "instrument is present" because the object was there. A field existing is not the identity being stated.',
      {
        rawResponse: update([
          offerEvent({
            createArgument: {
              transfer: {
                receiver: 'payvol-demo-recipient::1220ffff',
                amount: '100',
                instrumentId: { admin: '', id: '' },
                meta: { values: { 'payvol.xyz/request-digest': 'digest-placeholder' } },
              },
            },
          }),
        ]),
        recordInput: recordInput(),
      },
      { ok: false, missingIncludes: ['instrument'] },
    ),
    observeVector(
      id(8),
      'A05). The observation id is the adapter’s identity for HAVING SEEN something, distinct from the ledger’s updateId. Blank is not an identity.',
      { rawResponse: update([offerEvent()]), recordInput: recordInput({ observationId: '   ' }) },
      { ok: false, missingIncludes: ['observationId'] },
    ),
    observeVector(
      id(9),
      'A11). Provenance is an enum. A source outside it is not provenance, and a record that misstates where it came from cannot be audited.',
      {
        rawResponse: update([offerEvent()]),
        recordInput: recordInput({ source: 'from-a-spreadsheet' }),
      },
      { ok: false, missingIncludes: ['source'] },
    ),
  );
  write('observe.json', vectors);
  console.log('observe.json →', vectors.length);
}

{
  const vectors = read('reconcile.json');
  const id = nextId(vectors, 'draft02-reconcile-');

  const payload = {
    version: '0.2-draft',
    type: 'transfer',
    executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
    payee: { party: 'payvol-demo-recipient::1220ffff' },
    requestedReceive: {
      instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
      amount: '100',
      destination: {
        owner: 'payvol-demo-recipient::1220ffff',
        provider: 'DSO::1220be58',
        id: '',
      },
    },
    securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
    expiry: '2027-01-01T00:00:00Z',
  };
  const digest = payloadDigest(payload);
  const paid = (over = {}) => ({
    observationId: 'obs-a',
    lifecycle: 'settled',
    updateId: 'update-a',
    digest,
    profile: '0.2-draft',
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '100',
    receiver: 'payvol-demo-recipient::1220ffff',
    effectiveAt: '2026-09-01T10:00:00Z',
    ...over,
  });
  const reconcileVector = (vid, description, observations, expect, policy) => ({
    id: vid,
    category: 'draft02-reconcile',
    description: `${REVIEW}, ${description}`,
    specVersion: '0.2-draft',
    status: 'active',
    input: {
      payload,
      requestDigest: digest,
      observations,
      policy: policy ?? { allowPartial: false },
    },
    expect,
    unverified: false,
  });

  for (const [n, lifecycle] of [
    [1, 'offered'],
    [2, 'rejected'],
    [3, 'withdrawn'],
    [4, 'unknown'],
  ]) {
    vectors.push(
      reconcileVector(
        id(n),
        `A01). An observation whose lifecycle is "${lifecycle}" is correlation evidence: it says which request a transfer belongs to and nothing about whether value moved. On a real LocalNet a REJECTED transfer reconciled to eligible-for-closure with no flags.`,
        [paid({ lifecycle })],
        /*
         * `not-satisfied`, not `requires-review`: correlation evidence carries
         * no amount that can be counted, so the amount axis is `unknown`, and
         * the ladder has always read an uncountable amount as the request not
         * being satisfied — the same answer an empty observation set gets. The
         * flags name why, so the vector pins the reason and not just the word.
         */
        {
          closureReadiness: 'not-satisfied',
          status: { amount: 'unknown' },
          flags: ['malformed-metadata', 'missing-evidence'],
        },
      ),
    );
  }
  vectors.push(
    reconcileVector(
      id(5),
      'A05). Duplicate detection ran on updateId, the ledger’s identity for a transaction. Two records claiming one observationId over different updates were summed as two payments, and the record could not say which distinct observations it rested on.',
      [paid({ amount: '50' }), paid({ amount: '50', updateId: 'update-b' })],
      { closureReadiness: 'requires-review', flags: ['malformed-metadata'] },
      { allowPartial: true },
    ),
    reconcileVector(
      id(6),
      'A05). Two distinct observation ids over two distinct updates are two payments, and still sum. The rule is about identity, not about refusing more evidence.',
      [
        paid({ amount: '50' }),
        paid({ observationId: 'obs-b', amount: '50', updateId: 'update-b' }),
      ],
      { closureReadiness: 'eligible-for-closure', status: { amount: 'exact' } },
      { allowPartial: true },
    ),
  );
  write('reconcile.json', vectors);
  console.log('reconcile.json →', vectors.length);
}
