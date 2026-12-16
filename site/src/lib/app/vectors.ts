/**
 * The conformance suite, loaded from the committed vector files.
 *
 * The count, the categories and the group sizes are all DERIVED. Nothing here
 * is typed, so adding a vector file or a case changes the Spec screen without
 * anyone remembering to update a number.
 *
 * Two things in the Spec design source do not match the suite, and the suite
 * wins (BUILD-PROMPT section 1: where a fixture disagrees with a reference, the
 * fixture wins and you say so):
 *
 *  - The source groups the vectors as uri-encoding 3, amount 2, json-canonical
 *    6, expiry 4, round-trip 12. The suite's own categories are json-canonical,
 *    ndef-uri, uri-decode, uri-encode and validate. The names and the sizes are
 *    both different, and the real categories are used. *(The per-category sizes
 *    and the total used to be written out here. They were correct when written
 *    and went stale during M0 hardening, which is the same reason the count
 *    below is derived rather than typed.)*
 *  - The source labels a rule `PV-E021`. No identifier of that shape exists in
 *    the packages, in SPEC.md, or anywhere in this repository. The real rule
 *    identifiers are the `PayvolReasonCode` values, and the real vector
 *    identifiers are `validate-0005` and its siblings. Those are used instead.
 *    Writing PV-E021 into the app would be inventing an external fact.
 */

/** One conformance case, in the shape the committed files use. */
export interface Vector {
  id: string;
  category: string;
  description: string;
  specVersion: string;
  input: Record<string, unknown>;
  expect: Record<string, unknown>;
  unverified?: unknown;
}

/**
 * The profile this app implements, and the reason it is a filter rather than a
 * list of filenames.
 *
 * THE SUBSET IS DELIBERATE: the app checks artifacts against `0.1`, and
 * `0.2-draft` is not frozen, so counting its vectors here would advertise a
 * suite the app does not run. That decision has not changed.
 *
 * WHAT CHANGED IS HOW IT IS ENFORCED. Five v0.1 files used to be imported by
 * name, and the comment above claimed "adding a vector file changes the Spec
 * screen without anyone remembering to update a number". That was not true of
 * a *file*: a new group had to be added to the list by hand. It went stale
 * exactly as you would expect — `percent-decode.json` landed as a v0.1 group
 * and never reached the screen, so the app counted 52 where the profile had 55
 * (found by the September 2026 SEO audit, SEO-06).
 *
 * So the directory is read and the profile is filtered. A new v0.1 group is
 * counted the day it lands; a draft group stays out by rule rather than by
 * omission.
 */
export const APP_PROFILE = '0.1';

const VECTOR_MODULES = import.meta.glob<{ default: Vector[] }>(
  '../../../../packages/payvol-conformance/vectors/*.json',
  { eager: true },
);

export const VECTOR_FILES: readonly Vector[][] = Object.keys(VECTOR_MODULES)
  .sort()
  .map((path) => (VECTOR_MODULES[path]?.default ?? []).filter((v) => v.specVersion === APP_PROFILE))
  .filter((group) => group.length > 0);

export const VECTORS: readonly Vector[] = VECTOR_FILES.flat();

/**
 * Derived, never typed.
 *
 * This comment used to say "if this is not 27 at build time, 27 was the stale
 * number", which stopped being true the moment the protocol lane grew the v0.1
 * validate set during M0 hardening. A comment that names a number is the same
 * hazard as a page that names one, one layer down, so this one names none: the
 * count is whatever the five files below hold, and `pnpm conformance` prints
 * the live per-profile breakdown.
 *
 */
export const VECTOR_COUNT = VECTORS.length;

// A verification that cannot fail is worse than none. Spec exists to run the
// suite, and a suite that failed to load would render "0 vectors, 0 passing" as
// a calm green page rather than an error. Fail the build instead.
if (VECTOR_COUNT === 0) {
  throw new Error(
    'the conformance suite loaded zero vectors; Spec would report an empty run as a pass',
  );
}
for (const file of VECTOR_FILES) {
  if (file.length === 0) {
    throw new Error('a conformance vector file loaded empty; the suite is incomplete');
  }
}

export interface VectorGroup {
  category: string;
  vectors: Vector[];
}

/** Grouped by the suite's own `category` field, in first-seen order. */
export function vectorGroups(): VectorGroup[] {
  const groups = new Map<string, Vector[]>();
  for (const v of VECTORS) {
    const list = groups.get(v.category);
    if (list) list.push(v);
    else groups.set(v.category, [v]);
  }
  return [...groups].map(([category, vectors]) => ({ category, vectors }));
}

/**
 * The reason code a vector expects, when it expects a failure.
 *
 * This is what lets a Verify diagnostic cite the vector that pins it: the code
 * the package returns is matched against the code a committed vector expects,
 * so the citation is a lookup rather than a claim.
 */
export function expectedError(v: Vector): string | null {
  const expect = v.expect as { error?: unknown };
  return typeof expect.error === 'string' ? expect.error : null;
}

/** reason code -> the vector ids that pin it. Built once, from the suite. */
export const VECTORS_BY_CODE: ReadonlyMap<string, string[]> = (() => {
  const map = new Map<string, string[]>();
  for (const v of VECTORS) {
    const code = expectedError(v);
    if (!code) continue;
    const list = map.get(code);
    if (list) list.push(v.id);
    else map.set(code, [v.id]);
  }
  return map;
})();
