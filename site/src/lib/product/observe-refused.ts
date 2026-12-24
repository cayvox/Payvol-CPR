/**
 * What `recordFromUpdate()` will not make a record of. Four updates it is
 * handed, and the fields it answers with. Build time only.
 *
 * The first three are the site's own offer for INV-0045 with one thing wrong.
 * The last is a payment that settled in one step, from the readback fixture:
 * it makes no offer, so there is none to record.
 */
import { recordFromUpdate, type RecordFromUpdateInput } from '@payvol/core/draft02';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import oneStep from '../../../../packages/payvol-conformance/fixtures/app-payment-readback-synthetic.json';
import { facts } from './observe-offer';
import { carried } from './observe-run';

const base = {
  observationId: 'refused',
  observedAt: facts.endedAt,
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
};
const trust = LOCALNET_TRUST;
const missing = (update: unknown, input: RecordFromUpdateInput): string[] => {
  const result = recordFromUpdate(update, input);
  if (result.ok)
    throw new Error('observe-refused: the update the page calls refused was recorded.');
  return result.missing;
};

const offer = carried('offer', facts);
const unnamed: unknown = JSON.parse(
  JSON.stringify(offer).replaceAll(base.metadataKeys.digest, 'memo'),
);
const elsewhere = {
  ...trust,
  offerTemplates: trust.offerTemplates.map((t) => ({ ...t, packageId: '0'.repeat(64) })),
};
const { raw } = Object.values(oneStep.readBack)[0]!.payload.attempts[0]!;

export interface RefusedUpdate {
  id: string;
  name: string;
  why: string;
  missing: string[];
}
export const refusedUpdates: RefusedUpdate[] = [
  {
    id: 'request',
    name: 'It names no request',
    why: 'An offer that doesn’t say which request it pays is somebody’s money, but nobody’s invoice.',
    missing: missing(unnamed, { ...base, trust }),
  },
  {
    id: 'package',
    name: 'It comes from another package',
    why: 'The name is right and the code behind it isn’t the one you trust. A name alone proves nothing.',
    missing: missing(offer, { ...base, trust: elsewhere }),
  },
  {
    id: 'trust',
    name: 'You trust nobody yet',
    why: 'Observe ships no list of its own. Which packages your network runs is yours to say.',
    missing: missing(offer, base as RecordFromUpdateInput),
  },
  {
    id: 'step',
    name: 'It was paid in one step',
    why: 'A payee can approve a sender in advance. That money never waits as an offer, so there is no offer to record.',
    missing: missing(raw, {
      ...base,
      metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
      trust,
    }),
  },
];
