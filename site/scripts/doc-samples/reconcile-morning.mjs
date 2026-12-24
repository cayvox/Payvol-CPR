import { readFileSync } from 'node:fs';
import { payloadDigest, reconcile } from '@payvol/core/draft02';

// Your open invoices, found by the identifier each one was sent under.
const base = JSON.parse(readFileSync('invoice.json', 'utf8'));
const bill = (reference, amount) => ({
  ...base,
  reference,
  requestedReceive: { ...base.requestedReceive, amount },
});
const open = new Map(
  [bill('INV-0045', '1250.00'), bill('INV-0046', '480.00'), bill('INV-0047', '75.50')].map(
    (payload) => [payloadDigest(payload), payload],
  ),
);
const [first, second] = open.keys();

// What Observe kept overnight. Only settled records belong here.
const paid = (observationId, digest, amount) => ({
  observationId,
  lifecycle: 'settled',
  updateId: `update-${observationId}`,
  digest,
  profile: '0.2-draft',
  instrument: base.requestedReceive.instrument,
  amount,
  receiver: base.payee.party,
  effectiveAt: '2026-08-31T10:12:00Z',
  observedAt: '2026-08-31T10:12:04Z',
});
const night = [paid('a', first, '1250.00'), paid('b', second, '300.00')];

const policy = {
  allowPartial: true,
  evidenceWindow: { from: '2026-08-01T00:00:00Z', to: '2026-09-02T00:00:00Z' },
};
for (const [digest, payload] of open) {
  const mine = night.filter((o) => o.digest === digest);
  const { status, closureReadiness } = reconcile(payload, digest, mine, policy);
  console.log(payload.reference, status.amount.padEnd(8), closureReadiness);
}
