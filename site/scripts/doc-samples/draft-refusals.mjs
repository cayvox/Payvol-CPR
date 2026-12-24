import { readFileSync } from 'node:fs';
import { Draft02ReasonCode, validateArtifact } from '@payvol/core/draft02';

const good = JSON.parse(readFileSync('invoice.json', 'utf8'));
const po = { id: 'po', kind: 'document' };
const now = new Date('2026-08-20T09:00:00Z');
const ask = (change, envelope) => {
  const payload = structuredClone(good);
  change(payload);
  const result = validateArtifact(envelope ? { payload, envelope } : { payload }, { now });
  return result.valid ? 'accepted' : result.code;
};

const seen = {
  'a field nobody defined': ask((p) => (p.discount = '5')),
  'no deadline': ask((p) => delete p.expiry),
  'needs a signature, has none': ask((p) => (p.securityRequirement.mode = 'signatureRequired')),
  'signed with another suite': ask(() => {}, {
    suite: 'something-else',
    context: { signer: 'northwind-supply', signedAt: '2026-08-20T08:00:00Z' },
    signature: 'AAAA',
  }),
  'paid into a sub-account': ask((p) => (p.requestedReceive.destination.id = 'sub-1')),
  'one condition twice': ask((p) => (p.requirementDefs = [po, po])),
  'a condition not declared': ask((p) => (p.options = [{ id: 'fast', requirementRefs: ['cfo'] }])),
  'pinned to no synchronizer': ask((p) => (p.executionScope.synchronizerPolicy = 'pinned')),
  'a character nobody can see': ask((p) => (p.reference = 'INV-0045\u200B')),
};
for (const [what, code] of Object.entries(seen)) console.log(what.padEnd(28), code);
console.log('codes added by the draft'.padEnd(28), Object.keys(Draft02ReasonCode).length);
