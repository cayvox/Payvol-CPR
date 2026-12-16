/**
 * The on-disk shape of a Payvol conformance vector (docs/TEST-VECTORS.md §2).
 *
 * A vector pins one unit of cross-implementation behaviour. The generic runner
 * that consumes these lands in `feat/conformance-cli`; until then each category
 * is exercised by a focused test in this package.
 *
 * @packageDocumentation
 */

/** Conformance categories (docs/TEST-VECTORS.md §3). */
export type VectorCategory =
  | 'uri-encode'
  | 'uri-decode'
  | 'json-canonical'
  | 'validate'
  | 'ndef-uri'
  | 'percent-decode'
  | 'signature-verify'
  | 'token-standard-map'
  | 'prepared-tx'
  // --- profile 0.2-draft (ADR-0037; these run against the draft module) ---
  | 'draft02-canonical'
  | 'draft02-validate'
  | 'draft02-digest'
  | 'draft02-signature-input'
  | 'draft02-reconcile'
  | 'draft02-observe'
  /** An offer and the update that ended it: what the record then proves. */
  | 'draft02-resolve'
  | 'cross-profile';

/**
 * Whether a vector pins behaviour of the profile currently being developed, or
 * of a superseded one that is kept runnable (docs/TEST-VECTORS.md §6, ADR-0037).
 *
 * A deprecated vector is **not** a skipped vector: it still executes and must
 * still pass. Deprecation records that its profile is no longer the one under
 * development, so that historical conformance stays checkable.
 */
export type VectorStatus = 'active' | 'deprecated';

/** A single conformance vector. `expect` is category-specific (a value or `{ error }`). */
export interface ConformanceVector {
  /** Stable, unique id (e.g. `uri-decode-0007`). */
  id: string;
  category: VectorCategory;
  /** One-line statement of what the vector pins. */
  description: string;
  /**
   * The profile version this vector pins (docs/TEST-VECTORS.md §6). This is the
   * vector's profile marker: a vector belongs to exactly one profile, and two
   * profiles' vectors coexist in the suite.
   */
  specVersion: string;
  /**
   * `'deprecated'` ⇒ superseded profile, kept and still run (ADR-0037).
   * Absent means `'active'`, so existing vectors need no rewrite.
   */
  status?: VectorStatus;
  /** Category-specific input. */
  input: unknown;
  /** Category-specific expected output (a value); mutually exclusive with a thrown error. */
  expect?: unknown;
  /**
   * `true` ⇒ the vector depends on OPEN Canton wiring (Q2–Q4) and is a fixture
   * run only at conformance level L3 against a live network (docs/TEST-VECTORS.md §5).
   */
  unverified: boolean;
}

/** Expected result for a vector that should raise a stable reason code. */
export interface VectorError {
  error: string;
}

/** Narrowing helper: does this vector's `expect` describe an error outcome? */
export function expectsError(expect: unknown): expect is VectorError {
  return typeof expect === 'object' && expect !== null && 'error' in expect;
}
