/**
 * The exact statements, in one place, because a claim on two pages drifts.
 *
 * WHAT WENT WRONG WITHOUT THIS. The review kit's duplicate check found the
 * missing-evidence sentence on both `/products/observe` and `/app/observe`,
 * written out twice. They agreed that day. Nothing kept them agreeing, and the
 * next edit to either would have produced two versions of a claim the site
 * makes once. Module status already solved exactly this problem by moving to one
 * file; this is the same fix for sentences.
 *
 * WHAT BELONGS HERE. Only the statements `site/docs/MESSAGING.md` marks as
 * exact: the ones most likely to be softened by a later edit, each asserted by
 * `copy.test.ts`. Ordinary page copy does not belong here, because a shared
 * string used once is indirection with no benefit.
 *
 * Each entry carries `why` so the next person editing it knows what the wording
 * is protecting before they improve it.
 */

/** One fixed statement, and the reason its wording is fixed. */
export interface Claim {
  /** The sentence, exactly as it renders. */
  text: string;
  /** What this wording is protecting against. */
  why: string;
}

export const CLAIMS = {
  /**
   * Measured by fetching the same settlement as four parties
   * (docs/spike/04-VISIBILITY.md). The registry admin is a signatory of the
   * template, so the reader set is not something Payvol chose or can narrow.
   */
  visibility: {
    /*
     * THE EXACT WORDING, and it moved in pass 8. The design package's copy deck
     * declares this sentence normative, and its version is better than the one
     * this file carried: it names WHY the disclosure is structural rather than
     * asserting that it is. The registry is a signatory of the template, which
     * is a fact a reader can check in `visibility-devnet.json` under
     * `stakeholders.signatories`, and "that is structural" was not.
     *
     * The Observe mock words it a third way, "gets nothing" and "that
     * disclosure is structural". The deck's version is taken instead, because
     * "reads nothing" keeps the parallel with "can read the identifier" and the
     * deck is the document that declares this particular sentence exact. The
     * three are substantively identical; recorded as drift rather than resolved
     * silently.
     */
    /*
     * SCOPED TO THE INSTRUMENT, 2026-10-18 (H6). The sentence was measured on
     * Canton Coin and read as if it held for every instrument. Each registry
     * defines its own templates and stakeholders, and some add parties of their
     * own, so the set is now stated per instrument (SPEC §8.2).
     */
    text:
      'For Canton Coin, measured: the payer, the payee and the instrument registry can read the ' +
      'identifier, and a party that took no part reads nothing. The registry is a signatory of the ' +
      'template, so this is structural rather than a choice of ours. Other registries can make ' +
      'further parties of their own able to see a transfer; the reader set belongs to the ' +
      'instrument, not to Payvol. Canton Coin transfers are also published by the Super Validators ' +
      'through the Scan API, so anyone can read those.',
    why: "Payee-only privacy was disproven by measurement, and the measured set is one instrument's. Any wording that implies two readers, or one set for every instrument, is wrong.",
  },

  /** ADR-0047. True in the code as well as the copy: reconcile() has no side effects. */
  reconcileBoundary: {
    text: 'Payvol classifies and hands over. The ERP closes.',
    why: 'Said once and not softened. The library returns a readiness and stops there.',
  },

  /** The M0 finding that decides where an adapter reads (ADR-0048). */
  observeSpine: {
    text:
      'After the payee accepts, the digest leaves the active contract set and survives only in the ' +
      'update history, so an adapter reads the update stream rather than querying active contracts.',
    why: 'An adapter that polls active contracts reports every settled request as unpaid.',
  },

  /**
   * The sentence the review kit caught on two pages. One source now.
   */
  missedWindow: {
    text:
      'An adapter that starts after the relevant updates were pruned reports missing evidence, not ' +
      'an unmatched payment. Those mean opposite things to an operator: one says nobody has looked, ' +
      'the other says nothing arrived.',
    why: 'Found duplicated across /products/observe and /app/observe by the review kit.',
  },

  /** docs/spike/05-ALLOCATION.md: not settled, two decisive blockers. */
  allocationUntested: {
    text:
      'The allocation route is designed and untested. An attempt to settle one stopped twice over: ' +
      'there was no allocation request for the payer to allocate against, and no executor ' +
      'application to coordinate it.',
    why: 'Naming three settlement routes without marking which one has run would be the easiest mistake on that page.',
  },

  /** ADR-0034 and the M1 open question. */
  signatureNotChecked: {
    text:
      'No implementation can verify a Payvol signature yet, because the Canton external party key ' +
      'and signature scheme is an open question. The bytes a signature must cover are pinned by ' +
      'conformance vector, so two implementations cannot diverge on them.',
    why: 'A verifier that counted an unchecked signature as a pass is the failure the profile exists to prevent.',
  },
} as const satisfies Record<string, Claim>;

/** Every claim id, for the harness to iterate. */
export const CLAIM_IDS = Object.keys(CLAIMS) as (keyof typeof CLAIMS)[];

/* A verification that cannot fail is worse than none: an empty set would make
   every assertion that iterates these vacuously true. */
if (CLAIM_IDS.length === 0) {
  throw new Error('claims: the fixed statement set is empty.');
}
