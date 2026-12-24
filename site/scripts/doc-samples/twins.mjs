import { readFileSync } from 'node:fs';
import { payloadDigest, validateArtifact } from '@payvol/core/draft02';

const invoice = JSON.parse(readFileSync('invoice.json', 'utf8'));
const twin = { ...invoice, reference: 'INV-0045\u200B' }; // a space with no width

console.log('on screen ', invoice.reference, '|', twin.reference.replace('\u200B', ''));
console.log('one       ', payloadDigest(invoice).slice(0, 16));
console.log('the other ', payloadDigest(twin).slice(0, 16));

const now = new Date('2026-08-20T09:00:00Z');
console.log('refused   ', validateArtifact({ payload: twin }, { now }).code);
