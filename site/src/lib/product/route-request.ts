/**
 * INV-0045 with terms: the one request the Route page is about.
 *
 * It is `invoice-0045.ts` plus two conditions and two ways to pay, which is all
 * the 0.2 draft can say about how a request may be paid. The wording of the
 * conditions is illustrative; the structure is the profile's.
 *
 * Its digest is not the plain invoice's, because the terms are inside the
 * digest. The page prints this one and never the other.
 */
import type { PayvolPayload } from '@payvol/core/draft02';
import { invoice } from './invoice-0045';
import { OPENING } from './reconcile-run';
import {
  answerTo,
  check,
  readOwed,
  readPaid,
  readTerms,
  writeChoice,
  type StampTarget,
} from './route-terms';

export const PURCHASE_ORDER = 'po';
export const SECOND_APPROVER = 'second-approver';

export const terms: PayvolPayload = {
  ...invoice,
  requirementDefs: [
    {
      id: PURCHASE_ORDER,
      kind: 'document',
      description: 'Acme Ltd quotes its purchase order number',
    },
    {
      id: SECOND_APPROVER,
      kind: 'approval',
      description: 'A second person at Acme Ltd approves',
    },
  ],
  options: [
    { id: 'standard', requirementRefs: [PURCHASE_ORDER] },
    { id: 'same-day', requirementRefs: [PURCHASE_ORDER, SECOND_APPROVER] },
  ],
};

const read = readTerms(terms);
if (!read.ok) throw new Error(`route-request: the terms are refused (${read.message})`);
export const termsDigest = read.digest;

/** What the sample returned, as JSON to read: an entry to a line, a description on its own. */
const entry = (value: object) =>
  JSON.stringify(value, null, 1)
    .replace(/\n */g, ' ')
    .replace(', "description"', ',\n      "description"');
export function returnedText(returned: string | Record<string, object[] | undefined>): string {
  if (typeof returned === 'string') {
    throw new Error(`route-request: the sample is refused (${returned}).`);
  }
  const lists = Object.entries(returned).map(
    ([name, list = []]) => `  "${name}": [\n${list.map((e) => `    ${entry(e)}`).join(',\n')}\n  ]`,
  );
  return `{\n${lists.join(',\n')}\n}`;
}

function refusal(result: ReturnType<typeof readTerms>): { code: string; message: string } {
  if (result.ok) throw new Error('route-request: a refusal the page prints did not happen.');
  return result;
}

/** The refusal the page opens on: a stamp on the second approver. */
export const OPENING_STAMP: StampTarget = { on: 'condition', id: SECOND_APPROVER };
export const opening = answerTo(terms, { stamp: OPENING_STAMP });

/** The refusal of a choice written on the request. It is the same for every way. */
export const choiceRefusal = refusal(writeChoice(terms, terms.options![0]!.id));

/**
 * What paying takes and a request has no place for. Each one is written where a
 * person would put it, and what the page prints is the package refusing it.
 */
const [wayToPay] = terms.options!;
export const notWritten = [
  { what: 'The way chosen', payload: { ...terms, chosen: wayToPay!.id } },
  { what: 'A rate', payload: { ...terms, options: [{ ...wayToPay, rate: '1.25' }] } },
  {
    what: 'A conversion',
    payload: { ...terms, requestedReceive: { ...terms.requestedReceive, conversion: {} } },
  },
  { what: 'A transfer', payload: { ...terms, transfer: {} } },
].map(({ what, payload }) => ({ what, ...refusal(check(payload)) }));

/**
 * Another invoice, owed in the seller's own currency. INV-0045 is billed in
 * Canton Coin everywhere on the site, so it cannot be the one owed in euros.
 * Both figures are illustrative.
 */
export const euroInvoice: PayvolPayload = {
  ...invoice,
  reference: 'INV-0046',
  requestedReceive: { ...invoice.requestedReceive, amount: '320.00' },
};
export const OWED = { value: '280.00', currency: 'EUR' } as const;
if (!readOwed(euroInvoice, OWED.value, OWED.currency).ok) {
  throw new Error('route-request: the euro amount is refused with its currency.');
}
export const owedRefusal = refusal(readOwed(euroInvoice, OWED.value));

const EVERY_CONDITION = [PURCHASE_ORDER, SECOND_APPROVER];

/** What happened: it settled after its last day, so no evidence lets it close. */
export const SETTLED_AT = `${OPENING.day}T10:00:00Z`;
export const settledRead = readPaid(terms, SETTLED_AT, EVERY_CONDITION);

/**
 * What did not: the same payment, settled on the day it was offered. The page
 * says "had it" wherever it shows a reading of this one.
 */
export const ON_TIME_AT = '2026-08-30T10:00:00Z';
