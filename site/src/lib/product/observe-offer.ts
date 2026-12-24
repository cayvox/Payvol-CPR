/**
 * The offer the Observe page opens on: the site's one payment, still waiting.
 *
 * The invoice, its digest and both days are the ones `products-payment.ts`
 * tells, so a reader who follows the digest from the Modules page finds it
 * here. Build time only: the page hands these facts to its own script.
 */
import { COIN } from './invoice-0045';
import type { OfferFacts } from './observe-run';
import { day } from './posting-line';
import { offer, taken } from './products-payment';
import { OPENING } from './reconcile-run';
import { terms, termsDigest } from './route-request';

export const facts: OfferFacts = {
  payer: `acme-ltd::1220${'1'.repeat(64)}`,
  payee: terms.payee.party,
  admin: COIN.admin,
  digest: termsDigest,
  amount: `${terms.requestedReceive.amount}00000000`,
  offeredAt: '2026-08-30T10:00:00Z',
  endedAt: `${OPENING.day}T10:00:00Z`,
};

/** The two days as the page prints them. */
export const days = { offered: offer.offered, ended: taken.on } as const;
if (day(facts.offeredAt) !== days.offered || day(facts.endedAt) !== days.ended) {
  throw new Error('observe-offer: this is not the payment the Modules page follows.');
}
