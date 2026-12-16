/**
 * **DRAFT** observation adapter contract for profile `0.2-draft` (ADR-0048).
 *
 * This module holds the *contract* an adapter must satisfy, not an adapter: it
 * has no network access and no store. What it defines is the shape of a durable
 * observation record and the rules for deciding whether a body of evidence can
 * be trusted to be complete.
 *
 * Three rules, all forced by what the devnet spike measured
 * (`docs/spike/01-MATRIX.md`, `02-VERDICT.md`):
 *
 * 1. **Read the update stream, not active contracts.** Accepting a transfer
 *    consumes the `TransferInstruction`; what the payee is left holding carries
 *    no metadata. The digest is therefore absent from current state and present
 *    only in the update history. An adapter that polls the ACS sees nothing.
 * 2. **Evidence has a lifetime.** Participants prune history. A digest that
 *    lives only in the update stream stops being readable once the update is
 *    pruned, so an adapter must persist its own record *before* that happens —
 *    and that record has to stand on its own afterwards.
 * 3. **A missed window is a named state.** "I looked and there was nothing" and
 *    "I could not have looked" mean opposite things to an operator, and must not
 *    produce the same record.
 *
 * @packageDocumentation
 */

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { parseRfc3339DateTime } from '../rfc3339';
import { addDecimal, isUnsignedDecimal } from './decimal';
import { PayvolError } from '../types';
import canonicalize from 'canonicalize';

import type { InstrumentId } from './types';
import type { SettlementObservation } from './reconcile';

/**
 * Where an adapter read its evidence.
 *
 * `'update-stream'` is the only value a v1 adapter may use. The others exist so
 * a record can say honestly where it came from when someone builds an adapter
 * that should not have (ADR-0048).
 */
export type ObservationSource = 'update-stream' | 'active-contracts' | 'unknown';

/** Every value {@link ObservationSource} admits, for validating untrusted input. */
export const OBSERVATION_SOURCES: readonly ObservationSource[] = [
  'update-stream',
  'active-contracts',
  'unknown',
];

/**
 * What an observation proves about a transfer (A01).
 *
 * Creating a `TransferInstruction` is an OFFER awaiting the receiver's
 * decision, and the third review demonstrated the consequence of not saying so:
 * a real transfer the recipient **rejected** on a real ledger reconciled to
 * `eligible-for-closure` with no flags, because the record built from the
 * offer's creation looked exactly like a record of a completed payment.
 *
 * Only `'settled'` is evidence a payment happened. Everything else — including
 * `'unknown'`, which is what an adapter says when it cannot tell — is a
 * correlation record: useful for finding the request a transfer belongs to, and
 * never a reason to close anything.
 */
export type ObservationLifecycle = 'offered' | 'settled' | 'rejected' | 'withdrawn' | 'unknown';

/**
 * A Daml template or interface identity, as the Ledger API reports it.
 *
 * All three parts, `<packageId>:<module>:<entity>`. The package id is the hash
 * of the compiled package, so two deployments of the same source can carry
 * different ids and the same id always means the same code — which is why it is
 * part of the identity here and not something to drop for convenience.
 */
export interface TemplateId {
  /** The Daml package id (hash) exactly as the ledger reports it. */
  packageId: string;
  /** Module name, for example `Splice.AmuletTransferInstruction`. */
  module: string;
  /** Entity name, for example `AmuletTransferInstruction`. */
  entity: string;
}

/**
 * What a deployment trusts, supplied by the deployment (A03).
 *
 * `recordFromUpdate` used to select its event with
 * `String(templateId).includes('TransferInstruction')`, so
 * `untrusted:FakeTransferInstruction:SomethingElse` became a payment
 * observation. A substring of a name the update supplies is not an identity,
 * and an update cannot be asked to vouch for itself.
 *
 * **This library ships no default policy and no package ids.** Which packages a
 * network runs is an external fact, it differs between networks, and core has
 * no way to discover it (CONTRIBUTING.md, "Zero assumptions"). The caller supplies it from trusted
 * application configuration — never from the artifact, and never from the
 * update being examined. `examples/localnet-e2e/` carries the values measured
 * on a real LocalNet, with the update ids they were read from.
 *
 * Absent a policy, `recordFromUpdate` produces no record at all: no trust
 * configuration means no trusted settlement.
 */
