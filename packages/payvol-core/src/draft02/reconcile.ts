/**
 * **DRAFT** reconciliation model for profile `0.2-draft` (ADR-0047).
 *
 * A library, not a service. It computes a **record** and stops. It never closes
 * an invoice, never marks anything paid, and has no side effects — deciding to
 * close is a business action with consequences this module cannot see.
 *
 * Three properties shape the design:
 *
 * 1. **Statuses are orthogonal and are never collapsed into one enum.** A
 *    payment can be the right amount, on time, in the right instrument, to the
 *    wrong account. One enum forces that into a single word and loses the reason.
 *    Five axes are reported independently, always all five.
 * 2. **"Late" is computed only from an effective settlement time.** Never from
 *    when an adapter happened to observe the event. An adapter that was offline
 *    for a day would otherwise turn every payment in that day into a late one.
 *    Where no effective time exists, the timing status is `'unknown'` — which is
 *    an answer, not a failure.
 * 3. **Different instruments never auto-sum.** Adding 100 USDC to 50 CC requires
 *    a conversion result someone accepted; inventing one inside a reconciliation
 *    library would fabricate a number that looks authoritative.
 *
 * Records are append-only: a new record supersedes an earlier one by id rather
 * than mutating it, so the history of what was believed and when stays readable.
 *
 * @packageDocumentation
 */

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';

import { parseRfc3339DateTime } from '../rfc3339';
import { addDecimal } from './decimal';
import { PayvolError } from '../types';
import type { InstrumentId, PayvolPayload } from './types';
import type { ObservationLifecycle, ObservationWindow } from './observe';
import { windowCovers } from './observe';

/** Did the right value arrive? */
export type AmountStatus = 'exact' | 'partial' | 'overpaid' | 'unknown';
/** Did it arrive in time? Derived only from an effective settlement time. */
export type TimingStatus = 'on-time' | 'late' | 'unknown';
/** Did it arrive in the instrument that was asked for? */
export type InstrumentStatus = 'match' | 'mismatch' | 'unknown';
/** Did it arrive at the account that was asked for? */
export type ReceiverStatus = 'match' | 'mismatch' | 'unknown';
/** Does the settlement satisfy the request's own rules? */
export type PolicyStatus = 'satisfied' | 'violated' | 'unknown';

/**
 * The five axes, always all present.
 *
 * Reported as a record rather than a single enum so that no axis can be silently
 * dropped: a caller that only reads `amount` still sees that `receiver` exists.
 */
export interface ReconciliationStatus {
  amount: AmountStatus;
  timing: TimingStatus;
  instrument: InstrumentStatus;
  receiver: ReceiverStatus;
  policy: PolicyStatus;
}

/**
 * Conditions that need a human, or more evidence, before anyone acts.
 *
 * Flags are orthogonal to statuses: a flag says something is wrong with the
 * *evidence*, where a status says something about the *payment*.
 */
export type ReconciliationFlag =
  /** Two or more observations could be the same payment seen twice. */
  | 'duplicate-candidate'
  /** An observation carried metadata that could not be read. */
  | 'malformed-metadata'
  /** An observation stated a negative settlement amount, which no transfer produces. */
  | 'negative-amount'
  /** Observations disagree about which request they settle. */
  | 'conflicting-digest'
  /** Nothing was observed, or an axis could not be evaluated for lack of data. */
  | 'missing-evidence'
  /** Observations claim different profile versions for the same request. */
  | 'conflicting-request-version';

/**
 * How close this is to being closable. The library produces readiness and stops;
 * closing is the caller's decision and the caller's responsibility.
 */
export type ClosureReadiness = 'eligible-for-closure' | 'requires-review' | 'not-satisfied';

/**
 * One settlement an adapter saw.
 *
 * `observationId` and `updateId` are deliberately separate fields. The update id
 * is the ledger's identity for the transaction; the observation id is the
 * adapter's identity for *having seen it*. The same update observed twice is two
 * observations of one settlement, and collapsing the two ideas is how a replay
 * becomes a double credit.
 */
