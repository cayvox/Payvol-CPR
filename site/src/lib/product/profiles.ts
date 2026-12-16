/**
 * The two profiles, with their vector counts read from the suite.
 *
 * A VERSION IS A PROMISE, NOT A LABEL, which is the claim `/spec` makes and this
 * file is what makes it checkable. The shipped profile keeps its vectors and
 * keeps running; the draft lives beside it with its own set. Both counts are
 * read from the committed vector files, so neither can be quoted from memory.
 *
 * `SPEC_VERSION` and `DRAFT_VERSION` come from the packages rather than from
 * strings here, so a version bump in the protocol lane moves this page without
 * anyone editing it.
 */
import { SPEC_VERSION } from '@payvol/core';
import { DRAFT_VERSION } from '@payvol/core/draft02';
import { VECTOR_COUNT } from '../app/vectors';
/*
 * The draft's vectors are counted HERE and not through `vectors.ts`, which
 * filters to the profile the app implements: the app runs `0.1`, and counting an
 * unfrozen suite there would make it advertise vectors it does not run. This
 * page describes both profiles rather than running either, so it needs the count
 * the app deliberately does not carry.
 *
 * READ FROM THE DIRECTORY, for the reason `vectors.ts` now does. This imported
 * `draft02.json` alone, so when `reconcile.json` and `observe.json` landed as
 * draft groups the count silently stayed at one file's worth. Same defect as
 * SEO-06, one layer over.
 */
const DRAFT_MODULES = import.meta.glob<{ default: { specVersion?: string; status?: string }[] }>(
  '../../../../packages/payvol-conformance/vectors/*.json',
  { eager: true },
);

export interface Profile {
  version: string;
  /** `shipped` keeps its vectors running; `draft` is not frozen. */
  state: 'shipped' | 'draft';
  /**
   * The state as a visitor reads it, derived from the vectors' own `status`
   * field (ADR-0037): a shipped profile whose every vector is `deprecated` is
   * "shipped and deprecated". Every page that names a profile's state reads
   * this, so the landing cannot call it sealed while versioning calls it
   * deprecated.
   */
  label: string;
  vectors: number;
  note: string;
}

const shippedCount = VECTOR_COUNT;

const ALL_VECTORS = Object.values(DRAFT_MODULES).flatMap((m) => m.default ?? []);

/**
 * Name a profile's state from what its vectors say about themselves. One status
 * across a profile's vectors, or the build stops: a profile half deprecated has
 * no state a page could honestly print.
 */
function labelFor(version: string, state: Profile['state']): string {
  const statuses = new Set(
    ALL_VECTORS.filter((v) => v.specVersion === version).map((v) => v.status ?? 'active'),
  );
  if (statuses.size !== 1) {
    throw new Error(
      `profiles: ${version} vectors carry ${statuses.size === 0 ? 'no' : 'mixed'} statuses (${[...statuses].join(', ')}), so its state cannot be named.`,
    );
  }
  const [status] = [...statuses];
  if (state === 'draft') return 'draft, not frozen';
  return status === 'deprecated' ? 'shipped and deprecated' : 'shipped';
}

const shippedLabel = labelFor(SPEC_VERSION, 'shipped');
const draftLabel = labelFor(DRAFT_VERSION, 'draft');
const sentence = (label: string) => `${label.charAt(0).toUpperCase()}${label.slice(1)}.`;
const draftCount = Object.values(DRAFT_MODULES)
  .flatMap((m) => m.default ?? [])
  .filter((v) => v.specVersion === DRAFT_VERSION).length;

export const PROFILES: readonly Profile[] = [
  {
    version: SPEC_VERSION,
    state: 'shipped',
    label: shippedLabel,
    vectors: shippedCount,
    note:
      `${sentence(shippedLabel)} Its vectors still run and a reader of the draft refuses it by ` +
      'name rather than half understanding it. It also accepts Unicode control and format ' +
      'characters in field values, which are invisible and change the identifier, so two ' +
      'requests that look identical to a payer can carry different ones. The draft refuses ' +
      'them; 0.1 is not changed, because retroactively adding a rejection to a shipped ' +
      'profile is a breaking change. That is one more reason to move.',
  },
  {
    version: DRAFT_VERSION,
    state: 'draft',
    label: draftLabel,
    vectors: draftCount,
    note: `${sentence(draftLabel)} It carries its own vector set, so a change to it cannot quietly alter what the shipped profile means.`,
  },
];

/* A profile with no vectors is a profile with no definition of conforming. */
for (const p of PROFILES) {
  if (p.vectors === 0) {
    throw new Error(
      `profiles: ${p.version} has no vectors, so nothing pins what conforming means.`,
    );
  }
}

/**
 * The shipped profile, non-optional.
 *
 * Pages read the version through here rather than importing `SPEC_VERSION`
 * from the package. `boundary.test.ts` enforces that: every direct import of an
 * encoder type is a place that breaks separately when the profile changes, so
 * the site reads the encoder through this layer and nowhere else. That gate
 * caught the quickstart doing exactly that.
 */
export const SHIPPED_PROFILE: Profile = (() => {
  const found = PROFILES.find((p) => p.state === 'shipped');
  if (!found) throw new Error('profiles: no shipped profile, so nothing is pinned.');
  return found;
})();

/** The profile under development, for pages that name both counts. */
export const DRAFT_PROFILE: Profile = (() => {
  const found = PROFILES.find((p) => p.state === 'draft');
  if (!found) throw new Error('profiles: no draft profile, so the draft count has no source.');
  return found;
})();

/**
 * Open questions, from ROADMAP section 6. Only the ones still MOVING: a draft
 * with no open questions is either finished or dishonest, and listing resolved
 * ones as open would be the same dishonesty in the other direction.
 */
export interface OpenQuestion {
  id: string;
  question: string;
  /** Where it is being decided, so a reader can go and disagree. */
  where: string;
}

export const OPEN_QUESTIONS: readonly OpenQuestion[] = [
  {
    id: 'Q1',
    question:
      'Whether the canonical form is the native `canton:` scheme or `web+canton:`. No IANA entry and no prior art in the CIP registry, so the collision question is closed; the naming decision is not.',
    where: 'A community decision for cip-discuss and CIP review. ADR-0002 stays proposed.',
  },
  {
    id: 'Q5',
    question:
      'The fulfilment callback: how a payee learns a request was acted on, when they are not watching a participant themselves. The ISO 20022 analogue is pain.014.',
    where: 'Designed in M2. Nothing is implemented.',
  },
  {
    id: 'Q6',
    question: 'Whether a recipient may be named through CNS rather than by party id.',
    where: 'Design, M1 or M2.',
  },
  {
    id: 'Q7',
    question: 'Multi-recipient payments, splits, and batching several requests into one artifact.',
    where: 'Design, after v1.',
  },
  {
    id: 'Signatures',
    question:
      'The Canton key and signature scheme a verifier should check an envelope against. Until it is settled, a signing key verdict of true or false would both be dishonest, so it reads `not checked`.',
    where: 'ROADMAP section 6, M1. ADR-0034 carried forward.',
  },
];