export interface TransferTrustPolicy {
  /** Templates whose creation is a transfer offer. At least one is required. */
  offerTemplates: readonly TemplateId[];
  /**
   * Interfaces the resolving exercise may be reported through. Checked when the
   * ledger reports an `interfaceId`; the template identity is checked either way.
   */
  offerInterfaces: readonly TemplateId[];
  /**
   * Choice names, grouped by what exercising them proves. A choice this policy
   * does not name leaves the lifecycle `'unknown'` — never `'settled'`.
   *
   * Grouped rather than hard-coded because the names belong to the registry's
   * Daml, not to this library, and because a consuming exercise is not by
   * itself an acceptance: `Archive` consumes too.
   */
  choices: {
    accept: readonly string[];
    reject: readonly string[];
    withdraw: readonly string[];
  };
  /**
   * The `exerciseResult.output.tag` that means the transfer actually completed.
   *
   * An accept choice that returns any other tag is not settlement: the choice
   * was exercised, and the value did not necessarily move.
   */
  completedResultTag: string;
  /**
   * Interfaces a credited holding must be reported through (R02).
   *
   * The token standard's `Holding` view states `{owner, instrumentId, amount}`
   * the same way for every registry, which is what makes a credited value
   * readable without knowing one registry's private payload shape. Empty means
   * a credited value cannot be read, and then there is no settlement.
   *
   * The Ledger API returns the view only when the query asks for the interface:
   * a wildcard filter alone comes back with `interfaceViews: []`.
   */
  holdingInterfaces: readonly TemplateId[];
}

/**
 * The minimum an observation record must carry to remain meaningful **after the
 * source update has been pruned**.
 *
 * Every field here is required for a reason: drop any one and the record stops
 * being able to answer a question an operator will ask after the evidence is
 * gone. `sourceHash` is what makes the record checkable rather than merely
 * asserted — two adapters that saw the same update produce the same hash.
 */
export interface ObservationRecord {
  /** The adapter's identity for having seen it. Never the update id. */
  observationId: string;
  /** What this record proves. Only `'settled'` is evidence a payment happened. */
  lifecycle: ObservationLifecycle;
  /** The ledger's identity for the transaction the offer was created in. */
  updateId: string;
  /** The transfer contract this record is about. What correlates offer to outcome. */
  contractId: string;
  /**
   * When the OFFER was created (RFC 3339). Recorded as what it is, and never
   * used as a settlement time: the review's rejected transfer had an offer time
   * and no settlement at all (A01).
   */
  offeredAt: string;
  /**
   * Effective settlement time (RFC 3339). The only admissible basis for
   * lateness, and **present only when `lifecycle` is `'settled'`**.
   */
  effectiveAt?: string;
  /** How the transfer completed. Present only when `lifecycle` is `'settled'`. */
  settlement?: SettlementProof;
  /**
   * The event that moved this record off `'offered'`, whatever it moved it to.
   * Absent on a record that is still an offer.
   */
  resolution?: ResolutionProof;
  /** The digest exactly as read from metadata — not recomputed, not normalised. */
  digest: string;
  /** The profile identifier read alongside it, when the settlement carried one. */
  profile?: string;
  instrument: InstrumentId;
  /** Decimal string, as read. */
  amount: string;
  /** The account that was credited. */
  receiver: string;
  /** Content hash of the source response the record was derived from. */
  sourceHash: string;
  /** Where the adapter read it. A v1 adapter records `'update-stream'`. */
  source: ObservationSource;
  /** When the adapter observed it. Never used to compute lateness. */
  observedAt: string;
}

/**
 * What the ledger did to complete a transfer (A01).
 *
 * A consuming exercise is not by itself an acceptance — `Archive` consumes too.
 * Settlement is a choice the deployment's policy names as an accept, returning
 * the completed result tag, naming holdings that were **created in that same
 * update**. All three, or the record is not a settlement.
 */
export interface SettlementProof {
  /** The update the acceptance was exercised in. Not the offer's update. */
  updateId: string;
  /** The choice that was exercised, as the ledger reported it. */
  choice: string;
  /** The `output.tag` the choice returned. */
  resultTag: string;
  /** The credited holdings' contract ids, in the order the result named them. */
  creditedHoldingIds: readonly string[];
  /**
   * What each credited holding's own interface view says (R02).
   *
   * Read from the token standard's `Holding` view, which every registry
   * implements the same way, and not from a registry's private
   * `createArgument`. Every id the result named is here, or there is no
   * settlement: a filtered list is a filtered claim.
   */
  credited: readonly CreditedHolding[];
}

