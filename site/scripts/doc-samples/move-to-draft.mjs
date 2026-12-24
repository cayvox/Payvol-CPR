import { decode, validate } from '@payvol/core';
import { payloadDigest, validateArtifact } from '@payvol/core/draft02';

/** A 0.1 transfer as a 0.2 payload. The last three answers are yours to give. */
function toDraft(old, { network, expiry, security }) {
  const cut = old.instrument.indexOf('/');
  const instrument = { admin: old.instrument.slice(0, cut), id: old.instrument.slice(cut + 1) };
  const optional = { reference: old.reference, dueDate: old.dueDate, message: old.message };
  return {
    version: '0.2-draft',
    type: 'transfer',
    executionScope: { network, synchronizerPolicy: 'any' },
    payee: { party: old.recipient, ...(old.label ? { displayName: old.label } : {}) },
    requestedReceive: {
      instrument,
      amount: old.amount,
      destination: { owner: old.recipient, provider: instrument.admin, id: '' },
    },
    securityRequirement: security,
    expiry: old.expiry ?? expiry,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
  };
}

const party = 'northwind-supply%3A%3A1220' + '0'.repeat(64);
const coin =
  'DSO%3A%3A1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a%2FAmulet';
const old = decode(`canton:${party}?instrument=${coin}&amount=1250.00&reference=INV-0045`);
const payload = toDraft(old, {
  network: 'canton-devnet',
  expiry: '2026-09-30T23:59:59Z',
  security: { mode: 'unsignedAllowed', allowedSuites: [] },
});

const now = new Date('2026-08-20T09:00:00Z');
console.log('0.2 reads the new one', validateArtifact({ payload }, { now }).valid);
console.log('0.2 reads the old one', validateArtifact({ payload: old }, { now }).code);
console.log('0.1 reads the new one', validate(payload).code);
console.log('new identifier       ', payloadDigest(payload).slice(0, 24), '…');
