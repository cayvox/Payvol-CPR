import { readFileSync } from 'node:fs';
import { payloadDigest, reconcile } from '@payvol/core/draft02';

const invoice = JSON.parse(readFileSync('invoice.json', 'utf8'));
const digest = payloadDigest(invoice);
const ask = (evidenceWindow) =>
  reconcile(invoice, digest, [], { allowPartial: false, evidenceWindow }).flags.join() || 'none';

// The due date is 31 August. Does your window include the end of that day?
console.log('watching all month   ', ask({ from: '2026-08-01T00:00:00Z' }));
console.log('started in September ', ask({ from: '2026-09-10T00:00:00Z' }));
console.log(
  'pruned since         ',
  ask({ from: '2026-08-01T00:00:00Z', prunedBefore: '2026-09-10T00:00:00Z' }),
);
console.log('did not say          ', ask(undefined));