/** One holding the ledger says was credited, as its own interface view states it. */
export interface CreditedHolding {
  contractId: string;
  /** The party the holding belongs to. Must be the offer's receiver. */
  owner: string;
  instrument: InstrumentId;
  /** Decimal string, from the view. */
  amount: string;
}

/**
 * The event that ended an offer, on every outcome (R03).
 *
 * A settled record used to carry the OFFER's `sourceHash` and nothing of the
 * acceptance's; a rejected or withdrawn record carried neither the update id
 * nor the time nor the choice. A record whose lifecycle had changed could not
 * say which event changed it once the source history was pruned.
 *
 * `sourceHash` is a content hash of the raw response, so it detects a changed
 * copy. It does not prove where the response came from; that is the
 * participant's own authentication, not this record's.
 */
export interface ResolutionProof {
  /** The update the resolving choice was exercised in. */
  updateId: string;
  /** The transfer contract that was consumed. */
  contractId: string;
  /** The choice, as the ledger reported it. */
  choice: string;
  /** The resolving update's ledger time (RFC 3339). */
  effectiveAt: string;
  /** Content hash of the raw resolving response. */
  sourceHash: string;
}

/** The fields {@link ObservationRecord} requires, in the order they are reported missing. */
export const REQUIRED_OBSERVATION_FIELDS = [
  'observationId',
  'updateId',
  'contractId',
  'offeredAt',
  'digest',
  'instrument',
  'amount',
  'receiver',
  'sourceHash',
  'source',
  'observedAt',
] as const;

/**
 * What an adapter can honestly say it covered.
 *
 * An adapter that cannot state its window cannot distinguish "nothing was paid"
 * from "I started too late", which is the distinction rule 3 exists to preserve.
 */
export interface ObservationWindow {
  /** Where the adapter's coverage begins (RFC 3339). */
  from?: string;
  /** Where it ends. Absent means "up to now". */
  to?: string;
  /**
   * The participant reports no history before this point (RFC 3339). Anything a
   * request expected to settle before it is unobservable, and a record covering
   * that period must say so rather than report an absence.
   */
  prunedBefore?: string;
}

/** Content hash of a source response, used as {@link ObservationRecord.sourceHash}. */
export function hashSource(response: unknown): string {
  return bytesToHex(nobleSha256(utf8ToBytes(canonicalize(response) ?? String(response))));
}

/** Outcome of {@link recordFromUpdate}. A refusal names every field it lacked. */
export type ObservationResult =
  | { ok: true; record: ObservationRecord }
  | { ok: false; missing: string[] };

/** What {@link recordFromUpdate} needs beyond the raw response. */
export interface RecordFromUpdateInput {
  observationId: string;
  observedAt: string;
  /** The metadata keys the digest and profile were written under. */
  metadataKeys: { digest: string; profile: string };
  source?: ObservationSource;
  /**
   * What this deployment trusts as a transfer instruction (A03).
   *
   * Required in practice: without it nothing can be trusted, so the adapter
   * produces no record. Optional in the type only so that a caller who omits it
   * gets the named refusal rather than a compile error in a JavaScript project.
   */
  trust?: TransferTrustPolicy;
}

/** `null` and non-objects read as an empty object, so every access is safe (N05). */
const asObject = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};

/** The events of a Ledger API transaction update, or an empty list. */
const eventsOf = (rawResponse: unknown): Record<string, unknown>[] => {
  const tx = asObject(asObject(asObject(asObject(rawResponse).update).Transaction).value);
  return (Array.isArray(tx.events) ? tx.events : []).map(asObject);
};

/** The transaction envelope of a Ledger API update response. */
const transactionOf = (rawResponse: unknown): Record<string, unknown> =>
  asObject(asObject(asObject(asObject(rawResponse).update).Transaction).value);

/**
 * Is this reported identity one the policy names?
 *
 * All three parts must match. A name that merely CONTAINS a trusted one does
 * not, which is A03; and the package id is compared, because two deployments of
 * the same module and entity are different code (A03's second half). Several
 * package ids may be listed, so supporting more than one network is a matter of
 * configuration rather than of loosening this.
 */
function identityMatches(reported: unknown, allowed: readonly TemplateId[]): boolean {
  if (typeof reported !== 'string') return false;
  const parts = reported.split(':');
  if (parts.length !== 3) return false;
  const [packageId, module, entity] = parts as [string, string, string];
  return allowed.some(
    (t) => t.packageId === packageId && t.module === module && t.entity === entity,
  );
}