export interface SettlementObservation {
  /** The adapter's identity for this observation. Never the update id. */
  observationId: string;
  /**
   * What this observation is evidence OF (A01).
   *
   * Only `'settled'` feeds the axes. An offer, a rejection, a withdrawal and an
   * unknown outcome are correlation evidence: they are recorded, they flag
   * `missing-evidence`, and they cannot reach `eligible-for-closure`. The
   * review demonstrated why on a real ledger — a transfer the recipient had
   * **rejected** reconciled to `eligible-for-closure` with no flags.
   *
   * Required, and **absence is `'unknown'`**, not `'settled'` (R01). A record
   * written before 0.4.0 has no `lifecycle`, and reading its absence as a
   * settlement is exactly how a persisted offer that the ledger had rejected
   * reconciled to `eligible-for-closure` again after a reload. Migrate such a
   * record with `migrateLegacyRecord`, which requires the update that resolved
   * the offer; a caller who verified settlement by other means states
   * `'settled'` deliberately.
   */
  lifecycle: ObservationLifecycle;
  /** The ledger's identity for the transaction, when known. */
  updateId?: string;
  /** Request digest read from settlement metadata. */
  digest?: string;
  /** Profile identifier read from settlement metadata. */
  profile?: string;
  instrument?: InstrumentId;
  /** Decimal string, as read from the ledger. */
  amount?: string;
  /** The account that was credited. */
  receiver?: string;
  /**
   * The effective settlement time (RFC 3339). **The only** basis for lateness.
   * Absent means lateness is unknown, not that the payment was on time.
   */
  effectiveAt?: string;
  /**
   * When the adapter observed the event. Recorded for provenance and
   * deliberately **never** used to compute lateness.
   */
  observedAt?: string;
  /** The adapter could not parse this observation's metadata. */
  malformedMetadata?: boolean;
}

/**
 * One accepted conversion: an instrument, and its rate to the requested one.
 *
 * Named structurally rather than by a joined string key (A07). `rate` is a
 * decimal string; a value that is not one is treated as no accepted conversion
 * at all, which is the difference between "we converted" and "we ignored it".
 */
export interface AcceptedConversion {
  instrument: InstrumentId;
  /** Decimal string: how much of the requested instrument one unit is worth. */
  rate: string;
}

/** Rules that come from the agreement, not from the artifact's bytes. */
export interface ReconciliationPolicy {
  /**
   * `false` means a total short of the requested amount does not satisfy the
   * request; multiple payments that together reach it do. A single-payment
   * constraint is a separate requirement not expressed by this field, reserved
   * for the M1 Requirement vocabulary (ADR-0108, audit F09).
   */
  allowPartial: boolean;
  /**
   * Accepted conversion results: for each instrument, the rate to the requested
   * one. Only instruments listed here may be summed with the requested
   * instrument. Absent means no conversion was accepted, the safe default.
   *
   * A LIST OF PAIRS, NOT A KEYED TABLE (A07). This was
   * `Record<"<admin>/<id>", string>`, and that key could not tell
   * `{admin:'registry/asset', id:'USD'}` from
   * `{admin:'registry', id:'asset/USD'}`. A rate declared for one would have
   * been found for the other. There is no string join of two opaque strings
   * that is safe here, so the instrument is named structurally, the same way it
   * is named everywhere else in the profile.
   */
  acceptedConversions?: readonly AcceptedConversion[];
  /**
   * Evidence that the request's own requirements were met, by requirement id.
   * Absent evidence yields `policy: 'unknown'`, never `'satisfied'`.
   */
  policyEvidence?: Record<string, boolean>;
  /**
   * What the observing adapter can honestly say it covered (ADR-0048).
   *
   * This describes the *evidence*, not the agreement, and is carried here only
   * to keep {@link reconcile}'s signature small. Without it, an empty
   * observation set is ambiguous: it could mean nothing was paid, or that the
   * adapter started after the relevant updates were pruned. Those mean opposite
   * things to an operator, so absent a window the library assumes the weaker
   * claim and flags `missing-evidence`.
   */
  evidenceWindow?: ObservationWindow;
}

/** The output. Deterministic: same input, same record, every run. */
export interface ReconciliationRecord {
  /** Content-derived, so an identical input always produces an identical id. */
  recordId: string;
  requestDigest: string;
  status: ReconciliationStatus;
  /** Sorted, so the record is stable regardless of the order problems were found. */
  flags: ReconciliationFlag[];
  /**
   * Observations that failed intake validation, as `"<observationId>: <field> <why>"`.
   * Present only when non-empty, so records over clean input keep the identical
   * body, and therefore the identical `recordId`, they had before this field
   * existed (audit N01, N02, N03).
   */
  malformed?: string[];
  closureReadiness: ClosureReadiness;
  /** Sum of same-instrument observations, or `null` when summing is refused. */
  aggregate: { instrument: InstrumentId; total: string; observationCount: number } | null;
  /** Observation ids considered, sorted. */
  observations: string[];
  /** The record this one replaces, or `null` for the first in a chain. */
  supersedes: string | null;
}

/**
 * A collision-free comparable key for an instrument (A07).
 *
 * This was `` `${admin}/${id}` ``, and `/` occurs inside both fields it
 * separated: `{admin:'registry/asset', id:'USD'}` and
 * `{admin:'registry', id:'asset/USD'}` produced the same key, so a request for
 * one reconciled as `instrument: 'match'` against a settlement in the other and
 * reached `eligible-for-closure`.
 *
 * A JSON array has no separator that can appear unescaped inside a member, so
 * the encoding is injective for every pair of strings. The party ids Canton
 * actually issues do not contain `/`, which is why this had not bitten — but a
 * comparison that is correct only for the identifiers seen so far is not a
 * comparison, and the field is an opaque string in this profile.
 */
