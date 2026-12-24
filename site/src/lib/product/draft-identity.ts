/** A 0.2 draft payload's canonical text and identifier, for pages that explain them. */
import {
  DIGEST_DOMAIN,
  payloadDigest,
  toCanonicalPayload,
  validateArtifact,
  type PayvolPayload,
} from '@payvol/core/draft02';
import { SAMPLE_CLOCK } from './request-shape';

export function draftIdentity(input: unknown): {
  domain: string;
  canonical: string;
  digest: string;
} {
  const read = validateArtifact({ payload: input }, { now: SAMPLE_CLOCK });
  if (!read.valid) throw new Error(`draft-identity: refused (${read.code}: ${read.message})`);
  const payload: PayvolPayload = read.artifact.payload;
  return {
    domain: DIGEST_DOMAIN,
    canonical: toCanonicalPayload(payload),
    digest: payloadDigest(payload),
  };
}
