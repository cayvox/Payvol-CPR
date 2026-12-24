import { readFileSync } from 'node:fs';
import { payloadDigest, reconcile } from '@payvol/core/draft02';

const invoice = JSON.parse(readFileSync('invoice.json', 'utf8'));
const digest = payloadDigest(invoice);
const good = {
  observationId: 'a',
  lifecycle: 'settled',
  updateId: 'update-a',
  digest,
  profile: '0.2-draft',
  instrument: invoice.requestedReceive.instrument,
  amount: '1250.00',
  receiver: invoice.payee.party,
  effectiveAt: '2026-08-31T10:12:00Z',
};
const second = { observationId: 'b', updateId: 'update-b' };
const window = { from: '2026-08-01T00:00:00Z', to: '2026-10-01T00:00:00Z' };

const cases = {
  'as asked': [good],
  'in two halves': [
    { ...good, amount: '625.00' },
    { ...good, ...second, amount: '625.00' },
  ],
  'a cent short': [{ ...good, amount: '1249.99' }],
  'too much': [{ ...good, amount: '1500.00' }],
  'a day late': [{ ...good, effectiveAt: '2026-09-01T00:00:00Z' }],
  'paid twice': [good, { ...good, ...second }],
  'seen twice': [good, { ...good, observationId: 'b' }],
  'another asset': [{ ...good, instrument: { admin: 'other-registry', id: 'USD' } }],
  'another account': [{ ...good, receiver: 'an-old-account' }],
  'no settlement time': [{ ...good, effectiveAt: undefined }],
  'nothing came': [],
};
for (const [what, seen] of Object.entries(cases)) {
  const r = reconcile(invoice, digest, seen, { allowPartial: true, evidenceWindow: window });
  const { amount, timing, instrument, receiver } = r.status;
  console.log(
    [
      what.padEnd(19),
      amount.padEnd(9),
      timing.padEnd(8),
      instrument.padEnd(9),
      receiver.padEnd(9),
      r.closureReadiness,
    ].join(' '),
    r.flags.join(', '),
  );
}
