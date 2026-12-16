/**
 * What is true about the release, as two booleans an operator sets.
 *
 * WHY THIS FILE EXISTS. The site now says two things that are not true yet:
 * that modules are `available`, and that the project is open source. Both become
 * true before the site goes live, so the copy is written as it will read at
 * launch rather than hedged and then rewritten.
 *
 * The only safe way to carry an untrue sentence is for a machine to refuse to
 * publish it until it is true. So the gate did not disappear when the copy
 * changed; it MOVED, from a writing block to a release block. Ordinary builds,
 * dev and preview are unaffected. `scripts/assert-release-ready.mjs` is what
 * refuses, and it is wired into `build:release`.
 *
 * NEITHER BOOLEAN IS TRUSTED ON ITS OWN. `packagesPublished` is cross-checked
 * against the workspace package versions, so an operator cannot set it
 * optimistically and ship a claim the registry does not support. `repositoryPublic`
 * has no equivalent local fact to check against, which is stated here rather than
 * left to be assumed: it is an operator assertion, and the assertion is the point
 * at which a human takes responsibility for it.
 */

export interface ReleaseState {
  /** The workspace packages resolve on the registry. */
  packagesPublished: boolean;
  /** The repository is reachable without an account. */
  repositoryPublic: boolean;
}

/**
 * Set at release time, by the operator, in this file and nowhere else.
 *
 * `packagesPublished` became TRUE on 2026-09-06, when `@payvol/core`,
 * `@payvol/qr`, `@payvol/conformance` and `@payvol/cli` went to the registry and
 * `npm i @payvol/core @payvol/qr`, the exact line the site prints, was proved to
 * install and run in a clean project outside the workspace. It is not trusted on
 * its own: `assert-release-ready.mjs` cross-checks it against the workspace
 * versions, which are no longer `0.0.0`.
 *
 * NO VERSION NUMBER IS WRITTEN HERE, deliberately. The site reads versions from
 * the package manifests through `publication.ts`, so a release bump reaches
 * every surface without an edit. A number in this comment would be correct until
 * the next release and quietly wrong afterwards, which is the shape this
 * repository removes wherever it finds it, so no number is named here either.
 *
 * `repositoryPublic` is TRUE: github.com/cayvox/Payvol-CPR is public, which is
 * the last thing the landing's open-source claim was waiting on. With both flags
 * set, `assert-release-ready.mjs` passes unaided and no waiver is needed.
 */
export const RELEASE: ReleaseState = {
  packagesPublished: true,
  repositoryPublic: true,
};

/** Every claim on the site that depends on a release fact being true. */
export interface GatedClaim {
  id: string;
  /** The sentence, in the form a visitor reads it. */
  claim: string;
  /** Which boolean must be true before it may ship. */
  requires: keyof ReleaseState;
}

export const GATED_CLAIMS: readonly GatedClaim[] = [
  {
    id: 'available-modules',
    claim: 'A module is marked available, which tells a visitor they can install it today.',
    requires: 'packagesPublished',
  },
  {
    id: 'open-source',
    claim: 'The site says the project is open source, without an "at launch" qualifier.',
    requires: 'repositoryPublic',
  },
];
