/**
 * A node operator's bills for the Validator and node services page: six
 * services, billed by the month, and what the operator's own node returned
 * about each.
 *
 * The services, sums and days are invented. What becomes of them is not: every
 * bill is a 0.2 draft request `validateArtifact()` accepts, every payment is a
 * captured LocalNet update with the bill's facts in it (see observe-run.ts),
 * and every lamp on the page is lit or dark because `reconcile()` said so.
 * Build time only; the page ships the results.
 */
import {
  payloadDigest,
  reconcile,
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  validateArtifact,
  type ObservationRecord,
  type ObservationResult,
  type ObservationWindow,
  type PayvolPayload,
  type ReconciliationRecord,
  type SettlementObservation,
} from '@payvol/core/draft02';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import { COIN, invoice } from './invoice-0045';
import { carried, type OfferFacts } from './observe-run';
import { apart, grouped, shortDay } from './reconcile-run';

/* ------------------------------------------------------------ the bills */

export interface Service {
  id: string;
  name: string;
  /** What a month of it costs. */
  sum: string;
  /** The last month it was asked for, when the customer has left. */
  until?: number;
}
export const SERVICES: readonly Service[] = [
  { id: 'NODE', name: 'Node', sum: '900.00' },
  { id: 'SPARE', name: 'Spare node', sum: '450.00' },
  { id: 'KEYS', name: 'Key storage', sum: '320.00' },
  { id: 'DATA', name: 'Data feed', sum: '180.00', until: 5 },
  { id: 'WATCH', name: 'Monitoring', sum: '75.00' },
  { id: 'HELP', name: 'Support', sum: '240.00' },
];
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep'] as const;
const LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
] as const;
export const monthName = (month: number): string => LONG[month - 1]!;

/** The bills that are not simply paid in full: by service and month. */
const OTHERWISE: Record<string, 'half' | 'nothing' | 'offered'> = {
  'SPARE-6': 'half',
  'KEYS-8': 'nothing',
  'NODE-9': 'offered',
};
const two = (n: number): string => String(n).padStart(2, '0');
/** Everybody pays between the 3rd and the 9th; it is due by the end of the 10th. */
const paidOn = (row: number, month: number): string =>
  `2026-${two(month)}-${two(3 + ((row * 3 + month * 5) % 7))}`;

export interface Bill {
  payload: PayvolPayload;
  digest: string;
}
export function billFor(service: Service, month: number): Bill {
  const payload: PayvolPayload = {
    ...invoice,
    reference: `${service.id}-2026-${two(month)}`,
    dueDate: `2026-${two(month)}-10`,
    expiry: `2026-${two(month)}-28T23:59:59Z`,
    requestedReceive: { ...invoice.requestedReceive, amount: service.sum },
  };
  const asked = new Date(`2026-${two(month)}-01T00:00:00Z`);
  const checked = validateArtifact({ payload }, { now: asked });
  if (!checked.valid) throw new Error(`node: ${payload.reference} is refused (${checked.code}).`);
  return { payload, digest: payloadDigest(payload) };
}

/* ---------------------------------------------------- what the node said */

