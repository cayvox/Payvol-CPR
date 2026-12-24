import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DIGEST_DOMAIN, payloadDigest, toCanonicalPayload } from '@payvol/core/draft02';

const payload = JSON.parse(readFileSync('invoice.json', 'utf8'));

// Each part goes in behind its own length: four bytes, big end first.
const framed = (text) => {
  const bytes = Buffer.from(text, 'utf8');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return Buffer.concat([length, bytes]);
};

const byHand = createHash('sha256')
  .update(framed(DIGEST_DOMAIN))
  .update(framed(toCanonicalPayload(payload)))
  .digest('hex');

console.log('domain    ', DIGEST_DOMAIN);
console.log('by hand   ', byHand);
console.log('by package', payloadDigest(payload));
console.log('the same  ', byHand === payloadDigest(payload));
