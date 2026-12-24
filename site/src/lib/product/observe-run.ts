/**
 * One offer and the three ways it can end, for the Observe page.
 *
 * WHAT IS REAL. The four updates were captured on LocalNet, a test ledger:
 * one offer, and an accept, a reject and a withdraw. `carried()` puts the
 * page's invoice in their place (its parties, amount, digest, instrument and
 * times) and points each ending at this offer's contract. Everything the page
 * then says about the outcome is what @payvol/core returned or threw, in the
 * build and again in the reader's browser.
 *
 * The invoice arrives as an argument, so the browser does not load the module
 * that builds it. Nothing here reads a clock or a network.
 */
import {
  recordFromUpdate,
  resolveOffer,
  toSettlementObservation,
  type ObservationLifecycle,
  type ObservationRecord,
  type ObservationResult,
  type RecordFromUpdateInput,
} from '@payvol/core/draft02';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import run from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/run.json';
import offerUpdate from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-transfer-update.json';
import acceptUpdate from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-accept-update.json';
import rejectUpdate from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-reject-update.json';
import withdrawUpdate from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/localnet-withdraw-update.json';

export const ENDINGS = ['accept', 'reject', 'withdraw'] as const;
export type Ending = (typeof ENDINGS)[number];

/** What the page's invoice puts in place of the test transfer. */
export interface OfferFacts {
  payer: string;
  payee: string;
  /** The registry's party id. */
  admin: string;
  /** The request's digest, which is what the ledger carries for it. */
  digest: string;
  /** Decimal string, as the ledger writes it. */
  amount: string;
  offeredAt: string;
  endedAt: string;
}

/** What Observe says about the offer once it has read the update that ended it. */
export interface Seen {
  lifecycle: ObservationLifecycle;
  /** What arrived, grouped for reading. `0.00` until a transfer is shown to have completed. */
  arrived: string;
  /** The ledger's name for the choice that ended the offer, or null while it waits. */
  choice: string | null;
  /** The library's reason for not calling it a payment, or null when it is one. */
  refusal: string | null;
}

/** The names the keys carry today; the capture was made under earlier ones. */
const KEYS = { digest: 'payvol.xyz/request-digest', profile: 'payvol.xyz/profile' };
const CAPTURED_KEYS: Readonly<Record<string, string>> = {
  'payvol.digest': KEYS.digest,
  'payvol.profile': KEYS.profile,
};
const UPDATES: Readonly<Record<Ending | 'offer', unknown>> = {
  offer: offerUpdate,
  accept: acceptUpdate,
  reject: rejectUpdate,
  withdraw: withdrawUpdate,
};
const OFFER_TEMPLATE = ':AmuletTransferInstruction';
/** Coins are what the page counts; a rate or a fee is left as captured. */
const AMOUNT_FIELDS = new Set(['amount', 'initialAmount']);

/** `1250.0000000000` as `1,250.00`: at least two decimals, never a float. */
export function shown(decimal: string): string {
  const [whole = '0', fraction = ''] = decimal.split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
}

/** A captured update with this invoice's facts in place of the test transfer's. */
export function carried(which: Ending | 'offer', facts: OfferFacts, contractId?: string): unknown {
  const walk = (node: unknown, key = ''): unknown => {
    if (Array.isArray(node)) return node.map((n) => walk(n));
    if (node !== null && typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) out[CAPTURED_KEYS[k] ?? k] = walk(v, k);
      return out;
    }
    if (typeof node !== 'string') return node;
    if (key === 'payvol.digest') return facts.digest;
    if (key === 'effectiveAt') return which === 'offer' ? facts.offeredAt : facts.endedAt;
    if (node === run.parties.payee) return facts.payee;
    if (node === run.parties.payer) return facts.payer;
    if (node === run.request.payload.requestedReceive.instrument.admin) return facts.admin;
    if (AMOUNT_FIELDS.has(key)) return facts.amount;
    return node;
  };
  const update = walk(UPDATES[which]) as {
    update: { Transaction: { value: { events: Record<string, Exercised | undefined>[] } } };
  };
  if (contractId !== undefined) {
    for (const event of update.update.Transaction.value.events) {
      const exercised = event.ExercisedEvent;
      if (exercised?.templateId.endsWith(OFFER_TEMPLATE)) exercised.contractId = contractId;
    }
  }
  return update;
}
interface Exercised {
  templateId: string;
  contractId: string;
}

const input = (observationId: string, facts: OfferFacts): RecordFromUpdateInput => ({
  observationId,
  observedAt: facts.endedAt,
  metadataKeys: KEYS,
  trust: LOCALNET_TRUST,
});

function recordOf(result: ObservationResult): ObservationRecord {
  if (!result.ok) throw new Error(`observe: the update was refused: ${result.missing.join('; ')}`);
  return result.record;
}

/** Read the offer, then the update that ended it when there is one. */
export function see(facts: OfferFacts, ending: Ending | null): Seen {
  const offer = recordOf(recordFromUpdate(carried('offer', facts), input('offer', facts)));
  const record =
    ending === null
      ? offer
      : recordOf(
          resolveOffer(offer, carried(ending, facts, offer.contractId), input(ending, facts)),
        );
  const seen = { lifecycle: record.lifecycle, choice: record.resolution?.choice ?? null };
  try {
    const payment = toSettlementObservation(record);
    return { ...seen, arrived: shown(payment.amount ?? '0'), refusal: null };
  } catch (error) {
    /* The message opens with the record's own id, which means nothing here. */
    const message = error instanceof Error ? error.message : String(error);
    return {
      ...seen,
      arrived: shown('0'),
      refusal: message.replace(/^observation "[^"]*" is /, ''),
    };
  }
}