interface RawishEvent {
  templateId?: unknown;
  contractId?: unknown;
  createArgument?: {
    transfer?: {
      receiver?: unknown;
      amount?: unknown;
      instrumentId?: { admin?: unknown; id?: unknown };
      meta?: { values?: Record<string, unknown> };
    };
  };
}

/**
 * Build a durable {@link ObservationRecord} from a raw Ledger API update response.
 *
 * Reads the **created contract** inside the update, never a submitted payload.
 * That is the general rule the `extraArgs` result taught: a value present in a
 * submitted transaction can be absent from the contract it creates, so
 * verification that stops at what was sent is not verification (ADR-0048).
 *
 * Returns `{ok: false, missing}` rather than a partial record: a record missing
 * any required field cannot survive pruning usefully, so producing one would
 * store a false sense of evidence.
 */
export function recordFromUpdate(
  rawResponse: unknown,
  input: RecordFromUpdateInput,
): ObservationResult {
  /*
   * NULL AND NON-OBJECT ARE GUARDED AT EVERY LEVEL BEFORE READING (audit N05).
   *
   * The parameter is `unknown` and the doc promises `{ok: false, missing}` for
   * anything unusable, but `events: [null]` reached a cast and threw
   * `TypeError: Cannot read properties of null (reading 'CreatedEvent')`. Every
   * read goes through `asObject`, which maps both null and non-object to an
   * empty object the reads come back undefined from.
   */
  const trust = input.trust;
  if (trust === undefined || trust.offerTemplates.length === 0) {
    /*
     * NO TRUST CONFIGURATION, NO RECORD (A03).
     *
     * The alternative — parse anyway and mark the result untrusted — reads well
     * and fails in exactly the way this finding is about: something downstream
     * eventually treats the parsed candidate as a payment. A caller who wants a
     * correlation candidate states a policy that admits it, in their own code,
     * on purpose.
     */
    return {
      ok: false,
      missing: ['trust (no TransferTrustPolicy was supplied, so no template can be trusted)'],
    };
  }

  const tx = transactionOf(rawResponse);
  const createdEvents = eventsOf(rawResponse)
    .map((e) => asObject(e.CreatedEvent) as RawishEvent)
    .filter((e) => Object.keys(e).length > 0)
    .filter((e) => identityMatches(e.templateId, trust.offerTemplates));

  /*
   * TWO TRANSFERS ARE TWO, AND ONE EVENT SEEN TWICE IS ONE (A04).
   *
   * This was `.find()`, so an update carrying two 50-unit transfers for the
   * same request produced a single record of 50 and dropped the other half
   * without a word. A single-record API cannot answer for two transfers, so it
   * refuses and says why. Distinct CONTRACT ids are distinct transfers;
   * the same contract reported twice in one update is one transfer, and that
   * is not an ambiguity.
   */
  const byContract = new Map<string, RawishEvent>();
  for (const event of createdEvents) {
    const id = typeof event.contractId === 'string' ? event.contractId : '';
    if (!byContract.has(id)) byContract.set(id, event);
  }
  if (byContract.size > 1) {
    return {
      ok: false,
      missing: [
        `contractId (the update carries more than one trusted transfer: ${[...byContract.keys()]
          .sort()
          .join(', ')}; a single-record adapter cannot say which is the payment)`,
      ],
    };
  }

  const created = [...byContract.values()][0];
  const transfer = asObject(asObject(created?.createArgument).transfer) as NonNullable<
    NonNullable<RawishEvent['createArgument']>['transfer']
  >;
  const meta = asObject(asObject(transfer.meta).values);
  const instrumentRaw = asObject(transfer.instrumentId);

  /** A required string field: present, a string, and not blank (A11). */
  const stated = (value: unknown): string | undefined =>
    typeof value === 'string' && value.trim() !== '' ? value : undefined;

  const candidate: Partial<ObservationRecord> = {
    observationId: stated(input.observationId),
    lifecycle: 'offered',
    updateId: stated(tx.updateId),
    contractId: stated(created?.contractId),
    offeredAt: stated(tx.effectiveAt),
    digest: stated(meta[input.metadataKeys.digest]),
    profile: stated(meta[input.metadataKeys.profile]),
    /*
     * NESTED REQUIRED FIELDS ARE REQUIRED (A11). `{admin: '', id: ''}` used to
     * satisfy "instrument is present" because the OBJECT was there. The field
     * existing is not the same as the identity being stated, and a record whose
     * instrument names nothing cannot be reconciled against anything.
     */
    instrument:
      stated(instrumentRaw.admin) !== undefined && stated(instrumentRaw.id) !== undefined
        ? { admin: instrumentRaw.admin as string, id: instrumentRaw.id as string }
        : undefined,
    amount: stated(transfer.amount),
    receiver: stated(transfer.receiver),
    sourceHash: hashSource(rawResponse),
    source: input.source ?? 'update-stream',
    observedAt: stated(input.observedAt),
  };

  const missing: string[] = REQUIRED_OBSERVATION_FIELDS.filter(
    (f) => candidate[f] === undefined || candidate[f] === '',
  );
  if (candidate.instrument === undefined) {
    missing.push('instrument (admin and id must both be stated and non-blank)');
  }
  /*
   * PRESENT BUT UNUSABLE IS REFUSED HERE TOO, WITH THE FIELD NAMED (N01, N03).
   * A record is the durable form of evidence; storing one whose time cannot be
   * parsed or whose amount cannot be summed stores a false sense of evidence,
   * which is the same reason this function refuses partial records.
   */
  if (
    candidate.offeredAt !== undefined &&
    parseRfc3339DateTime(candidate.offeredAt) === undefined
  ) {
    missing.push('offeredAt (present but not an RFC 3339 date-time)');
  }
  if (
    candidate.observedAt !== undefined &&
    parseRfc3339DateTime(candidate.observedAt) === undefined
  ) {
    missing.push('observedAt (present but not an RFC 3339 date-time)');
  }
  if (candidate.amount !== undefined && !/^\d+(\.\d+)?$/.test(candidate.amount)) {
    missing.push('amount (present but not an unsigned decimal)');
  }
  /* Provenance is an enum, and an unrecognised value is not provenance (A11). */
  if (!OBSERVATION_SOURCES.includes(candidate.source as ObservationSource)) {
    missing.push(`source (must be one of ${OBSERVATION_SOURCES.join(', ')})`);
  }
  if (missing.length > 0) return { ok: false, missing: [...missing] };
  return { ok: true, record: candidate as ObservationRecord };
}

