/**
 * Match's rows: what was asked for, beside what arrived.
 *
 * ONE ROW PER REQUEST, however many ledger updates it took. A payment to a payee
 * who accepts by hand is two updates, the offer and the acceptance, and both
 * carry the invoice number; two rows would read as two payments.
 *
 * PAID IS SAID ONLY WHEN THE LEDGER SAID IT: a completed result, or a new holding
 * owned by this party, for this amount in this asset. An offer is not a payment,
 * a returned offer is not one either, and anything this cannot tell apart is
 * shown as seen, not as paid.
 */
import { sameAmount } from './check-status';
import type { Issued } from './issued';
import { detailsIn, type MatchedPayment, type ObservedLeg } from './read-source';
import { classifySettlement } from './settlement';

export type RowState =
  | 'waiting'
  | 'late'
  | 'other-party'
  | 'paid'
  | 'offered'
  | 'returned'
  | 'amount-differs'
  | 'paid-twice'
  | 'seen'
  | 'known-number'
  | 'unknown-number'
  | 'no-number';

export interface BookRow {
  readonly key: string;
  readonly state: RowState;
  /** '' when there is none. */
  readonly reference: string;
  /** Every amount worth showing, as written. One, unless the record holds several. */
  readonly amounts: readonly string[];
  readonly instrument: string;
  /** The ledger's time for what arrived, or when the request was handed over. */
  readonly when: string | null;
  readonly request?: Issued;
  readonly payments: readonly MatchedPayment[];
}

const fits = (leg: ObservedLeg, instrument: string): boolean =>
  leg.instrument === '' || leg.instrument === instrument;

/** Whether an update moved the amount a request asked for, in its asset. */
const carries = (payment: MatchedPayment, request: Issued): boolean =>
  detailsIn(payment.raw).legs.some(
    (l) =>
      fits(l, request.instrument) &&
      (request.amount === '' || sameAmount(l.amount, request.amount)),
  );

function stateOf(request: Issued, payments: readonly MatchedPayment[], party: string): RowState {
  const landed = payments.filter((p) => {
    const how = classifySettlement(p.raw, p.updateId).kind;
    if (how !== 'unreported') return how === 'completed';
    return detailsIn(p.raw).legs.some(
      (l) => l.from === 'holding' && l.owner === party && fits(l, request.instrument),
    );
  });
  const kinds = payments.map((p) => classifySettlement(p.raw, p.updateId).kind);
  if (landed.length === 0) {
    if (kinds.includes('returned')) return 'returned';
    return kinds.includes('pending') ? 'offered' : 'seen';
  }
  /* The offer states the amount when the acceptance does not. */
  const stated = payments.filter((p) => detailsIn(p.raw).legs.length > 0);
  if (stated.length > 0 && !stated.some((p) => carries(p, request))) return 'amount-differs';
  return landed.length > 1 ? 'paid-twice' : 'paid';
}

const unique = (legs: readonly ObservedLeg[]): string[] =>
  legs
    .map((l) => l.amount)
    .filter((a, i, all) => all.findIndex((b) => b === a || same(a, b)) === i);

const same = (a: string, b: string): boolean =>
  /^\d+(\.\d+)?$/.test(a) && /^\d+(\.\d+)?$/.test(b) && sameAmount(a, b);

