/**
 * A marketplace's Friday for the Marketplace payouts page: one sum, a hundred
 * sellers, and what had become of each share by Monday.
 *
 * The sellers, sums and hours are invented. What becomes of them is not: every
 * share is a 0.2 draft request `validateArtifact()` accepts, every outcome is a
 * captured LocalNet update with the share's facts in it (see observe-run.ts),
 * and every verdict and line of the file is what the library returned.
 * Build time only; the page ships the results.
 */
import {
  draftPosting,
  payloadDigest,
  reconcile,
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  validateArtifact,
  writePostings,
  type ObservationRecord,
  type ObservationResult,
  type PayvolPayload,
  type SettlementObservation,
} from '@payvol/core/draft02';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import { COIN, invoice } from './invoice-0045';
import { carried, type OfferFacts } from './observe-run';
import { grouped } from './reconcile-run';

export const FRIDAY = '2026-08-28';
export const FIRST = 301;
export const SELLERS = 100;
/** The seller who asks on Monday. */
export const ASKER = 303;

/** The four shares the menus already show; the rest are made up here. */
const KNOWN: Record<number, number> = { 301: 31250, 302: 8400, 303: 109000, 304: 4725 };
const CENTS = [0, 50, 25, 80, 5, 99, 40];
/** What seller `n` is owed, in cents: a few large shares and many small ones. */
export const centsOf = (n: number): number => {
  const of = ((n * 613) % 997) / 997;
  return KNOWN[n] ?? (18 + Math.floor(760 * of ** 2.1)) * 100 + CENTS[n % CENTS.length]!;
};
const written = (cents: number): string =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;

export const referenceOf = (n: number): string => `PAYOUT-${n}`;
const partyOf = (n: number): string => `seller-${n}::1220${String(n).padStart(64, '0')}`;
/** What only the marketplace and the seller know: the shop's name, and what the share is for. */
export const INSIDE = {
  name: 'Lantern Paper Goods',
  message: 'August sales: 41 orders, less 2 returns',
} as const;

export function shareFor(n: number, amount = written(centsOf(n))): PayvolPayload {
  return {
    ...invoice,
    payee: { party: partyOf(n), displayName: n === ASKER ? INSIDE.name : `Seller ${n}` },
    requestedReceive: {
      ...invoice.requestedReceive,
      amount,
      destination: { ...invoice.requestedReceive.destination, owner: partyOf(n) },
    },
    reference: referenceOf(n),
    dueDate: FRIDAY,
    ...(n === ASKER ? { message: INSIDE.message } : {}),
  };
}
const NOW = new Date(`${FRIDAY}T15:00:00Z`);
const wordFor = (payload: PayvolPayload): string => {
  const checked = validateArtifact({ payload }, { now: NOW });
  return checked.valid ? 'valid' : checked.code;
};

/* ------------------------------------------------------------- Monday */

type Fate = 'paid' | 'waits' | 'back' | 'twice';
const FATES: Record<number, Fate> = { 303: 'waits', 326: 'waits', 342: 'back', 371: 'twice' };

export interface Share {
  n: number;
  reference: string;
  seller: string;
  cents: number;
  sum: string;
  fate: Fate;
  says: string;
  note: string;
  /** Its line in the file for the books, or null when the library writes none. */
  line: string | null;
}

const input = (observationId: string, observedAt: string) => ({
  observationId,
  observedAt,
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  trust: LOCALNET_TRUST,
});
function recordOf(result: ObservationResult): ObservationRecord {
  if (!result.ok) throw new Error(`payouts: an update was refused: ${result.missing.join('; ')}`);
  return result.record;
}
const factsOf = (n: number, payload: PayvolPayload): OfferFacts => {
  const minutes = 4 + ((n * 37) % 290);
  const hour = 16 + Math.floor(minutes / 60);
  return {
    payer: `marketplace::1220${'1'.repeat(64)}`,
    payee: partyOf(n),
    admin: COIN.admin,
    digest: payloadDigest(payload),
    amount: `${payload.requestedReceive.amount}00000000`,
    offeredAt: `${FRIDAY}T16:00:00Z`,
    endedAt: `${FRIDAY}T${hour}:${String(minutes % 60).padStart(2, '0')}:00Z`,
  };
};
const COLUMNS = [
  { name: 'Payout', from: 'reference' },
  { name: 'Paid on', from: 'settledOn' },
  { name: 'Amount', from: 'amount' },
  { name: 'Check', from: 'closureReadiness' },
] as const;