/**
 * Resolve an offer with the update that ended it (A01).
 *
 * The offer record says a transfer was proposed. This says what happened to it,
 * and it is the only route to `lifecycle: 'settled'`. Three things must hold
 * together for that, none of which is implied by the others:
 *
 * 1. a **consuming** exercise on the offer's own contract, through an identity
 *    the deployment trusts;
 * 2. a choice the policy names as an **accept** — `Archive` consumes too, and a
 *    reject consumes as well;
 * 3. the result carrying the policy's **completed** tag and naming holdings
 *    that were **created in that same update**.
 *
 * Anything else resolves to `'rejected'`, `'withdrawn'` or `'unknown'`, and
 * none of those can be reconciled.
 */
export function resolveOffer(
  offer: ObservationRecord,
  rawResponse: unknown,
  input: RecordFromUpdateInput,
): ObservationResult {
  const trust = input.trust;
  if (trust === undefined) {
    return {
      ok: false,
      missing: ['trust (no TransferTrustPolicy was supplied, so no exercise can be trusted)'],
    };
  }
  if (offer.lifecycle !== 'offered') {
    return {
      ok: false,
      missing: [`lifecycle (already ${offer.lifecycle}, nothing left to resolve)`],
    };
  }

  const tx = transactionOf(rawResponse);
  const events = eventsOf(rawResponse);
  const createdHere = new Map<string, Record<string, unknown>>();
  for (const e of events) {
    const created = asObject(e.CreatedEvent);
    if (typeof created.contractId === 'string') createdHere.set(created.contractId, created);
  }

  const resolving = events
    .map((e) => asObject(e.ExercisedEvent))
    .filter((e) => e.contractId === offer.contractId)
    .filter((e) => e.consuming === true)
    .filter((e) => identityMatches(e.templateId, trust.offerTemplates))
    .filter(
      (e) => e.interfaceId === undefined || identityMatches(e.interfaceId, trust.offerInterfaces),
    );

  if (resolving.length === 0) {
    return {
      ok: false,
      missing: [
        `contractId (this update consumes no trusted transfer contract ${offer.contractId})`,
      ],
    };
  }
  if (resolving.length > 1) {
    return {
      ok: false,
      missing: [`contractId (the update consumes ${offer.contractId} more than once)`],
    };
  }

  const exercise = resolving[0]!;
  const choice = typeof exercise.choice === 'string' ? exercise.choice : '';
  const resolvedAt = typeof tx.effectiveAt === 'string' ? tx.effectiveAt : undefined;
  const resolvingUpdateId = typeof tx.updateId === 'string' ? tx.updateId : undefined;

  /*
   * THE EVENT THAT ENDED THE OFFER IS PART OF THE RECORD (R03).
   *
   * A settled record used to keep the OFFER's `sourceHash` and nothing about
   * the acceptance's source, and a terminal record kept neither the update id
   * nor the time nor the choice. So a record whose lifecycle had changed could
   * not say, on its own after the source history was pruned, which event
   * changed it. `resolution` is that, on every outcome including `unknown`.
   */
  const resolution: ResolutionProof | undefined =
    resolvingUpdateId === undefined || resolvedAt === undefined
      ? undefined
      : {
          updateId: resolvingUpdateId,
          contractId: offer.contractId,
          choice,
          effectiveAt: resolvedAt,
          sourceHash: hashSource(rawResponse),
        };
  if (resolution === undefined) {
    return {
      ok: false,
      missing: [
        'updateId, effectiveAt (the resolving update states neither, so it proves nothing)',
      ],
    };
  }

  const terminal = (lifecycle: ObservationLifecycle): ObservationResult => ({
    ok: true,
    record: {
      ...offer,
      observationId: input.observationId,
      lifecycle,
      observedAt: input.observedAt,
      resolution,
    },
  });
  if (trust.choices.reject.includes(choice)) return terminal('rejected');
  if (trust.choices.withdraw.includes(choice)) return terminal('withdrawn');
  if (!trust.choices.accept.includes(choice)) return terminal('unknown');

  const output = asObject(asObject(exercise.exerciseResult).output);
  const resultTag = typeof output.tag === 'string' ? output.tag : '';
  if (resultTag !== trust.completedResultTag || parseRfc3339DateTime(resolvedAt) === undefined) {
    // The accept choice was exercised and the result does not say it completed.
    return terminal('unknown');
  }

  /*
   * EVERY NAMED HOLDING IS RESOLVED, AND WHAT IT SAYS IS READ (R02).
   *
   * This filtered `receiverHoldingCids` down to the ids it could find and
   * settled on whatever was left, so an acceptance naming two holdings and
   * creating one settled, a credited contract with no payload at all settled,
   * and a holding created for SOMEBODY ELSE settled. Membership of a contract
   * id in a list is not evidence that value reached the payee.
   *
   * The token standard's own `Holding` view is where that evidence lives:
   * `{owner, instrumentId, amount, lock}`, the same shape for every registry.
   * A registry's private `createArgument` is not — Amulet states its amount as
   * `{initialAmount, createdAt, ratePerRound}`, which is one token's shape and
   * not a contract this library can read for all of them.
   *
   * So: every named id must be created in this update, carry a view for an
   * interface the policy trusts, and that view must have succeeded. Any of
   * those missing is incomplete evidence, and incomplete evidence is not a
   * settlement.
   */
  const named = asObject(output.value).receiverHoldingCids;
  const namedIds = Array.isArray(named) ? named : [];
  if (namedIds.length === 0 || !namedIds.every((id): id is string => typeof id === 'string')) {
    return terminal('unknown');
  }
  /*
   * ONE HOLDING IS ONE CREDIT (R04).
   *
   * The loop below resolves every named id, and nothing said the ids had to be
   * distinct: a result naming the same contract twice resolved it twice and
   * summed its amount twice. A single 0.75 credit against a request for 1.50
   * totalled 1.50 and reconciled `exact`, `eligible-for-closure`.
   *
   * Refused rather than de-duplicated. A result that names one credited holding
   * twice contradicts itself, and quietly collapsing the repeat would make
   * incoherent evidence look coherent — which is the same mistake as the
   * filtering this function used to do.
   */
  const repeated = namedIds.find((id, index) => namedIds.indexOf(id) !== index);
  if (repeated !== undefined) {
    return {
      ok: false,
      missing: [
        `receiverHoldingCids (${repeated} is named more than once, so the result contradicts ` +
          'itself about what was credited)',
      ],
    };
  }
  if (trust.holdingInterfaces.length === 0) {
    return {
      ok: false,
      missing: [
        'trust.holdingInterfaces (no holding interface is trusted, so a credited value cannot be read)',
      ],
    };
  }

  const credits: CreditedHolding[] = [];
  for (const id of namedIds) {
    const created = createdHere.get(id);
    if (created === undefined) {
      return {
        ok: false,
        missing: [`receiverHoldingCids (${id} is named as credited and is not created here)`],
      };
    }
    const views = Array.isArray(created.interfaceViews) ? created.interfaceViews : [];
    const view = views
      .map(asObject)
      .find((v) => identityMatches(v.interfaceId, trust.holdingInterfaces));
    if (view === undefined) {
      return {
        ok: false,
        missing: [
          `receiverHoldingCids (${id} carries no trusted holding interface view; ` +
            'the Ledger API returns one only when the query asks for the interface)',
        ],
      };
    }
    if (Number(asObject(view.viewStatus).code ?? 0) !== 0) {
      return {
        ok: false,
        missing: [`receiverHoldingCids (${id}'s holding view did not compute)`],
      };
    }
    const value = asObject(view.viewValue);
    const instrumentRaw = asObject(value.instrumentId);
    const owner = typeof value.owner === 'string' ? value.owner : undefined;
    const amount = typeof value.amount === 'string' ? value.amount : undefined;
    if (
      owner === undefined ||
      amount === undefined ||
      typeof instrumentRaw.admin !== 'string' ||
      typeof instrumentRaw.id !== 'string'
    ) {
      return {
        ok: false,
        missing: [
          `receiverHoldingCids (${id}'s holding view states no owner, instrument or amount)`,
        ],
      };
    }
    /*
     * An acceptance of THIS offer that credits somebody else, or a different
     * instrument, is not a coherent resolution of it. That is a different
     * question from whether the amount matches, which is reconciliation's to
     * answer, so the value is recorded and judged rather than refused.
     */
    if (owner !== offer.receiver) {
      return {
        ok: false,
        missing: [
          `receiverHoldingCids (${id} was credited to ${JSON.stringify(owner)}, ` +
            `not to this offer's receiver ${JSON.stringify(offer.receiver)})`,
        ],
      };
    }
    if (
      instrumentRaw.admin !== offer.instrument.admin ||
      instrumentRaw.id !== offer.instrument.id
    ) {
      return {
        ok: false,
        missing: [
          `receiverHoldingCids (${id} credited ${instrumentRaw.admin}/${instrumentRaw.id}, ` +
            `not the offered ${offer.instrument.admin}/${offer.instrument.id})`,
        ],
      };
    }
    if (!isUnsignedDecimal(amount)) {
      return {
        ok: false,
        missing: [`receiverHoldingCids (${id} states the amount ${JSON.stringify(amount)})`],
      };
    }
    credits.push({
      contractId: id,
      owner,
      instrument: { admin: instrumentRaw.admin, id: instrumentRaw.id },
      amount,
    });
  }

  return {
    ok: true,
    record: {
      ...offer,
      observationId: input.observationId,
      observedAt: input.observedAt,
      lifecycle: 'settled',
      effectiveAt: resolvedAt,
      /*
       * WHAT ARRIVED, NOT WHAT WAS ASKED FOR. The amount on a settled record is
       * the sum of the holdings the ledger says were credited. It was the
       * offer's amount, copied across, which is the request restated rather
       * than evidence. Reconciliation compares this against the request and
       * decides exact, partial or overpaid; that is its job and not this one's.
       */
      amount: credits.reduce((sum, c) => addDecimal(sum, c.amount), '0'),
      resolution,
      settlement: {
        updateId: resolution.updateId,
        choice,
        resultTag,
        creditedHoldingIds: credits.map((c) => c.contractId),
        credited: credits,
      },
    },
  };
}