const factsOf = ({ payload, digest }: Bill, amount: string, day: string): OfferFacts => ({
  payer: `customer::1220${'1'.repeat(64)}`,
  payee: payload.payee.party,
  admin: COIN.admin,
  digest,
  amount: `${amount}00000000`,
  offeredAt: `${day}T09:10:00Z`,
  endedAt: `${day}T09:12:00Z`,
});
const input = (observationId: string, observedAt: string) => ({
  observationId,
  observedAt,
  metadataKeys: { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' },
  trust: LOCALNET_TRUST,
});
function recordOf(result: ObservationResult): ObservationRecord {
  if (!result.ok) throw new Error(`node: an update was refused: ${result.missing.join('; ')}`);
  return result.record;
}
/** The two updates one payment leaves on the node, and the records Observe makes of them. */
function readFrom(facts: OfferFacts) {
  const first = carried('offer', facts);
  const offered = recordOf(recordFromUpdate(first, input('offer', facts.offeredAt)));
  const second = carried('accept', facts, offered.contractId);
  const settled = recordOf(resolveOffer(offered, second, input('payment', facts.endedAt)));
  return { updates: [first, second] as const, offered, settled };
}

const POLICY = { allowPartial: false } as const;
const SINCE = '2026-01-01T00:00:00Z';
/** The operator has looked all year. */
const LOOKING: ObservationWindow = { from: SINCE };
const ask = (
  { payload, digest }: Bill,
  seen: readonly SettlementObservation[],
  evidenceWindow: ObservationWindow,
): ReconciliationRecord => reconcile(payload, digest, seen, { ...POLICY, evidenceWindow });

/* ------------------------------------------------------------ the lamps */

export interface Lamp {
  reference: string;
  service: string;
  month: number;
  sum: string;
  /** `reconcile()` found nothing left open. */
  lit: boolean;
  /** An offer that waits for the operator's own yes, and what it reads after it. */
  waits: boolean;
  says: string;
  note: string;
  /** The library's word for how close the bill is to closed. */
  word: ReconciliationRecord['closureReadiness'];
}

function lampOf(service: Service, row: number, month: number): Lamp {
  const bill = billFor(service, month);
  const how = OTHERWISE[`${service.id}-${month}`];
  const day = paidOn(row, month);
  const amount = how === 'half' ? (Number(service.sum) / 2).toFixed(2) : service.sum;
  const { offered, settled } = readFrom(factsOf(bill, amount, day));
  /* An offer is no payment, so there is nothing to hand to reconcile() yet. */
  if (offered.lifecycle !== 'offered') throw new Error('node: the offer reads as something else.');
  const seen = how === 'nothing' || how === 'offered' ? [] : [toSettlementObservation(settled)];
  const record = ask(bill, seen, LOOKING);
  const lit = record.closureReadiness === 'eligible-for-closure';
  if (lit !== (how === undefined) || record.flags.length > 0)
    throw new Error(
      `node: ${bill.payload.reference} reads ${record.closureReadiness} ${record.flags.join()}.`,
    );
  const short = record.aggregate ? apart(record.aggregate.total, service.sum) : '';
  const told = {
    half: [`${short} short`, `${grouped(amount)} came on ${shortDay(day)}. The rest did not.`],
    nothing: ['Nothing came', 'You were looking all month, so an empty list means something.'],
    offered: ['It waits for you', 'The customer has offered it. The yes is yours to give.'],
    paid: ['Paid in full', `It arrived on ${shortDay(day)}, before the 10th.`],
  }[how ?? 'paid'] as [string, string];
  return {
    reference: bill.payload.reference!,
    service: service.name,
    month,
    sum: grouped(service.sum),
    lit,
    waits: how === 'offered',
    says: told[0],
    note: told[1],
    word: record.closureReadiness,
  };
}
/** A row of lamps for each service, one for every month it was asked for. */
export const ROWS = SERVICES.map((service, row) => ({
  service,
  lamps: MONTHS.flatMap((_, i) =>
    service.until !== undefined && i + 1 > service.until ? [] : [lampOf(service, row, i + 1)],
  ),
}));
export const DARK = ROWS.flatMap((r) => r.lamps).filter((l) => !l.lit);

/** The one that waits, once the operator has said yes to it. */
export const accepted = (() => {
  const row = ROWS.findIndex((r) => r.lamps.some((l) => l.waits));
  const service = SERVICES[row]!;
  const month = ROWS[row]!.lamps.find((l) => l.waits)!.month;
  const bill = billFor(service, month);
  const { settled } = readFrom(factsOf(bill, service.sum, paidOn(row, month)));
  const record = ask(bill, [toSettlementObservation(settled)], LOOKING);
  if (record.closureReadiness !== 'eligible-for-closure')
    throw new Error('node: the accepted offer does not close.');
  return {
    says: 'Paid in full',
    note: 'You said yes in your wallet, and the coins are yours.',
    word: record.closureReadiness,
  };
})();

/* ------------------------------------------------------------ the wall */

const NODE = SERVICES[0]!;
export const JULY = 7;
export const july = billFor(NODE, JULY);
const julyFacts = factsOf(july, NODE.sum, paidOn(0, JULY));
const julySeen = readFrom(julyFacts);
export const arrived = {
  amount: grouped(julySeen.settled.amount),
  day: shortDay(julySeen.settled.effectiveAt!),
  time: julySeen.settled.effectiveAt!.slice(11, 16),
};

export type Pick = 'sum' | 'bill' | 'who' | 'when';
export interface Piece {
  text: string;
  pick?: Pick;
}
interface Event {
  CreatedEvent?: {
    contractId: string;
    createArgument?: { transfer?: { meta: { values: Record<string, string> } } };
    interfaceViews?: { viewValue: { owner: string; amount: string } }[];
  };
}
type Raw = { update: { Transaction: { value: { effectiveAt: string; events: Event[] } } } };

/**
 * Both updates as the node returns them, whole, with the four values the record
 * takes from them set apart. The build stops if one is not what the record says.
 */
export const wall: readonly Piece[] = (() => {
  const { updates, settled } = julySeen;
  const [first, second] = JSON.parse(JSON.stringify(updates)) as [Raw, Raw];
  const marks: [Pick, string][] = [];
  const mark = (pick: Pick, value: string | undefined, expected: string | undefined): string => {
    if (value === undefined || value !== expected)
      throw new Error(`node: the update does not say the record's "${pick}".`);
    marks.push([pick, value]);
    return `\u0001${pick}\u0002`;
  };
  const values = first.update.Transaction.value.events.find(
    (e) => e.CreatedEvent?.createArgument?.transfer,
  )!.CreatedEvent!.createArgument!.transfer!.meta.values;
  values['payvol.xyz/request-digest'] = mark(
    'bill',
    values['payvol.xyz/request-digest'],
    settled.digest,
  );
  const tx = second.update.Transaction.value;
  tx.effectiveAt = mark('when', tx.effectiveAt, settled.effectiveAt);
  const credited = settled.settlement!.credited[0]!;
  const coins = tx.events.find((e) => e.CreatedEvent?.contractId === credited.contractId)!
    .CreatedEvent!.interfaceViews![0]!.viewValue;
  coins.owner = mark('who', coins.owner, settled.receiver);
  coins.amount = mark('sum', coins.amount, settled.amount);
  const text = `${JSON.stringify(first)}\n${JSON.stringify(second)}`;
  /* JSON writes the two marks as escapes. */
  return text.split(/\\u0001|\\u0002/).map((t, i) => {
    if (i % 2 === 0) return { text: t };
    const [pick, value] = marks.find(([p]) => p === t)!;
    return { text: value, pick };
  });
})();

/* ---------------------------------------------------------- the pruning */

/** The operator prunes everything before July, and is asked about March. */
export const PRUNED = 7;
export const ASKED_ABOUT = 3;
export const pruned = (() => {
  const bill = billFor(NODE, ASKED_ABOUT);
  const { settled } = readFrom(factsOf(bill, NODE.sum, paidOn(0, ASKED_ABOUT)));
  const kept = [toSettlementObservation(settled)];
  const after = { from: SINCE, prunedBefore: `2026-${two(PRUNED)}-01T00:00:00Z` };
  const read = {
    before: ask(bill, kept, LOOKING),
    lost: ask(bill, [], after),
    written: ask(bill, kept, after),
    /* What the same empty list says while the node still reaches back to March. */
    unpaid: ask(bill, [], LOOKING),
  };
  const word = (r: ReconciliationRecord) => [r.closureReadiness, ...r.flags].join(', ');
  const words = [read.before, read.lost, read.written, read.unpaid].map(word).join(' | ');
  if (
    words !==
    'eligible-for-closure | not-satisfied, missing-evidence | eligible-for-closure | not-satisfied'
  )
    throw new Error(`node: pruning no longer reads as the page draws it: ${words}`);
  return {
    day: shortDay(settled.effectiveAt!),
    before: word(read.before),
    lost: word(read.lost),
    written: word(read.written),
  };
})();

/** The start of what the node holds for each month's node bill, to draw on its slab. */
export const slabs = MONTHS.map((name, i) => {
  const bill = billFor(NODE, i + 1);
  const { updates } = readFrom(factsOf(bill, NODE.sum, paidOn(0, i + 1)));
  return { name, text: JSON.stringify(updates[0]).slice(0, 1500) };
});
