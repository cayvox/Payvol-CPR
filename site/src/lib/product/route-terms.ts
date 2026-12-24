/**
 * What the Route page runs in the reader's browser: marks made on the terms of
 * a request, and what the package says about each one.
 *
 * A mark is the smallest change a person would try to make to the document.
 * A stamp adds one field that says "approved". A strike removes one condition.
 * Nothing here decides an outcome: every sentence the page prints is what
 * `validateArtifact()` or `reconcile()` returned for the changed payload.
 *
 * The payload comes in as an argument, so the island carries the two package
 * functions and not the site's example data (that is `route-request.ts`).
 */
import {
  payloadDigest,
  reconcile,
  validateArtifact,
  type ClosureReadiness,
  type PayvolPayload,
  type ReconciliationStatus,
} from '@payvol/core/draft02';
import { SAMPLE_CLOCK } from './request-shape';

/** The payload an island is handed, named here so no component imports the package. */
export type Terms = PayvolPayload;

/** Where a stamp can land. The rest of the paper counts as the request itself. */
export type StampTarget =
  | { on: 'condition'; id: string }
  | { on: 'way'; id: string }
  | { on: 'amount' }
  | { on: 'sheet' };

export interface Marks {
  /** Conditions struck out, by id. */
  struck?: readonly string[];
  stamp?: StampTarget;
}

export type TermsResult =
  | { ok: true; digest: string }
  | { ok: false; code: string; message: string };

type Loose = Record<string, unknown>;

/** The payload with the marks made on it. The original is never changed. */
export function marked(payload: PayvolPayload, { struck = [], stamp }: Marks): unknown {
  const copy = structuredClone(payload);
  const defs = (copy.requirementDefs ?? []).filter((d) => !struck.includes(d.id));
  const withField = <T extends { id: string }>(list: T[], id: string, field: Loose): T[] =>
    list.map((entry) => (entry.id === id ? { ...entry, ...field } : entry));
  const next: Loose = { ...copy, requirementDefs: defs };
  if (stamp?.on === 'condition')
    next.requirementDefs = withField(defs, stamp.id, { satisfied: true });
  if (stamp?.on === 'way')
    next.options = withField(copy.options ?? [], stamp.id, { approved: true });
  if (stamp?.on === 'amount') next.requestedReceive = { ...copy.requestedReceive, approved: true };
  if (stamp?.on === 'sheet') next.approved = true;
  return next;
}

/** What the package says about any payload at all. */
export function check(payload: unknown): TermsResult {
  const result = validateArtifact({ payload }, { now: SAMPLE_CLOCK });
  return result.valid
    ? { ok: true, digest: payloadDigest(result.artifact.payload) }
    : { ok: false, code: result.code, message: result.message };
}

/** What the package says about the request with these marks on it. */
export function readTerms(payload: PayvolPayload, marks: Marks = {}): TermsResult {
  return check(marked(payload, marks));
}

/** A word a person would write beside a condition, tried as a field of it. */
export function writeWord(payload: PayvolPayload, condition: string, word: string): TermsResult {
  return check({
    ...payload,
    requirementDefs: (payload.requirementDefs ?? []).map((d) =>
      d.id === condition ? { ...d, [word]: true } : d,
    ),
  });
}

/** The same request with one way needing other conditions, in the order they are declared. */
export function withNeeds(
  payload: PayvolPayload,
  way: string,
  needs: readonly string[],
): PayvolPayload {
  const refs = (payload.requirementDefs ?? []).map((d) => d.id).filter((id) => needs.includes(id));
  return {
    ...payload,
    options: (payload.options ?? []).map((o) =>
      o.id === way ? { ...o, requirementRefs: refs } : o,
    ),
  };
}

/** The choice a reader makes, written on the request as one more field. */
export function writeChoice(payload: PayvolPayload, way: string): TermsResult {
  return check({ ...payload, chosen: way });
}

/** The ways to pay that name a condition the sheet no longer has. */
export function lostWays(payload: PayvolPayload, struck: readonly string[]): string[] {
  return (payload.options ?? [])
    .filter((way) => way.requirementRefs.some((ref) => struck.includes(ref)))
    .map((way) => way.id);
}

export interface Answer {
  result: TermsResult;
  /** What happened, in a few words, and why. */
  head: string;
  why: string;
}

const NO_FIELD: Record<StampTarget['on'], string> = {
  condition: 'A condition has no field to say it was met.',
  way: 'A way to pay has no field to say it was approved.',
  amount: 'The amount has no field to say it was approved.',
  sheet: 'The request has no field to say it was approved.',
};

/**
 * What the page says about these marks. The words follow the code that came
 * back and not the place that was pressed: a condition that is struck out is
 * not on the request, so a stamp on it adds nothing, and the package stops at
 * the first fault it meets, which can be a strike elsewhere on the sheet.
 */
export function answerTo(payload: PayvolPayload, marks: Marks): Answer {
  const result = readTerms(payload, marks);
  if (result.ok) {
    return { result, head: 'Accepted as written.', why: 'Every condition a way needs is there.' };
  }
  if (marks.stamp && result.code === 'UNKNOWN_FIELD') {
    return { result, head: 'The ink does not take.', why: NO_FIELD[marks.stamp.on] };
  }
  const struck = marks.struck ?? [];
  const gone = marks.stamp?.on === 'condition' && struck.includes(marks.stamp.id);
  const lost = lostWays(payload, struck);
  const all = lost.length === (payload.options ?? []).length;
  return {
    result,
    head: gone
      ? 'There is nothing here to stamp.'
      : marks.stamp
        ? 'The strike is refused first.'
        : 'The strike stays.',
    why: all
      ? 'Both ways need what is struck out, so the whole request is refused.'
      : 'Same day needs what is struck out, so the whole request is refused.',
  };
}

/** The amount owed in the invoice's own currency, with the currency or without it. */
export function readOwed(payload: PayvolPayload, value: string, currency?: string): TermsResult {
  return check({ ...payload, commercialAmount: currency ? { value, currency } : { value } });
}

export interface PaidReading {
  readiness: ClosureReadiness;
  status: ReconciliationStatus;
}

/**
 * One exact payment to the right account, settled at `effectiveAt`, read against
 * the evidence the caller says it holds. An id left out means nobody has said either way.
 */
export function readPaid(
  payload: PayvolPayload,
  effectiveAt: string,
  given: readonly string[],
): PaidReading {
  const digest = payloadDigest(payload);
  const { instrument, amount, destination } = payload.requestedReceive;
  const record = reconcile(
    payload,
    digest,
    [
      {
        observationId: 'o-1',
        lifecycle: 'settled',
        digest,
        profile: payload.version,
        instrument,
        receiver: destination.owner,
        updateId: 'u-1',
        amount,
        effectiveAt,
        observedAt: effectiveAt,
      },
    ],
    {
      allowPartial: false,
      policyEvidence: Object.fromEntries(given.map((id) => [id, true])),
    },
  );
  return { readiness: record.closureReadiness, status: record.status };
}