/**
 * Rebuild a record written before 0.4.0, against the evidence that resolved it
 * (R01).
 *
 * A pre-0.4 `ObservationRecord` states no `lifecycle`, so nothing in it says
 * whether the transfer it describes completed. Reading that absence as
 * `'settled'` is how a persisted record of a transfer the recipient had
 * **rejected on a real ledger** reconciled to `eligible-for-closure` again on
 * reload. Absence now means `'unknown'`, and this is the way back:
 *
 * - with the offer update alone, the result is an `'offered'` record —
 *   correlation evidence, which closes nothing;
 * - with the update that resolved it, the result is whatever that update
 *   proves, through the same `resolveOffer` a fresh observation goes through.
 *
 * The legacy record is not trusted for anything the updates can state; it is
 * **cross-checked** against them, and a disagreement is a refusal naming the
 * field. Its purpose here is to catch a record being migrated against the wrong
 * transfer.
 *
 * There is no bulk migration, and adding `lifecycle: 'settled'` to old records
 * is not one: it asserts exactly the thing that was never established.
 */
export function migrateLegacyRecord(
  legacy: unknown,
  updates: { offer: unknown; resolution?: unknown },
  input: RecordFromUpdateInput,
): ObservationResult {
  const old = asObject(legacy);
  const rebuilt = recordFromUpdate(updates.offer, input);
  if (!rebuilt.ok) {
    return { ok: false, missing: rebuilt.missing.map((m) => `offer update: ${m}`) };
  }

  const disagreements: string[] = [];
  const same = (field: string, was: unknown, now: unknown): void => {
    if (was === undefined) return; // the old record did not carry it
    if (JSON.stringify(was) !== JSON.stringify(now)) {
      disagreements.push(
        `${field} (the stored record says ${JSON.stringify(was)}, the offer update says ${JSON.stringify(now)})`,
      );
    }
  };
  same('updateId', old.updateId, rebuilt.record.updateId);
  same('digest', old.digest, rebuilt.record.digest);
  same('instrument', old.instrument, rebuilt.record.instrument);
  same('receiver', old.receiver, rebuilt.record.receiver);
  same('sourceHash', old.sourceHash, rebuilt.record.sourceHash);
  if (disagreements.length > 0) {
    return { ok: false, missing: disagreements };
  }

  if (updates.resolution === undefined) return rebuilt;
  return resolveOffer(rebuilt.record, updates.resolution, input);
}