function instrumentKey(i: InstrumentId): string {
  return JSON.stringify([i.admin, i.id]);
}

/**
 * Does the evidence table STATE something about this requirement (A02)?
 *
 * `evidence[id]` alone reads the prototype chain. A requirement whose id is
 * `toString` found `Object.prototype.toString` in an EMPTY table: not
 * `undefined`, and truthy, so the requirement read `satisfied` and the record
 * reached `eligible-for-closure` — an independent approval nobody had given.
 * `constructor`, `__proto__` and `hasOwnProperty` did the same, and the fix is
 * not a list of those names: `Object.prototype` is the boundary, so the lookup
 * has to be an own-property lookup.
 *
 * The type has always been `Record<string, boolean>`. This enforces it rather
 * than narrowing it: a value that is not a boolean is not a statement about the
 * requirement, so it reads `unknown` — never `violated`, which would assert the
 * requirement was checked and failed. Satisfaction needs a literal `true`.
 */
function evidenceIsStated(
  evidence: Record<string, boolean> | undefined,
  id: string,
): evidence is Record<string, boolean> {
  return evidence !== undefined && Object.hasOwn(evidence, id) && typeof evidence[id] === 'boolean';
}

/**
 * Fixed-point decimal addition over strings.
 *
 * Not floating point: `0.1 + 0.2 !== 0.3` in binary floating point, and a
 * reconciliation library that is a cent out is worse than one that refuses to
 * answer. Scales both operands to a common integer scale using BigInt.
 */

/**
 * Does this string denote an UNSIGNED decimal we may compute with?
 *
 * Unsigned on purpose (audit N03). This accepted a leading `-`, and `'-0.5'`
 * then reached `addDecimal`, whose scaling produced `BigInt('-' )` and threw
 * `SyntaxError: Cannot convert - to a BigInt` from inside the matcher. No
 * settlement moves a negative amount, and a rate that is negative is not a
 * conversion; both are refused at intake with a named flag rather than
 * computed with.
 */
function isDecimal(s: unknown): s is string {
  return typeof s === 'string' && /^\d+(\.\d+)?$/.test(s);
}

/**
 * Fixed-point decimal multiplication over strings.
 *
 * Exists because {@link ReconciliationPolicy.acceptedConversions} documents its
 * values as "the rate to the requested instrument" and nothing multiplied by
 * them. Membership was checked and the rate discarded, so a 50 USD observation
 * at rate 2 totalled 50 (F08). Scales both operands to integers with BigInt so
 * a rate of `0.5` is exact rather than nearly right.
 */
function mulDecimal(a: string, b: string): string {
  const split = (s: string): [bigint, number] => {
    const i = s.indexOf('.');
    const int = i === -1 ? s : s.slice(0, i);
    const frac = i === -1 ? '' : s.slice(i + 1);
    return [BigInt(int + frac), frac.length];
  };
  const [an, ascale] = split(a);
  const [bn, bscale] = split(b);
  const scale = ascale + bscale;
  const product = an * bn;
  if (scale === 0) return product.toString();
  const sign = product < 0n ? '-' : '';
  const digits = (product < 0n ? -product : product).toString().padStart(scale + 1, '0');
  return `${sign}${digits.slice(0, digits.length - scale)}.${digits.slice(digits.length - scale)}`;
}

/** Compare two decimal strings without going through a float. */
function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const norm = (s: string) => {
    const [i, f = ''] = s.split('.');
    return [BigInt(i ?? '0'), f] as const;
  };
  const [ai, af] = norm(a);
  const [bi, bf] = norm(b);
  if (ai !== bi) return ai < bi ? -1 : 1;
  const width = Math.max(af.length, bf.length);
  const an = BigInt(af.padEnd(width, '0') || '0');
  const bn = BigInt(bf.padEnd(width, '0') || '0');
  if (an === bn) return 0;
  return an < bn ? -1 : 1;
}

/**
 * A deadline, and what "after" means for it.
 *
 * THE TWO ARE DIFFERENT KINDS OF THING (A08). `expiry` is an INSTANT, and
 * settling exactly at it has always counted as on time — `late` needs
 * `effectiveAt > expiry`. `dueDate` is a DAY, and a day ends when the next one
 * begins, so its bound is the start of the following day and `late` needs
 * `effectiveAt >= that`.
 *
 * They were both squeezed into one number and one `>` comparison, with the due
 * date approximated as `23:59:59Z`. A payment at `23:59:59.500Z` on the due
 * date was therefore `late` and its record went to `requires-review`: the last
 * 999 milliseconds of the day were outside the day. Making the comparison
 * `>=` for both would have moved `expiry`'s boundary instead, so the kind
 * travels with the number.
 */
