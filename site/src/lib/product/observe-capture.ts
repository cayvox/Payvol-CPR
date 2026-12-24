/**
 * What the Observe page prints from the LocalNet capture and from the library's
 * reading of an empty history. Build time only: the page ships the result.
 *
 * The six updates are read by @payvol/core exactly as they were captured, under
 * the metadata keys they carry, so every time, amount and outcome on the strip
 * is the ledger's. None of it is INV-0045.
 */
import {
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  windowCovers,
  type ObservationRecord,
  type ObservationResult,
  type PayvolPayload,
  type RecordFromUpdateInput,
} from '@payvol/core/draft02';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import { shown } from './observe-run';
import run from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/run.json';
import offerA from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-transfer-update.json';
import endA from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-accept-update.json';
import offerB from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-reject-offer-update.json';
import endB from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-reject-update.json';
import offerC from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-withdraw-offer-update.json';
import endC from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-withdraw-update.json';

const input = (observationId: string): RecordFromUpdateInput => ({
  observationId,
  observedAt: run.provenance.capturedUtc,
  metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
  trust: LOCALNET_TRUST,
});
function recordOf(result: ObservationResult): ObservationRecord {
  if (!result.ok) throw new Error(`observe-capture: refused: ${result.missing.join('; ')}`);
  return result.record;
}

/* Ten decimals, as the ledger writes them, summed as whole units. */
const units = (decimal: string): bigint => {
  const [whole = '0', fraction = ''] = decimal.split('.');
  return BigInt(whole + fraction.padEnd(10, '0'));
};
const total = (u: bigint): string => {
  const s = u.toString().padStart(11, '0');
  return shown(`${s.slice(0, -10)}.${s.slice(-10)}`);
};

/** One offer on the strip: when it opened, when and how it ended, and its size. */
export interface CapturedOffer {
  amount: string;
  /** The same amount as a number of coins, for drawing only. */
  coins: number;
  /** Seconds after the first offer. */
  opened: number;
  ended: number;
  outcome: ObservationRecord['lifecycle'];
  offerUpdate: string;
  endUpdate: string;
}
/** The two running totals after each of the six updates. */
export interface CapturedStep {
  at: number;
  offered: string;
  arrived: string;
}
export interface Capture {
  offers: CapturedOffer[];
  steps: CapturedStep[];
  /** First update to last, in seconds. */
  seconds: number;
  /** The day, `2026-09-12`. */
  day: string;
}

/** Milliseconds, keeping the capture's microseconds, which Date would drop. */
const ms = (at: string): number => {
  const micro = /\.(\d+)Z$/.exec(at)?.[1] ?? '0';
  return Date.parse(at.replace(/\.\d+Z$/, 'Z')) + Number(`0.${micro}`) * 1000;
};

export const capture: Capture = (() => {
  const read = [
    [offerA, endA],
    [offerB, endB],
    [offerC, endC],
  ].map(([offer, end], i) => {
    const opened = recordOf(recordFromUpdate(offer, input(`offer-${i}`)));
    const ended = recordOf(resolveOffer(opened, end, input(`end-${i}`)));
    if (!ended.resolution) throw new Error('observe-capture: an ending carries no resolution.');
    return { opened, ended, resolution: ended.resolution };
  });
  const first = read[0]?.opened.offeredAt;
  if (!first) throw new Error('observe-capture: the capture is empty.');
  const since = (at: string) => (ms(at) - ms(first)) / 1000;

  let offered = 0n;
  let arrived = 0n;
  const steps: CapturedStep[] = [];
  const step = (at: number) => steps.push({ at, offered: total(offered), arrived: total(arrived) });
  for (const { opened, ended, resolution } of read) {
    offered += units(opened.amount);
    step(since(opened.offeredAt));
    if (ended.lifecycle === 'settled') {
      arrived += units(toSettlementObservation(ended).amount ?? '0');
    }
    step(since(resolution.effectiveAt));
  }
  const offers = read.map(({ opened, ended, resolution }) => ({
    amount: shown(opened.amount),
    coins: Number(opened.amount),
    opened: since(opened.offeredAt),
    ended: since(resolution.effectiveAt),
    outcome: ended.lifecycle,
    offerUpdate: opened.updateId,
    endUpdate: resolution.updateId,
  }));
  return { offers, steps, seconds: steps.at(-1)!.at, day: first.slice(0, 10) };
})();

/* ------------------------------------------------------- the two texts */

type Meta = Record<string, string>;
interface CreatedEvent {
  contractId: string;
  createArgument?: { transfer?: { amount: string; meta: { values: Meta } } };
  interfaceViews?: { viewValue: { owner: string; amount: string; meta: { values: Meta } } }[];
}
const createdIn = (update: unknown): CreatedEvent[] =>
  (
    update as { update: { Transaction: { value: { events: { CreatedEvent?: CreatedEvent }[] } } } }
  ).update.Transaction.value.events.flatMap((e) => (e.CreatedEvent ? [e.CreatedEvent] : []));

/**
 * The accepted offer's metadata, and the metadata of the holding its acceptance
 * credited to the payee. The build stops if the first has lost its digest or
 * the second has gained one, because the page's sentence is about exactly that.
 */
export const texts = (() => {
  const transfer = createdIn(offerA).find((e) => e.createArgument?.transfer)?.createArgument
    ?.transfer;
  const credited = createdIn(endA).find(
    (e) => e.contractId === run.accept.recipientHoldingContractId,
  )?.interfaceViews?.[0]?.viewValue;
  if (!transfer || !credited) throw new Error('observe-capture: the accepted transfer is missing.');
  if (credited.owner !== run.parties.payee) throw new Error('observe-capture: credited elsewhere.');
  const digest = transfer.meta.values['payvol.digest'];
  if (digest !== run.request.digest || JSON.stringify(credited).includes(run.request.digest)) {
    throw new Error('observe-capture: the digest is not where the page says it is.');
  }
  return {
    digest,
    offer: { amount: transfer.amount, meta: transfer.meta.values },
    holding: { amount: credited.amount, meta: credited.meta.values },
  };
})();

/* --------------------------------------------------- the empty statement */

/** Whether a history that begins on `from` can answer for the invoice's due date. */
export function covered(payload: PayvolPayload, from: string): boolean {
  if (!payload.dueDate) throw new Error('observe-capture: the invoice states no due date.');
  return windowCovers({ from: `${from}T00:00:00Z` }, `${payload.dueDate}T23:59:59Z`);
}
