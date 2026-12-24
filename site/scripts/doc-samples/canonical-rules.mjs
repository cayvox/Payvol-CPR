import { readFileSync } from 'node:fs';
import { payloadDigest, toCanonicalPayload } from '@payvol/core/draft02';

const invoice = JSON.parse(readFileSync('invoice.json', 'utf8'));
const same = (other) => payloadDigest(other) === payloadDigest(invoice);
const { amount } = invoice.requestedReceive;
const withAmount = (value) => ({
  ...invoice,
  requestedReceive: { ...invoice.requestedReceive, amount: value },
});

// Written in another order, it is the same request.
const backwards = Object.fromEntries(Object.entries(invoice).reverse());
console.log('keys reversed        ', same(backwards));

// Left out and set to undefined are one thing. Empty is another.
console.log('label undefined      ', same({ ...invoice, label: undefined }));
console.log('label empty          ', same({ ...invoice, label: '' }));

// Amounts are text. The library never rewrites them.
console.log(`${amount} and 1250.0   `, same(withAmount('1250.0')));

console.log(toCanonicalPayload(invoice).slice(0, 72), '…');
