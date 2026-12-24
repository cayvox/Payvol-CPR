/**
 * THE ILLUSTRATIVE INVOICE the pages follow, and the request written for it.
 *
 * Northwind Supply, Acme and INV-0045 are invented, and the pages label them
 * "Illustrative". The request itself is real: `describeRequest` validates and
 * encodes it with @payvol/core at build time, so its QR is a QR a conforming
 * wallet would read. Only the instrument comes from the DevNet capture.
 */
import { describeRequest } from './product/request-shape';
import { settlement } from './product/settlement';

export const example = {
  seller: 'Northwind Supply',
  buyer: 'Acme Ltd',
  invoice: 'INV-0045',
  issued: '2026-08-18',
  due: '2026-08-31',
  lines: [
    { item: 'Steel brackets, 40 mm', qty: 400, price: '1.75' },
    { item: 'Anchor bolts, M10', qty: 250, price: '1.40' },
    { item: 'Freight', qty: 1, price: '200.00' },
  ],
  total: '1250.00',
};

/**
 * The payee's party id. `northwind-supply` alone is a party hint, not a party
 * id, and the app's Pay refuses it (RECIPIENT_NOT_A_PARTY_ID). A payable request
 * names `hint::1220` and 64 hex characters, so the pages use that shape with a
 * fingerprint of zeros: payable as written, and visibly not a real participant's
 * key. The display name stays Northwind Supply.
 */
export const PAYEE_HINT = 'northwind-supply';
export const PAYEE_PARTY = `${PAYEE_HINT}::1220${'0'.repeat(64)}`;
/** The party id cut short for a narrow cell: `northwind-supply::1220…0000`. */
export const PAYEE_SHORT = `${PAYEE_HINT}::1220…0000`;

/** The invoice's request, paid to a full party id. */
export const exampleRequest = describeRequest({
  payee: PAYEE_PARTY,
  instrumentAdmin: settlement.instrumentAdmin,
  instrumentId: settlement.instrumentId,
  amount: example.total,
  reference: example.invoice,
});

/** The same request in product terms, as JSON, for the islands that encode it again. */
export const exampleInput = JSON.stringify({
  payee: PAYEE_PARTY,
  instrumentAdmin: exampleRequest.instrument.admin,
  instrumentId: exampleRequest.instrument.id,
  amount: exampleRequest.amount,
  reference: exampleRequest.reference,
});

/** `1250.00` as `1,250.00`, from the request itself. */
export const exampleAmount = exampleRequest.amountGrouped ?? exampleRequest.amount ?? example.total;