export function bookRows(
  issued: readonly Issued[],
  payments: readonly MatchedPayment[],
  party: string,
  now: Date,
): BookRow[] {
  /* Each payment belongs to one request at most: the one with its number, and
     its amount when two requests share a number. */
  const mine = issued.filter((r) => r.recipient === party && r.reference !== '');
  const byRequest = new Map<string, MatchedPayment[]>();
  const loose: MatchedPayment[] = [];
  for (const p of payments) {
    const named = mine.filter((r) => p.references.includes(r.reference));
    const request = named.find((r) => carries(p, r)) ?? named[0];
    if (request === undefined) loose.push(p);
    else byRequest.set(request.digest, [...(byRequest.get(request.digest) ?? []), p]);
  }

  const asked = issued.map((request): BookRow => {
    const its = byRequest.get(request.digest) ?? [];
    const details = its.map((p) => detailsIn(p.raw));
    const state: RowState =
      request.recipient !== party
        ? 'other-party'
        : its.length > 0
          ? stateOf(request, its, party)
          : new Date(request.expiry).getTime() < now.getTime()
            ? 'late'
            : 'waiting';
    const came = unique(details.flatMap((d) => d.legs));
    return {
      key: request.digest,
      state,
      reference: request.reference,
      amounts: state === 'amount-differs' || request.amount === '' ? came : [request.amount],
      instrument: request.instrument,
      when: details.map((d) => d.recordedAt).find((t) => t !== null) ?? request.at,
      request,
      payments: its,
    };
  });

  const others = loose.map((p): BookRow => {
    const d = detailsIn(p.raw);
    const instruments = [...new Set(d.legs.map((l) => l.instrument).filter((i) => i !== ''))];
    return {
      key: p.updateId,
      state:
        p.state === 'matched'
          ? 'known-number'
          : p.state === 'no-reference'
            ? 'no-number'
            : 'unknown-number',
      reference: p.references.join(', '),
      amounts: unique(d.legs),
      instrument: instruments.length === 1 ? instruments[0]! : '',
      when: d.recordedAt,
      payments: [p],
    };
  });

  const time = (r: BookRow): number => (r.when === null ? 0 : new Date(r.when).getTime() || 0);
  return [...asked, ...others].sort((a, b) => time(b) - time(a));
}

export interface Totals {
  readonly paid: number;
  readonly waiting: number;
  readonly look: number;
}

/** Counts of rows, so the figures at the top are the rows below them. */
export function totals(rows: readonly BookRow[]): Totals {
  const count = (...states: RowState[]): number =>
    rows.filter((r) => states.includes(r.state)).length;
  return {
    paid: count('paid', 'known-number'),
    waiting: count('waiting', 'late'),
    look: count(
      'offered',
      'returned',
      'amount-differs',
      'paid-twice',
      'seen',
      'unknown-number',
      'no-number',
    ),
  };
}

/** The word on a row, and the sentence behind it. */
export const ROW_WORDS: Record<RowState, { readonly label: string; readonly note: string }> = {
  waiting: { label: 'Waiting', note: 'No payment with this number in what was read.' },
  late: {
    label: 'Not paid in time',
    note: 'Its date has passed, and no payment with this number was read.',
  },
  'other-party': {
    label: 'For another party',
    note: 'This request is paid to a different party from the one connected. Connect that one to see it.',
  },
  paid: { label: 'Paid', note: 'Your ledger shows this amount arriving with this number.' },
  offered: {
    label: 'Accept it in your wallet',
    note: 'The payment was offered to you. Nothing moves until you accept it in your wallet.',
  },
  returned: {
    label: 'Offer ended',
    note: 'The payment was offered and then declined or withdrawn. It did not arrive.',
  },
  'amount-differs': {
    label: 'Different amount',
    note: 'A payment with this number arrived, and the amount or the asset is not the one you asked for.',
  },
  'paid-twice': {
    label: 'Paid more than once',
    note: 'More than one completed payment carries this number.',
  },
  seen: {
    label: 'Seen, not confirmed',
    note: 'An update carries this number, and it does not say whether the payment is complete.',
  },
  'known-number': {
    label: 'Your number',
    note: 'It carries a number this browser has used. The request itself was not kept, so the amount is not compared.',
  },
  'unknown-number': {
    label: 'Number not known here',
    note: 'It carries a number this browser has not used. That is normal if you ask from more than one place.',
  },
  'no-number': {
    label: 'No number',
    note: 'It arrived without an invoice number. Many payments do.',
  },
};
