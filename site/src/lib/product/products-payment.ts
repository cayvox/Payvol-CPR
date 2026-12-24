/**
 * The one payment the Modules page follows, from the request to the books.
 *
 * Every page of the site tells this one payment, so the facts are fixed here
 * once, and a page that shows another case says so. The request is the Route page's, with its two
 * conditions: Acme offers the full amount on 30 August, Northwind accepts it on
 * 1 September, and that is a day late. The sheet, the offer, the five answers
 * and the posting line are all read from that same request and that same
 * payment, each by the function its own module page uses.
 *
 * Nothing here decides an outcome. A result the page's drawing depends on is
 * checked, and the build stops when the library returns another.
 */
import { COIN } from './invoice-0045';
import { see, shown, type OfferFacts } from './observe-run';
import { day, grouped } from './posting-line';
import { OPENING, shortDay, weigh, type Answer } from './reconcile-run';
import { terms, termsDigest } from './route-request';

const { requestedReceive, reference, dueDate, payee, requirementDefs } = terms;
if (!reference || !dueDate) throw new Error('products: the invoice has no number or no due date.');
if (requirementDefs?.length !== 2) throw new Error('products: the page speaks of two conditions.');

const facts: OfferFacts = {
  payer: `acme-ltd::1220${'1'.repeat(64)}`,
  payee: payee.party,
  admin: COIN.admin,
  digest: termsDigest,
  amount: `${requestedReceive.amount}00000000`,
  offeredAt: '2026-08-30T10:00:00Z',
  endedAt: `${OPENING.day}T10:00:00Z`,
};

const waiting = see(facts, null);
const accepted = see(facts, 'accept');

/** What Observe says while the offer waits: nothing has arrived. */
export const offer = {
  amount: shown(facts.amount),
  offered: day(facts.offeredAt),
  digest: `${termsDigest.slice(0, 8)}…${termsDigest.slice(-8)}`,
  lifecycle: waiting.lifecycle,
  arrived: waiting.arrived,
} as const;

/** What Observe says once Northwind has accepted it. */
export const taken = {
  on: day(facts.endedAt),
  lifecycle: accepted.lifecycle,
  arrived: accepted.arrived,
} as const;

/**
 * The words for this payment, where the Reconcile page's do not fit it: that
 * page holds evidence for both conditions, and here nobody does. The verdict is the
 * record's in both.
 */
function worded(a: Answer): Answer {
  if (a.value === 'late') {
    const from = shortDay(facts.offeredAt);
    return { ...a, cause: `Offered ${from}, accepted ${shortDay(facts.endedAt)}. ${a.cause}` };
  }
  if (a.axis === 'policy' && a.value === 'unknown')
    return {
      ...a,
      asks: 'Conditions met?',
      says: 'Nobody said',
      cause: 'Two conditions, and no evidence for either.',
      standing: 'blank',
    };
  return a;
}

/** What Reconcile says once it has settled. */
const verdict = weigh({ payload: terms, digest: termsDigest }, OPENING);
export const weighed = { ...verdict, answers: verdict.answers.map(worded) };
const { record } = weighed;

const total = record.aggregate?.total;
const standing = (s: Answer['standing']) =>
  weighed.answers
    .filter((a) => a.standing === s)
    .map((a) => a.axis)
    .join();

if (waiting.lifecycle !== 'offered' || Number(waiting.arrived.replace(',', '')) !== 0)
  throw new Error(`products: a waiting offer reads ${waiting.lifecycle}, ${waiting.arrived}.`);
if (accepted.lifecycle !== 'settled' || !total || accepted.arrived !== grouped(total))
  throw new Error('products: the offer and the record disagree about what arrived.');
if (standing('off') !== 'timing' || standing('blank') !== 'policy' || standing('untold') !== '')
  throw new Error(
    'products: the page draws one fallen answer and one empty place, and the library gives others.',
  );
if (record.closureReadiness !== 'requires-review')
  throw new Error(`products: the line says it needs a look, not "${record.closureReadiness}".`);

/** The line for the books, as far as today's objects can fill it. */
export const postingLine = {
  invoice: reference,
  due: day(dueDate),
  settled: taken.on,
  amount: grouped(total),
  /* The word for the reader, and the one the library returned. The check above
     is what allows the first. */
  closes: 'Needs a look',
  readiness: record.closureReadiness,
  record: record.recordId,
} as const;
