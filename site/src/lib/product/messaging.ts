/**
 * The two exact strings the category rests on.
 *
 * They live in code rather than in a page so the landing cannot drift from
 * `site/docs/MESSAGING.md`, and so `copy.test.ts` has something to assert
 * against. Changing either one is a positioning decision, not a copy edit, and
 * the messaging spec records the reason.
 */

/**
 * The category sentence. Hero h1. Never modified.
 *
 * FOUR WORDS, because the hero is now full-bleed footage and a headline read
 * against moving pictures is read in a glance or not at all. Two sentences at
 * that scale is a paragraph.
 *
 * It says the thing the whole product is about: the identifier travels with the
 * payment, so money arrives already tied to what it paid for. A payment that
 * explains itself is the outcome; it is not a claim that anything CLOSES. That
 * distinction is load bearing across the site, because Reconcile classifies and
 * the ERP closes, and `copy.test.ts` now guards this sentence against every
 * shape of the closure claim rather than trusting the wording to hold.
 *
 * WHAT IT REPLACED. "Ask for money on Canton. Know exactly what arrived.", which
 * was the design package's copy deck verbatim and is not wrong. It is two
 * sentences and eight words, and it names the chain in the first four of them.
 * The rejected alternatives are recorded in `docs/MESSAGING.md` with the reason
 * each lost. None of them overclaimed, so none is in the banned list.
 */
export const CATEGORY_SENTENCE = 'Payments that explain themselves.';

/**
 * The line under it. This is `CATEGORY_SHORT` as a sentence, deliberately: the
 * headline no longer names Canton, so the line directly beneath it has to.
 */
export const CATEGORY_LINE = 'The open payment layer for Canton.';

/** The short form, used anywhere the category is named without the hero. */
export const CATEGORY_SHORT = 'the open payment layer for Canton';

/**
 * The open source claim, in one place because a machine has to find it.
 *
 * THIS SENTENCE IS NOT TRUE YET. The repository is private today and is made
 * public before the site goes live, so it is written as it will read at launch
 * rather than hedged and rewritten. The safety is not in the wording, it is in
 * `scripts/assert-release-ready.mjs`, which refuses a release build while
 * `RELEASE.repositoryPublic` is false.
 *
 * It is exported rather than typed into the page so the release script can look
 * for this exact string in the built output. Matching a loose pattern like "open
 * source" would also catch the header and Developers panel, which say it with an
 * explicit "at launch" tag and are honest today. An exact string cannot be
 * confused with a qualified one.
 */
export const OPEN_SOURCE_CLAIM =
  'The format, the SDK and the conformance suite are open source. Build your own ' +
  'implementation and run it against the same vectors we run, in your own browser.';
