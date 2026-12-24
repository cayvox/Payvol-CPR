import { readFileSync } from 'node:fs';
import {
  payloadDigest,
  reconcile,
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
} from '@payvol/core/draft02';

const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const request = read('request.json');
const digest = payloadDigest(request);

// Which contracts and choices you believe, and where this capture kept the digest.
const input = {
  observationId: 'first',
  observedAt: '2026-09-12T18:12:15Z',
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: read('trust.json'),
};

// 1. The payer's update. It is an offer, and nothing has moved.
const offer = recordFromUpdate(read('offer.json'), input);
console.log('offer     ', offer.record.lifecycle);
console.log('is ours   ', offer.record.digest === digest);

// 2. The payee's update. This is the one that pays.
const paid = resolveOffer(offer.record, read('accept.json'), input);
console.log('accept    ', paid.record.lifecycle);
console.log('credited  ', paid.record.settlement.credited[0].amount);

// 3. Held against the request it names.
const record = reconcile(request, digest, [toSettlementObservation(paid.record)], {
  allowPartial: false,
});
console.log(record.status);
console.log('readiness ', record.closureReadiness);