function shareOf(n: number): Share {
  const payload = shareFor(n);
  if (wordFor(payload) !== 'valid') throw new Error(`payouts: ${referenceOf(n)} is refused.`);
  const facts = factsOf(n, payload);
  const fate = FATES[n] ?? 'paid';
  const offered = recordOf(
    recordFromUpdate(carried('offer', facts), input(`${n}-offer`, facts.offeredAt)),
  );
  const ended = (how: 'accept' | 'reject') =>
    recordOf(
      resolveOffer(
        offered,
        carried(how, facts, offered.contractId),
        input(`${n}-end`, facts.endedAt),
      ),
    );
  const seen: SettlementObservation[] = [];
  if (fate === 'paid' || fate === 'twice') seen.push(toSettlementObservation(ended('accept')));
  /* A second transfer for the same request, with an update of its own. */
  if (fate === 'twice') seen.push({ ...seen[0]!, observationId: `${n}-again`, updateId: 'again' });
  if (fate === 'back' && ended('reject').lifecycle !== 'rejected')
    throw new Error(`payouts: ${referenceOf(n)} no longer comes back.`);
  const record = reconcile(payload, facts.digest, seen, {
    allowPartial: false,
    evidenceWindow: { from: '2026-08-01T00:00:00Z' },
  });
  const word = { paid: 'eligible-for-closure', waits: 'not-satisfied', back: 'not-satisfied' };
  if (record.closureReadiness !== (fate === 'twice' ? 'requires-review' : word[fate]))
    throw new Error(`payouts: ${referenceOf(n)} reads ${record.closureReadiness}.`);
  const line = record.aggregate
    ? writePostings([draftPosting({ payload, record, observations: seen })], {
        as: 'csv',
        columns: COLUMNS,
      })
        .trim()
        .split('\r\n')[1]!
    : null;
  const at = facts.endedAt.slice(11, 16);
  const seller = `seller-${n}`;
  /* In a sentence it stays on one line. */
  const named = seller.replace('-', '\u2011');
  const [says, note] = {
    paid: [`It arrived at ${at}.`, 'On Friday, and in full. That is all there is to tell them.'],
    waits: [
      'It waits for them.',
      `You offered it on Friday at 16:00. ${named} still has to accept.`,
    ],
    back: ['They sent it back.', `${named} turned it down on Friday at ${at}. It is still unpaid.`],
    twice: ['You paid it twice.', 'Two payments name this request, and it asked for one.'],
  }[fate] as [string, string];
  return {
    n,
    reference: referenceOf(n),
    seller,
    cents: centsOf(n),
    sum: grouped(written(centsOf(n))),
    fate,
    says,
    note,
    line,
  };
}
export const SHARES: readonly Share[] = Array.from({ length: SELLERS }, (_, i) =>
  shareOf(FIRST + i),
);
export const total = grouped(written(SHARES.reduce((sum, s) => sum + s.cents, 0)));
export const HEADER = COLUMNS.map((c) => c.name).join(',');

/* ----------------------------------------------------------- one wrong */

/** The same share with a comma for its point, and what the library answers to it. */
export const SPOILT = SHARES.map(({ n }) => {
  const amount = written(centsOf(n)).replace('.', ',');
  const word = wordFor(shareFor(n, amount));
  if (word !== 'BAD_AMOUNT') throw new Error(`payouts: a comma in ${n} reads ${word}.`);
  return amount;
});
export const SPOILT_WORD = 'BAD_AMOUNT';

/* ---------------------------------------------------------- the parcel */

/**
 * What the ledger carries of the asker's share, and what it does not. The build
 * stops if the offer names the number, the shop or the reason anywhere.
 */
export const parcel = (() => {
  const payload = shareFor(ASKER);
  const digest = payloadDigest(payload);
  const update = JSON.stringify(carried('offer', factsOf(ASKER, payload)));
  for (const hidden of [payload.reference!, INSIDE.name, INSIDE.message])
    if (update.includes(hidden)) throw new Error(`payouts: the ledger carries "${hidden}".`);
  for (const shown of [digest, partyOf(ASKER), written(centsOf(ASKER))])
    if (!update.includes(shown)) throw new Error(`payouts: the ledger does not carry "${shown}".`);
  return {
    digest: [0, 16, 32, 48].map((at) => digest.slice(at, at + 16)),
    account: `seller-${ASKER}::1220…0${ASKER}`,
    sum: SHARES.find((s) => s.n === ASKER)!.sum,
    reference: payload.reference!,
  };
})();
