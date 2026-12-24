import { readFileSync } from 'node:fs';
import { payloadDigest, reconcile } from '@payvol/core/draft02';

const invoice = JSON.parse(readFileSync('invoice.json', 'utf8'));
const digest = payloadDigest(invoice);
const half = (observationId) => ({
  observationId,
  lifecycle: 'settled',
  updateId: `update-${observationId}`,
  digest,
  profile: '0.2-draft',
  instrument: invoice.requestedReceive.instrument,
  amount: '625.00',
  receiver: invoice.payee.party,
  effectiveAt: '2026-08-31T10:12:00Z',
});
const policy = { allowPartial: true };

// One half has arrived. Later the other does, and the new record says what it replaces.
const monday = reconcile(invoice, digest, [half('a')], policy);
const tuesday = reconcile(invoice, digest, [half('a'), half('b')], policy, monday);

console.log(JSON.stringify({ ...tuesday, aggregate: tuesday.aggregate.total }, null, 2));
console.log('replaces monday', tuesday.supersedes === monday.recordId);
