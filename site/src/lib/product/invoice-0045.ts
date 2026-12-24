/**
 * INV-0045 in the 0.2 draft shape, once.
 *
 * The module pages run the draft functions (`validateArtifact`,
 * `recordFromUpdate`, `reconcile`) over the site's one example invoice. Each
 * page building its own payload would give the same invoice a different digest
 * on every page, so the payload is built here and nowhere else.
 *
 * WHAT IS TRUE OF IT. The invoice and both companies are invented. The payload
 * is really validated and its digest really computed by @payvol/core. In the
 * 0.2 draft the reference stays with the payee and only the digest is written
 * to the ledger (ADR-0046), so no page may draw INV-0045 on the ledger from
 * this payload. The 0.1 request on the home page is a different object, with a
 * different digest: never print the two side by side.
 */
import { payloadDigest, validateArtifact, type PayvolPayload } from '@payvol/core/draft02';
import { PAYEE_PARTY, example, exampleRequest } from '../front';
import { SAMPLE_CLOCK } from './request-shape';

const { admin, id } = exampleRequest.instrument;
if (!exampleRequest.amount || !exampleRequest.reference) {
  throw new Error('invoice-0045: the example request carries no amount or reference.');
}

/** The registry's view of Canton Coin, as every page compares it. */
export const COIN = { admin, id } as const;
export const SELLER = example.seller;

export const invoice: PayvolPayload = {
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: PAYEE_PARTY, displayName: example.seller },
  requestedReceive: {
    instrument: { ...COIN },
    amount: exampleRequest.amount,
    destination: { owner: PAYEE_PARTY, provider: admin, id: '' },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
  reference: exampleRequest.reference,
  expiry: '2026-09-30T23:59:59Z',
  dueDate: example.due,
};

/* The build stops rather than let a page show an invoice the package refuses. */
const checked = validateArtifact({ payload: invoice }, { now: SAMPLE_CLOCK });
if (!checked.valid) {
  throw new Error(
    `invoice-0045: the draft refuses the example (${checked.code}: ${checked.message})`,
  );
}

/** The digest that travels with the transfer and ties it back to this invoice. */
export const invoiceDigest = payloadDigest(invoice);
