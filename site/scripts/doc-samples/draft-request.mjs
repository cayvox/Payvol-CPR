import { readFileSync } from 'node:fs';
import { payloadDigest, validateArtifact } from '@payvol/core/draft02';

const payload = JSON.parse(readFileSync('invoice.json', 'utf8'));

// `now` pins the clock, so this answers the same next year.
const result = validateArtifact({ payload }, { now: new Date('2026-08-20T09:00:00Z') });

console.log('valid     ', result.valid);
console.log('signature ', result.signatureVerified);
console.log('identifier', payloadDigest(payload));