interface Deadline {
  /** The instant to compare against. */
  ms: number;
  /** `'after'`: late strictly past `ms`. `'atOrAfter'`: `ms` is already late. */
  lateWhen: 'after' | 'atOrAfter';
}

/**
 * The deadline a settlement is late against, or `undefined` if none is stated.
 *
 * A `dueDate` is a full-date with no zone (RFC 3339 §5.6 defines the format,
 * not the day's end), so the day is read as UTC — the same reading the rest of
 * this module gives an unzoned date, and the one the profile documents. A
 * business day in a payee's own zone is a different question and needs a field
 * that carries the zone, which this profile does not have.
 */
function deadlineOf(payload: PayvolPayload): Deadline | undefined {
  // `dueDate` is the settle-by date; `expiry` bounds the request's validity. The
  // due date is the commercial deadline, so it wins when both are present.
  if (payload.dueDate !== undefined) {
    const startOfDay = Date.parse(`${payload.dueDate}T00:00:00Z`);
    if (!Number.isNaN(startOfDay)) {
      return { ms: startOfDay + 86_400_000, lateWhen: 'atOrAfter' };
    }
  }
  if (payload.expiry !== undefined) {
    const ms = Date.parse(payload.expiry);
    if (!Number.isNaN(ms)) return { ms, lateWhen: 'after' };
  }
  return undefined;
}

/** Is this settlement time past the deadline, under the deadline's own rule? */
function isLate(effectiveAt: number, deadline: Deadline): boolean {
  return deadline.lateWhen === 'after' ? effectiveAt > deadline.ms : effectiveAt >= deadline.ms;
}

/**
 * Reconcile a request against what was observed.
 *
 * Pure, and total **over its observations**: whatever adapters hand it —
 * absent, null, wrong-typed, unparseable, negative, or an offer rather than a
 * settlement — it returns a record, and every axis it cannot decide it reports
 * as `'unknown'` rather than guessing. The same holds for its `policy`: an
 * `acceptedConversions` it cannot read is recorded as malformed and treated as
 * no accepted conversion.
 *
 * It **does** throw on its own arguments (A12): a missing `payload`, a
 * `requestDigest` that is not a non-empty string, or `observations` that is not
 * an array is the caller's programming error rather than untrusted ledger data,
 * and returning a record for it would report a reconciliation nobody asked
 * for. `PayvolError` with `MALFORMED`, naming the argument.
 *
 * @param payload - the request being settled.
 * @param requestDigest - its digest, as written to settlement metadata.
 * @param observations - what adapters saw. May be empty.
 * @param policy - rules from the agreement.
 * @param previous - the record this one supersedes, if any.
 */
