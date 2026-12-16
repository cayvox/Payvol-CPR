/**
 * The design sources carry no claim the implementation was corrected away from.
 *
 * WHY THIS EXISTS, AND IT HAS HAPPENED TWICE. ADR-0053's rule is that a claim
 * disproven by measurement is corrected in the SOURCE as well as in the port,
 * because a corrected implementation and an uncorrected source is one re-port
 * away from a regression. That rule was written after the Verify source showed
 * three failing rules for a request the packages accept.
 *
 * It then happened twice more, and neither was caught by reading:
 *
 *  - The visibility claim. The site's build log records "visible only to its
 *    parties" and "Private to the payee" being corrected in the implementation
 *    weeks before the sources were touched at all.
 *  - The closure claim. The same log records the implementation moving from
 *    "the invoice closes itself" to "matches itself" across eight files, while
 *    **29 occurrences stayed in the design sources**, including the shared
 *    "Fees that reconcile themselves" nav item in fifteen mocks.
 *
 * Both times the sources were the thing nobody checked, so this checks them.
 *
 * COMMENTS ARE STRIPPED, and that is load bearing rather than incidental: the
 * corrected sources carry HTML comments quoting the old wording in order to
 * explain why it went. Those are the record of the correction, not the claim,
 * and a check that fired on them would force the record to be deleted.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DESIGN = join(REPO, 'docs', 'design');

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.(html|md)$/.test(entry)) out.push(full);
  }
  return out;
}

const SOURCES = walk(DESIGN);

/** The record of a correction is not the claim. Strip it before judging. */
const copyOf = (s: string): string => s.replace(/<!--[\s\S]*?-->/g, ' ');

/**
 * The claims measurement or scope disproved, as patterns rather than sentences.
 * Each is the shape, not the wording, for the reason `copy.test.ts` records: a
 * ban on one sentence is a ban on one edit.
 */
const DISPROVEN: { name: string; pattern: RegExp; why: string }[] = [
  {
    name: 'an invoice or payment that closes itself',
    pattern: /(clos|reconcil)[a-z]*\s+(itself|themselves)/i,
    why: 'Payvol classifies and hands over; the ERP closes. site/docs/MESSAGING.md.',
  },
  {
    name: 'a reader set smaller than the measured one',
    pattern:
      /visible only to|private to the payee|and nobody else does|both participants see it|nobody else can see|only you and the payee/i,
    why: 'Measured on devnet: the payer, the payee and the instrument registry. docs/spike/04-VISIBILITY.md.',
  },
  {
    name: 'a signature that verifies today',
    pattern: /signature verified|signature (?:prevents?|stops?) substitut/i,
    why: 'No implementation can verify a Payvol signature yet. ADR-0034.',
  },
];

/*
 * THE SOURCES MOVED OFF `main` AND THIS GUARD SAYS SO RATHER THAN PASSING.
 *
 * `docs/design/` is 29 MB of reference HTML, PNG and GIF that nothing builds
 * from, and it moved to the `design-assets` branch before the repository went
 * public (ROADMAP 6b, B14). This check existed because a corrected
 * implementation and an uncorrected source is a re-port away from a regression,
 * and that risk did not disappear: it moved to the branch.
 *
 * So the suite SKIPS here rather than asserting over an empty set, and the
 * assertions below still run in full for anyone who checks out `design-assets`,
 * where the sources are. A `describe` that quietly passed with zero sources
 * would be the vacuous check this repository removes everywhere else.
 */
const sourcesPresent = SOURCES.length > 0;

describe.skipIf(!sourcesPresent)('design sources carry no disproven claim', () => {
  it('found design sources to check', () => {
    expect(SOURCES.length).toBeGreaterThan(10);
  });

  it('the patterns can actually fail', () => {
    expect(DISPROVEN[0]?.pattern.test('Fees that reconcile themselves')).toBe(true);
    expect(DISPROVEN[1]?.pattern.test('visible only to its parties')).toBe(true);
    expect(DISPROVEN[2]?.pattern.test('Signature verified, request has not been altered')).toBe(
      true,
    );
    // and the record of a correction, which is a comment, is not a claim
    expect(copyOf('<!-- was "visible only to its parties" -->').trim()).toBe('');
  });

  for (const claim of DISPROVEN) {
    it(`no source claims ${claim.name}`, () => {
      const offenders = SOURCES.filter((f) => claim.pattern.test(copyOf(readFileSync(f, 'utf8'))))
        .map((f) => relative(REPO, f))
        .sort();
      expect(
        offenders,
        `${claim.why}\n  A corrected implementation with an uncorrected source is one re-port ` +
          `away from a regression (ADR-0053).\n  In:\n  ${offenders.join('\n  ')}`,
      ).toEqual([]);
    });
  }
});