/**
 * Narrow a SETTLED {@link ObservationRecord} to the shape reconciliation consumes.
 *
 * Refuses anything else (A01). This function is where the review's rejected
 * payment became closable: it took the record built from an offer's creation
 * and produced a settlement observation from it, complete with the offer's
 * timestamp as the settlement time. An offer, a rejection, a withdrawal and an
 * unknown outcome are all correlation evidence and none of them is a payment.
 *
 * Throwing rather than returning a result is deliberate: there is no honest
 * value to return, and a caller who persisted an offer record and reloaded it
 * after a restart must not be able to ignore the difference.
 *
 * @throws {@link PayvolError} `MALFORMED` naming the lifecycle it was given.
 */
export function toSettlementObservation(record: ObservationRecord): SettlementObservation {
  if (record.lifecycle !== 'settled') {
    throw new PayvolError(
      'MALFORMED',
      `observation ${JSON.stringify(record.observationId)} is ${record.lifecycle}, not settled; ` +
        'only a transfer shown to have completed is evidence of a payment',
    );
  }
  return {
    observationId: record.observationId,
    lifecycle: 'settled',
    updateId: record.updateId,
    digest: record.digest,
    profile: record.profile,
    instrument: record.instrument,
    amount: record.amount,
    receiver: record.receiver,
    effectiveAt: record.effectiveAt,
    observedAt: record.observedAt,
  };
}

