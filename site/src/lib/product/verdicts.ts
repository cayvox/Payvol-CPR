/**
 * Real verdicts, produced by running the packages over the committed vectors.
 *
 * The Verify page's whole argument is that a wallet gets SEVERAL results and
 * never one tick. So the panel that argues it may not be a drawing of verdicts;
 * it has to be verdicts. Every row below is produced at build time by handing a
 * committed conformance vector to `validate()` from `@payvol/core` and printing
 * what came back.
 *
 * That gives three properties the page needs:
 *
 *   - the reason codes are the package's own, not a list someone typed
 *   - each row cites the vector that pins it, so a reader can check it
 *   - if the package changed a code, this page would change with it, or the
 *     assertion below would fail the build
 *
 * WHY IT LIVES HERE. `request-shape.ts` is the adapter for one request's
 * display; this is the adapter for the verdict surface. Both are in
 * `lib/product/` because that directory is the only place the product layer is
 * allowed to import the encoder (see `request-shape.test.ts`).
 */
import { validate } from '@payvol/core';
import vectors from '../../../../packages/payvol-conformance/vectors/validate.json';

/** One line of the verdict panel. */
export interface Verdict {
  /** The committed vector this row came from, e.g. `validate-0005`. */
  vector: string;
  /** What the vector is checking, in the suite's own words. */
  description: string;
  /** `true` when the reference implementation accepted the artifact. */
  accepted: boolean;
  /** The package's reason code, or null when it accepted. */
  code: string | null;
  /** The package's message, or null when it accepted. */
  message: string | null;
}

interface RawVector {
  id: string;
  description: string;
  input: { json?: unknown; uri?: string; now?: string };
  expect: { error?: string } & Record<string, unknown>;
}

const RAW = vectors as RawVector[];

/**
 * Run every `validate` vector and record what the package actually said.
 *
 * The vector's own `now` is honoured where it has one, because the expiry cases
 * are only meaningful at a fixed evaluation time. Without it, `validate-0010`
 * ("a request whose expiry is still in the future") would flip to EXPIRED the
 * day the site is built after that date, and the page would start reporting a
 * failure that is not one.
 */
export const VERDICTS: readonly Verdict[] = RAW.map((vector) => {
  const subject = vector.input.uri === undefined ? vector.input.json : vector.input.uri;
  const options = vector.input.now === undefined ? undefined : { now: new Date(vector.input.now) };
  const result = validate(subject, options);
  return {
    vector: vector.id,
    description: vector.description,
    accepted: result.valid,
    code: result.valid ? null : result.code,
    message: result.valid ? null : result.message,
  };
});

/*
 * A verification that cannot fail is worse than none.
 *
 * Two guards. The suite must not be empty, or the panel would render "0 checks,
 * all passing" as a calm green page. And every verdict must match what its
 * vector expects, because if the package and the vector ever disagree this page
 * is showing one of them and calling it the truth.
 */
if (VERDICTS.length === 0) {
  throw new Error('the verdict panel loaded zero vectors, so it would report an empty run');
}

for (let i = 0; i < RAW.length; i += 1) {
  const expected = RAW[i]?.expect.error ?? null;
  const actual = VERDICTS[i]?.code ?? null;
  if (expected !== actual) {
    throw new Error(
      `verdict drift on ${RAW[i]?.id}: the vector expects ${expected ?? 'valid'} and ` +
        `@payvol/core returned ${actual ?? 'valid'}. The page will not render a disagreement.`,
    );
  }
}

/** Distinct reason codes the suite exercises, in first-seen order. */
export const REASON_CODES: readonly string[] = [
  ...new Set(VERDICTS.filter((v) => v.code !== null).map((v) => v.code as string)),
];

export const ACCEPTED_COUNT = VERDICTS.filter((v) => v.accepted).length;
export const REJECTED_COUNT = VERDICTS.length - ACCEPTED_COUNT;
