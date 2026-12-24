import { readFileSync } from 'node:fs';
import { recordFromUpdate, resolveOffer, toSettlementObservation } from '@payvol/core/draft02';

const read = (name) => JSON.parse(readFileSync(name, 'utf8'));
const input = {
  observationId: 'second',
  observedAt: '2026-09-12T18:12:15Z',
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: read('trust.json'),
};

const offer = recordFromUpdate(read('other-offer.json'), input);
const ended = resolveOffer(offer.record, read('reject.json'), input);
console.log('lifecycle ', ended.record.lifecycle);

try {
  toSettlementObservation(ended.record);
} catch (error) {
  console.log(error.code, error.message);
}