export function reconcile(
  payload: PayvolPayload,
  requestDigest: string,
  observations: readonly SettlementObservation[],
  policy: ReconciliationPolicy,
  previous?: ReconciliationRecord,
): ReconciliationRecord {
  /*
   * REFUSE BY NAME, NOT BY TYPEERROR. Called with nothing, this used to throw
   * `TypeError: Cannot read properties of undefined (reading 'filter')` from
   * deep inside the matcher. Every other refusal in this library names its
   * rule, and a raw internal error is the one shape a caller cannot handle:
   * it says where the code broke rather than what the caller got wrong.
   *
   * The arguments are all required, so this is a programming error rather than
   * untrusted input, and it throws rather than returning a record. What changes
   * is that it throws something a caller can read.
   */
  if (payload === undefined || payload === null) {
    throw new PayvolError('MALFORMED', 'reconcile requires a payload as its first argument');
  }
  if (typeof requestDigest !== 'string' || requestDigest.length === 0) {
    throw new PayvolError(
      'MALFORMED',
      'reconcile requires the request digest as its second argument',
    );
  }
  if (!Array.isArray(observations)) {
    throw new PayvolError(
      'MALFORMED',
      'reconcile requires an array of settlement observations as its third argument, ' +
        'which may be empty when nothing has been seen yet',
    );
  }
  if (policy === undefined || policy === null) {
    throw new PayvolError(
      'MALFORMED',
      'reconcile requires a reconciliation policy as its fourth argument',
    );
  }

  const flags = new Set<ReconciliationFlag>();

  /*
   * THE INTAKE BOUNDARY: EVERY FIELD IS VETTED FOR PRESENCE *AND* VALIDITY.
   *
   * The first review's fixes (F07, F11) checked the shapes those findings
   * showed: a field that was `undefined`, an amount of `'oops'`, a `null` in
   * the array. The second review's five findings are the same class through
   * different shapes: `effectiveAt: 'invalid'` sailing past the undefined-only
   * check and being filtered out by `Date.parse` so a valid sibling vouched
   * for it (N01); `instrument: null` disappearing without trace (N02);
   * `'-0.5'` passing the signed-decimal test and detonating inside `BigInt`
   * (N03). Checking instances is how that happened, so this is the class rule:
   *
   *   - `null` is `undefined`: both mean the evidence is absent, and absence
   *     is F07's territory (axis unknown, `missing-evidence`);
   *   - a field that is PRESENT and cannot be used — a non-string id, a
   *     malformed instrument, an unparseable time, a non-decimal or negative
   *     amount — marks the OBSERVATION malformed, with the field named, and
   *     the field is withdrawn so the axis it feeds degrades to unknown;
   *   - while anything in the set is malformed, `malformed-metadata` (and
   *     `negative-amount` where that is the reason) is flagged, and the
   *     readiness ladder below cannot reach `eligible-for-closure`.
   *
   * Arguments stay a thrown `PayvolError`: a missing parameter is the caller's
   * programming error, not untrusted ledger data.
   */
  const malformedEntries: string[] = [];
  const wellFormed: SettlementObservation[] = [];
  observations.forEach((raw, index) => {
    if (typeof raw !== 'object' || raw === null) {
      malformedEntries.push(`observation[${index}]: not an object`);
      return;
    }
    const o = { ...(raw as SettlementObservation) };
    const name =
      typeof o.observationId === 'string' && o.observationId !== ''
        ? o.observationId
        : `observation[${index}]`;
    /*
     * AN OBSERVATION WITHOUT AN IDENTITY IS NOT AN OBSERVATION (A05).
     *
     * `observationId` had a fallback to `observation[${index}]` for the
     * message, and nothing checked that the field itself was there: a record
     * with the id deleted still closed, and the output's `observations` list
     * carried `null` where its identity should have been. The id is the
     * adapter's identity for HAVING SEEN something, distinct from the ledger's
     * `updateId` for the transaction, and the record cannot say what it rests
     * on without it.
     */
    if (typeof o.observationId !== 'string' || o.observationId.trim() === '') {
      malformedEntries.push(`observation[${index}]: observationId is not a non-empty string`);
      return;
    }
    const withdraw = (field: keyof SettlementObservation, why: string): void => {
      malformedEntries.push(`${name}: ${String(field)} ${why}`);
      (o as Record<string, unknown>)[field as string] = undefined;
    };

    const judged = [
      'digest',
      'profile',
      'updateId',
      'instrument',
      'amount',
      'receiver',
      'effectiveAt',
    ] as const;
    for (const field of judged) {
      if (o[field] === null) (o as Record<string, unknown>)[field] = undefined;
    }
    for (const field of ['digest', 'profile', 'updateId', 'receiver'] as const) {
      if (o[field] !== undefined && (typeof o[field] !== 'string' || o[field] === '')) {
        withdraw(field, 'is not a non-empty string');
      }
    }
    if (o.instrument !== undefined) {
      const i = o.instrument as { admin?: unknown; id?: unknown };
      if (
        typeof o.instrument !== 'object' ||
        typeof i.admin !== 'string' ||
        i.admin === '' ||
        typeof i.id !== 'string' ||
        i.id === ''
      ) {
        withdraw('instrument', 'is not an { admin, id } pair of non-empty strings');
      }
    }
    if (o.amount !== undefined && !isDecimal(o.amount)) {
      if (typeof o.amount === 'string' && /^-/.test(o.amount)) {
        flags.add('negative-amount');
        withdraw('amount', 'is negative, which no settlement produces');
      } else {
        withdraw('amount', 'is not an unsigned decimal string');
      }
    }
    if (o.effectiveAt !== undefined && parseRfc3339DateTime(o.effectiveAt) === undefined) {
      withdraw('effectiveAt', 'is not an RFC 3339 date-time');
    }
    /*
     * ONLY A SETTLEMENT IS EVIDENCE OF A PAYMENT (A01).
     *
     * A transfer OFFER, a rejection and a withdrawal are all correlation
     * evidence: they say which request a transfer belongs to, and nothing about
     * whether value moved. The review proved the cost of conflating them on a
     * real ledger — a transfer the recipient rejected reconciled to
     * `eligible-for-closure` with no flags at all.
     *
     * AN OMITTED LIFECYCLE IS NOT A SETTLED ONE (R01).
     *
     * This read `o.lifecycle ?? 'settled'`, on the reasoning that a caller who
     * hand-builds a `SettlementObservation` is asserting a settlement by using
     * the type. The follow-up review took the reviewer's own **persisted
     * pre-0.4 record of a transfer the recipient had rejected on a real
     * ledger**, wrote it to JSON, read it back, and passed it here: the record
     * carries no `lifecycle`, so it defaulted to settled and reconciled to
     * `eligible-for-closure` with no flags. That is the finding A01 exists to
     * close, reached by the one route `toSettlementObservation` does not guard.
     *
     * Backwards compatibility was the wrong call and the closing criterion said
     * so in advance: *a persisted offer record reloaded must not produce
     * eligibility again*. So absence is `'unknown'`, which is what it means,
     * and a caller with pre-0.4 records migrates them with
     * `migrateLegacyRecord`, which needs the update that resolved the offer.
     */
    const lifecycle = o.lifecycle ?? 'unknown';
    if (lifecycle !== 'settled') {
      malformedEntries.push(
        o.lifecycle === undefined || o.lifecycle === null
          ? `${name}: lifecycle is not stated, so what this observation proves is unknown; ` +
              'a record written before 0.4.0 is migrated with migrateLegacyRecord'
          : `${name}: lifecycle is ${JSON.stringify(lifecycle)}, so it is correlation evidence ` +
              'and not evidence that a payment happened',
      );
      return;
    }
    wellFormed.push(o);
  });
  /*
   * TWO OBSERVATIONS CANNOT SHARE ONE IDENTITY (A05).
   *
   * Duplicate detection ran on `updateId`, which is the ledger's identity for a
   * transaction. Two records claiming the same `observationId` over different
   * updates were summed as two payments, and the record could not say which
   * distinct observations it rested on. That is a different question from
   * whether the same update was seen twice, and both are now asked.
   */
  const idCounts = new Map<string, number>();
  for (const o of wellFormed) {
    idCounts.set(o.observationId, (idCounts.get(o.observationId) ?? 0) + 1);
  }
  for (const [id, count] of [...idCounts].sort()) {
    if (count > 1) {
      malformedEntries.push(`${id}: observationId is used by ${count} observations`);
    }
  }
  if (malformedEntries.length > 0) flags.add('malformed-metadata');

  // Only observations that claim THIS request are evidence for it. Ones naming a
  // different digest are recorded as a conflict rather than silently dropped:
  // an adapter matching the wrong request is a fault worth surfacing.
  const mine = wellFormed.filter((o) => o.digest === requestDigest);
  const foreign = wellFormed.filter((o) => o.digest !== undefined && o.digest !== requestDigest);
  if (foreign.length > 0) flags.add('conflicting-digest');
  if (wellFormed.some((o) => o.digest === undefined || o.malformedMetadata === true)) {
    flags.add('malformed-metadata');
  }

  const profiles = new Set(mine.map((o) => o.profile).filter((p): p is string => p !== undefined));
  if (profiles.size > 1) flags.add('conflicting-request-version');
  /*
   * ONE OBSERVATION CAN DISAGREE WITH THE REQUEST TOO (F10).
   *
   * Only disagreement *between* observations was checked, so a single
   * observation claiming profile '0.1' against a '0.2-draft' payload passed
   * unremarked and reached `eligible-for-closure`. Two observations claiming
   * different profiles were caught; one claiming the wrong one was not. The
   * request's own version is the thing they should agree with.
   */
  if ([...profiles].some((p) => p !== payload.version)) {
    flags.add('conflicting-request-version');
  }

  /*
   * `updateId` AND `profile` ARE JUDGED FIELDS TOO. Neither feeds an axis, but
   * duplicate detection runs on update ids and version conflict on profiles, so
   * an observation missing either is evidence those checks could not cover.
   * Absence therefore flags `missing-evidence` like any other judged field:
   * without this, a payment with no update id was undeduplicatable and still
   * closable (the class the second review's property is about, N-series).
   */
  if (mine.length > 0 && mine.some((o) => o.updateId === undefined || o.profile === undefined)) {
    flags.add('missing-evidence');
  }

  // Two observations of the same ledger update are a duplicate candidate, not a
  // second payment. The library flags it; it never decides which one is real.
  const updateIds = mine.map((o) => o.updateId).filter((u): u is string => u !== undefined);
  if (new Set(updateIds).size !== updateIds.length) flags.add('duplicate-candidate');

  // "I looked and there was nothing" versus "I could not have looked" (ADR-0048).
  // Only the first is an unmatched request; the second is missing evidence, and
  // conflating them tells an operator a payment is absent when nobody checked.
  const deadline = deadlineOf(payload);
  const couldHaveObserved =
    deadline !== undefined &&
    windowCovers(policy.evidenceWindow, new Date(deadline.ms).toISOString());
  if (mine.length === 0 && !couldHaveObserved) flags.add('missing-evidence');

  /*
   * EVERY OBSERVATION CARRIES ITS OWN EVIDENCE, OR THE AXIS IS UNKNOWN (F07).
   *
   * Each axis below used to `.filter()` away the observations that omitted its
   * field and then judge the axis on the ones that remained. With two payments
   * of 50 against a request for 100, dropping the receiver from the second left
   * `receivers` holding one correct value, so the axis read `match` and the
   * whole record reached `eligible-for-closure`. The second payment's receiver
   * had never been proven; it had merely not been looked at.
   *
   * A missing field is not a neutral omission, it is absent evidence. So an
   * axis is only decidable when EVERY observation of this request carries the
   * field that axis is judged on, and otherwise degrades to `'unknown'` with
   * `missing-evidence`, which the readiness ladder already treats as at best
   * `requires-review`.
   */
  const anyMissing = (field: 'instrument' | 'amount' | 'receiver' | 'effectiveAt'): boolean =>
    mine.some((o) => o[field] === undefined);

  // --- instrument ----------------------------------------------------------
  const wanted = instrumentKey(payload.requestedReceive.instrument);
  const seenInstruments = new Set(
    mine.map((o) => (o.instrument ? instrumentKey(o.instrument) : undefined)).filter(Boolean),
  );
  let instrument: InstrumentStatus;
  if (mine.length === 0 || seenInstruments.size === 0) {
    instrument = 'unknown';
  } else if (anyMissing('instrument')) {
    // Some observation of this request never said what instrument it moved.
    instrument = 'unknown';
    flags.add('missing-evidence');
  } else if (seenInstruments.size === 1 && seenInstruments.has(wanted)) {
    instrument = 'match';
  } else {
    instrument = 'mismatch';
  }

  // --- amount, and the refusal to auto-sum --------------------------------
  /*
   * THE POLICY IS INTAKE TOO (ADR-0109, extended for A07).
   *
   * `acceptedConversions` became a list of pairs, and a caller still passing
   * the old keyed table would have crashed here on `.map`. `reconcile()` exists
   * to absorb evidence that is wrong in every way and answer anyway, and that
   * has to cover its own options: an unusable conversion list is recorded in
   * `malformed`, named, and treated as NO accepted conversion — the safe
   * default — rather than as a rate of 1 or a thrown error.
   */
  const conversions = new Map<string, string>();
  const rawConversions = policy.acceptedConversions;
  if (rawConversions !== undefined && !Array.isArray(rawConversions)) {
    malformedEntries.push(
      'policy: acceptedConversions is not a list of {instrument, rate} pairs; ' +
        'no conversion was accepted',
    );
  } else {
    (rawConversions ?? []).forEach((entry, index) => {
      const instrument = (entry as { instrument?: InstrumentId } | null)?.instrument;
      const rate = (entry as { rate?: unknown } | null)?.rate;
      if (
        typeof instrument?.admin !== 'string' ||
        typeof instrument.id !== 'string' ||
        !isDecimal(rate)
      ) {
        malformedEntries.push(
          `policy: acceptedConversions[${index}] is not a {instrument, rate} pair with a decimal rate`,
        );
        return;
      }
      conversions.set(instrumentKey(instrument), rate);
    });
  }
  /*
   * The rate to the requested instrument. The requested instrument itself is
   * `'1'`; anything else must be listed, and must be a decimal we can compute
   * with. A listed but unusable rate is refused rather than treated as 1, which
   * is the difference between "we converted" and "we ignored the conversion".
   */
  const rateFor = (key: string): string | undefined =>
    key === wanted ? '1' : conversions.get(key);

  const summable = mine.filter((o) => {
    if (!o.instrument || !isDecimal(o.amount)) return false;
    return rateFor(instrumentKey(o.instrument)) !== undefined;
  });
  const unsummable = mine.filter((o) => o.instrument && !summable.includes(o));

  let aggregate: ReconciliationRecord['aggregate'] = null;
  let amount: AmountStatus;
  if (anyMissing('amount') || anyMissing('instrument')) {
    // An observation with no amount, or none saying which instrument it was in,
    // cannot be summed and must not be quietly left out of the total (F07).
    amount = 'unknown';
    flags.add('missing-evidence');
  } else if (unsummable.length > 0) {
    // Different instruments, no accepted conversion: refuse to produce a total.
    // A number here would look authoritative and be invented.
    amount = 'unknown';
    flags.add('missing-evidence');
  } else if (summable.length === 0) {
    amount = 'unknown';
  } else {
    // F08: multiply by the accepted rate. `rateFor` returned non-undefined for
    // every member of `summable`, so the assertion below cannot fire.
    const total = summable.reduce((sum, o) => {
      const rate = rateFor(instrumentKey(o.instrument as InstrumentId)) as string;
      return addDecimal(sum, mulDecimal(o.amount as string, rate));
    }, '0');
    aggregate = {
      instrument: payload.requestedReceive.instrument,
      total,
      observationCount: summable.length,
    };
    const cmp = compareDecimal(total, payload.requestedReceive.amount);
    amount = cmp === 0 ? 'exact' : cmp < 0 ? 'partial' : 'overpaid';
  }

  // --- timing: effective settlement time only ------------------------------
  // The vet withdrew anything unparseable, so this maps clean values only;
  // the strict parser is used anyway so the two can never disagree (N01).
  const effectiveTimes = mine
    .map((o) => (o.effectiveAt === undefined ? undefined : parseRfc3339DateTime(o.effectiveAt)))
    .filter((n): n is number => n !== undefined);
  let timing: TimingStatus;
  if (deadline !== undefined && mine.length > 0 && anyMissing('effectiveAt')) {
    // One payment without a settlement time makes the whole settlement's timing
    // unproven; the ones that carry a time cannot vouch for it (F07).
    timing = 'unknown';
    flags.add('missing-evidence');
  } else if (deadline === undefined || effectiveTimes.length === 0) {
    // No effective time, or nothing to be late against. `observedAt` is NOT a
    // substitute: an adapter that was offline would make every payment late.
    timing = 'unknown';
    if (mine.length > 0 && effectiveTimes.length === 0) flags.add('missing-evidence');
  } else {
    // The settlement completes when its LAST part does.
    timing = isLate(Math.max(...effectiveTimes), deadline) ? 'late' : 'on-time';
  }

  // --- receiver ------------------------------------------------------------
  const wantedReceiver = payload.requestedReceive.destination.owner;
  const receivers = new Set(
    mine.map((o) => o.receiver).filter((r): r is string => r !== undefined),
  );
  let receiver: ReceiverStatus;
  if (receivers.size === 0) {
    receiver = 'unknown';
  } else if (anyMissing('receiver')) {
    // Some payment never named who it credited (F07).
    receiver = 'unknown';
    flags.add('missing-evidence');
  } else if (receivers.size === 1 && receivers.has(wantedReceiver)) {
    receiver = 'match';
  } else {
    receiver = 'mismatch';
  }

  // --- policy --------------------------------------------------------------
  let policyStatus: PolicyStatus;
  const requiredIds = (payload.requirementDefs ?? []).map((d) => d.id);
  const evidence = policy.policyEvidence;
  if (!policy.allowPartial && amount === 'partial') {
    // A partial payment against a request that does not allow partials is a
    // policy violation, not merely an incomplete amount.
    policyStatus = 'violated';
  } else if (requiredIds.length === 0) {
    policyStatus = 'satisfied';
  } else if (!requiredIds.every((id) => evidenceIsStated(evidence, id))) {
    policyStatus = 'unknown';
    flags.add('missing-evidence');
  } else {
    policyStatus = requiredIds.every((id) => evidence?.[id] === true) ? 'satisfied' : 'violated';
  }

  const status: ReconciliationStatus = {
    amount,
    timing,
    instrument,
    receiver,
    policy: policyStatus,
  };

  // --- readiness -----------------------------------------------------------
  // Ordered worst-first: a hard failure outranks a review, and a review outranks
  // eligibility. Nothing here closes anything.
  let closureReadiness: ClosureReadiness;
  if (
    policyStatus === 'violated' ||
    instrument === 'mismatch' ||
    receiver === 'mismatch' ||
    amount === 'partial' ||
    amount === 'unknown'
  ) {
    closureReadiness = 'not-satisfied';
  } else if (
    // Malformed intake can NEVER reach eligibility. The flag above already
    // forces this branch, but the invariant the second review tested is stated
    // here so it survives refactors of the flag logic (N01, N02, N03).
    malformedEntries.length > 0 ||
    flags.size > 0 ||
    amount === 'overpaid' ||
    timing === 'late' ||
    timing === 'unknown' ||
    policyStatus === 'unknown' ||
    instrument === 'unknown' ||
    receiver === 'unknown'
  ) {
    closureReadiness = 'requires-review';
  } else {
    closureReadiness = 'eligible-for-closure';
  }

  const body = {
    requestDigest,
    status,
    flags: [...flags].sort(),
    ...(malformedEntries.length === 0 ? {} : { malformed: [...malformedEntries].sort() }),
    closureReadiness,
    aggregate,
    observations: mine.map((o) => o.observationId).sort(),
    supersedes: previous?.recordId ?? null,
  };
  // The id is derived from the content, so an identical input yields an
  // identical record and a changed one cannot reuse an id.
  const recordId = bytesToHex(nobleSha256(utf8ToBytes(canonicalize(body) ?? ''))).slice(0, 32);
  return { recordId, ...body };
}
