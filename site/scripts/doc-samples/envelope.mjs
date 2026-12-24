import { readFileSync } from 'node:fs';
import { payloadDigest, signatureInputHex, validateArtifact } from '@payvol/core/draft02';

const payload = JSON.parse(readFileSync('invoice.json', 'utf8'));
payload.securityRequirement = { mode: 'signatureRequired', allowedSuites: ['ed25519-raw'] };

const digest = payloadDigest(payload);
const context = { signer: payload.payee.party, signedAt: '2026-08-20T08:00:00Z' };
const envelope = { suite: 'ed25519-raw', context, signature: 'c2lnbmF0dXJl' };
const now = new Date('2026-08-20T09:00:00Z');

// Without its envelope this request is refused, not quietly read as unsigned.
console.log('no envelope ', validateArtifact({ payload }, { now }).code);

// With one, the shape is right. Nobody has checked who made it.
const sealed = validateArtifact({ payload, envelope }, { now });
console.log('sealed      ', sealed.valid, sealed.signatureVerified);
console.log(
  'identifier  ',
  payloadDigest(sealed.artifact.payload) === digest ? 'unchanged' : 'changed',
);

// The bytes a signature has to cover: who, when, and the identifier.
console.log('to be signed', signatureInputHex(context, digest).length / 2, 'bytes');