/**
 * Could the adapter have seen a settlement due by `deadline`?
 *
 * `false` means the window does not cover the period, so an absence of
 * observations proves nothing. This is what separates "nothing was paid" from
 * "I could not have looked" (ADR-0048).
 */
export function windowCovers(window: ObservationWindow | undefined, deadline: string): boolean {
  if (window === undefined) return false;
  const at = Date.parse(deadline);
  if (Number.isNaN(at)) return false;

  /*
   * A BOUND THAT WAS GIVEN AND CANNOT BE READ IS NOT AN ABSENT BOUND (F12).
   *
   * Each bound used to be compared only when it parsed, so `{from: 'invalid',
   * to: 'invalid'}` skipped both comparisons and fell through to `true`: a
   * window whose dates are gibberish claimed to cover everything. That is the
   * strongest possible answer from the weakest possible evidence, and it is the
   * direction that loses `missing-evidence` on an empty observation set.
   *
   * An unreadable bound now means the window cannot be trusted at all.
   */
  const bound = (value: string | undefined): number | undefined | null => {
    if (value === undefined) return undefined; // genuinely unbounded
    const ms = Date.parse(value);
    return Number.isNaN(ms) ? null : ms; // null: given, unreadable
  };
  const pruned = bound(window.prunedBefore);
  const from = bound(window.from);
  const to = bound(window.to);
  if (pruned === null || from === null || to === null) return false;

  // A window that ends before it starts describes no period at all.
  if (from !== undefined && to !== undefined && from > to) return false;

  if (pruned !== undefined && at < pruned) return false;
  if (from !== undefined && at < from) return false;
  if (to !== undefined && at > to) return false;
  return true;
}
