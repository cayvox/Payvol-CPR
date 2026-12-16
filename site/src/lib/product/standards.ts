/**
 * What Payvol is built on, and the file in this repository that proves each one.
 *
 * WHY THIS IS DATA AND NOT MARKUP. The design package's landing mock carried a
 * strip under the hero naming five things: Canton Network, Token Standard,
 * CIP-0056, CIP-0112 and CIP-0103. It was never ported, and when it came time to
 * port it the honest question was which of those five we actually consume. Three
 * of them turned out to be a different answer from the mock's, so the list lives
 * here with a citation each and a test that reads the cited file.
 *
 * A NUMBER THAT IS NOT IN THE REPOSITORY DOES NOT GO ON THE PAGE. That is the
 * rule, and it is why `source` and `proof` exist: `standards.test.ts` opens each
 * `source` and asserts each `proof` string is in it. A strip that names a
 * standard we stopped using, or renames one, fails the build.
 *
 * WHAT THE MOCK GOT WRONG, recorded because the mock is otherwise the
 * specification for this page:
 *
 *   CIP-0103 is NOT something we build on. `docs/RESEARCH-CANTON.md` records it
 *   as VERIFIED and as "session-based dApp connectivity, COMPLEMENTARY to CPR".
 *   A complementary standard in a "Built on" strip is a false claim about the
 *   architecture, and it is the kind that sounds impressive, so it is out.
 *
 *   CIP-0112 is real and is in this repository nineteen times, but the only code
 *   that consumes it is `draft02`: `payvol-core/src/draft02/types.ts:40` says the
 *   destination is "compatible with the CIP-0112 `Account` record". That is the
 *   0.2 DRAFT profile. The published profile is 0.1. Naming Token Standard V2 on
 *   the first screen would tell a reader the shipped thing builds on it, and it
 *   does not yet. It goes on the page when the profile does.
 *
 * The three that remain are consumed by shipped code, not by a plan.
 */
export interface Standard {
  /** What it is called, in the words a reader would recognise. */
  name: string;
  /** Its number, where it has one. Rendered as the second line. */
  ref?: string;
  /** Repository-relative path to the file that proves we use it. */
  source: string;
  /** An exact substring of `source`. Asserted by `standards.test.ts`. */
  proof: string;
  /** One line on what we use it for. Rendered where the foundations are. */
  note?: string;
  /**
   * The basename of a vendored mark in `site/src/assets`, rendered instead of
   * the name.
   *
   * Optional, and the default stays type. A mark here is a claim that the file
   * is that organisation's own, so it is set only where somebody supplied the
   * file and the provenance is written down beside it.
   */
  mark?: string;
}

/**
 * The hero line. ONE item, because four is a specification note and one is a
 * statement, and the first screen is not where a reader asks which RFC we use.
 *
 * The three that were beside it are not deleted, they are moved. They were on
 * `/spec` until ADR-0097 deleted that route, and they are now generated into
 * `docs/FOUNDATIONS.md` by `lib/docs/generate.ts` -- documentation rather than a
 * page, which is where the three orphans belong (ADR-0099). `standards.test.ts`
 * still reads the cited file for every one, and the generated document is
 * asserted against this list, so neither can drift from the other.
 */
export const BUILT_ON: readonly Standard[] = [
  {
    name: 'Canton Network',
    /*
     * The file is `site/src/assets/canton-network.svg`, supplied by the maintainer on
     * 2026-09-05 from his own downloads. THAT IS THE WHOLE PROVENANCE, and it is
     * stated rather than dressed up: I did not fetch it from canton.network and
     * I have not verified a usage licence for the mark. What is verified is that
     * it is not the wrong asset -- the repository's only other Canton file is
     * `canton-coin.png`, which is the COIN, and `BuiltOn.astro` recorded that
     * putting one where the other belongs would present one as the other.
     */
    mark: 'canton-network',
    source: 'SPEC.md',
    proof: 'an open payment request standard for the Canton Network',
  },
];

/**
 * The technical foundations, for `/spec`.
 *
 * These were on the landing hero until the strip became one line. They were
 * verified and correct, so they moved rather than disappeared, and they kept
 * their proofs on the way: `standards.test.ts` reads the cited file for every
 * entry in both lists.
 */
export const FOUNDATIONS: readonly Standard[] = [
  {
    name: 'Token Standard',
    ref: 'CIP-0056',
    source: 'SPEC.md',
    proof: '## 8. Token Standard mapping (CIP-0056)',
    note: 'Settlement runs through the instrument registry entry points this defines.',
  },
  {
    name: 'Ledger JSON API',
    ref: 'v2',
    source: 'SPEC.md',
    proof: '/v2/interactive-submission/prepare',
    note: 'A transfer is built as a prepared transaction and signed by an external party key.',
  },
  {
    name: 'Canonical JSON',
    ref: 'RFC 8785',
    source: 'packages/payvol-core/src/canonical.ts',
    proof: 'JCS (RFC 8785, JSON Canonicalization Scheme)',
    note: 'The bytes an identifier is derived from, so two implementations agree on them.',
  },
];
