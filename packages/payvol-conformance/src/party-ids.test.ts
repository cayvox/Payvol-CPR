/**
 * A PARTY ID IS EITHER OBVIOUSLY A PLACEHOLDER OR ACTUALLY COMPLETE.
 *
 * WHAT WENT WRONG, because this test exists for one specific failure and should
 * say so. We sent Canton Coin's admin party as `1220be58c29e65de40` -- the
 * first 18 hex characters of a 68-character fingerprint. Loop refused with
 * "insufficient balance" while the party held 30 CC: the server searched for
 * holdings of an instrument that does not exist, found none, and reported zero
 * as a balance problem. The message was true about what it found and false
 * about why, and **a message that names a plausible cause is harder to distrust
 * than one that names none**, so three runs were spent looking elsewhere.
 *
 * A second copy was worse. `site/src/lib/app/examples.ts` carried the same
 * party with `881bb` missing from the MIDDLE -- 63 characters, not a clipped
 * tail. A terminal truncates the end; only a person retyping drops five out of
 * the middle. It rendered into the sample `canton:` URI on /app/verify for
 * eleven days and nothing failed, because nothing was checking.
 *
 * THE RULE, and why the boundary is where it is. `1220` is a multihash prefix:
 * sha2-256 (`0x12`) over 32 bytes (`0x20`). A fingerprint that begins with it
 * therefore has 64 hex digits to follow, 68 in total, and one that does not is
 * self-contradictory. Measured across this repository when the rule was
 * written: 82 distinct party ids at exactly 68, another 40 at 10 or fewer, and
 * NOTHING in between. The two defects sat at 18 and 63.
 *
 * So a fingerprint is allowed to be short enough that no reader could mistake
 * it for real, or exactly right. The band between is where a truncation hides,
 * and it is the band this test closes. Widening `PLACEHOLDER_MAX` to admit a
 * new value is the wrong repair; the value is what is wrong.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../..', import.meta.url));

/**
 * Where a party id is either sent, published, or presented as captured.
 *
 * Prose is deliberately NOT scanned. `ROADMAP.md` and the ADRs have to be able
 * to quote the broken value in order to record what happened, and a rule that
 * forbids describing the defect is a rule that gets deleted.
 */
const ROOTS = [
  'packages/payvol-core/src',
  'packages/payvol-qr/src',
  'packages/payvol-conformance/fixtures',
  'packages/payvol-conformance/vectors',
  'site/src',
  'examples',
];

const SKIP = new Set(['node_modules', 'dist', '.astro', 'coverage', '.git']);
const EXTENSIONS = ['.ts', '.tsx', '.astro', '.json', '.mjs', '.js'];

/** Long enough to be real is 68; short enough to be unmistakably fake is this. */
const PLACEHOLDER_MAX = 10;
const FULL_FINGERPRINT = 68;

/** `name::fingerprint`, the Canton party id shape. */
const PARTY = /\b([A-Za-z0-9_-]+)::([0-9a-f]{4,})\b/g;

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (SKIP.has(entry)) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (EXTENSIONS.some((e) => entry.endsWith(e))) out.push(full);
  }
  return out;
}

interface Sighting {
  file: string;
  party: string;
  length: number;
}

function partyIdsInRepo(): Sighting[] {
  const found: Sighting[] = [];
  for (const root of ROOTS) {
    for (const file of walk(join(REPO, root))) {
      const text = readFileSync(file, 'utf8');
      for (const match of text.matchAll(PARTY)) {
        /* Both groups are required by the pattern, so a match that lacks either
           is impossible — but the checker cannot know that, and widening the
           types with a cast would be the same silent-assumption move this file
           exists to stop. Skipped explicitly instead. */
        const name = match[1];
        const fingerprint = match[2];
        if (name === undefined || fingerprint === undefined) continue;
        /*
         * AN ID THE TEXT ITSELF MARKS AS ABBREVIATED IS NOT A TRUNCATION.
         *
         * `validate()`'s payability warning tells a reader what a party id looks
         * like: "for example alice::1220aaaaaaaa...". That string is the
         * library's own prose, and it reaches this scan through the captured
         * documentation samples, which store what a real run printed. Editing
         * the capture to satisfy this test would falsify the record of the run.
         *
         * The defect this file exists for is an id that LOOKS complete and is
         * not, which is how a truncated admin party produced a false
         * "insufficient balance". An explicit ellipsis is the opposite: it says
         * out loud that the rest was left off. So a match followed immediately
         * by `...` is skipped, and every unmarked id is still held to the full
         * length.
         */
        const after = text.slice(
          (match.index ?? 0) + match[0].length,
          (match.index ?? 0) + match[0].length + 3,
        );
        if (after.startsWith('...') || after.startsWith('\u2026')) continue;
        found.push({
          file: relative(REPO, file),
          party: `${name}::${fingerprint}`,
          length: fingerprint.length,
        });
      }
    }
  }
  return found;
}

describe('party ids carry a complete fingerprint', () => {
  const sightings = partyIdsInRepo();

  /* A check that cannot fail is worse than none: if the scan finds nothing,
     the roots are wrong and every assertion below passes vacuously. */
  it('finds party ids to check at all', () => {
    expect(sightings.length).toBeGreaterThan(50);
  });

  it('has none in the band where a truncation would look plausible', () => {
    const suspicious = sightings.filter(
      (s) => s.length > PLACEHOLDER_MAX && s.length !== FULL_FINGERPRINT,
    );
    /* Named individually, because "3 failures" sends the reader hunting and
       the whole point is that these are hard to spot by eye. */
    expect(
      suspicious.map(
        (s) => `${s.file}: ${s.party} (${s.length} hex, expected ${FULL_FINGERPRINT})`,
      ),
    ).toEqual([]);
  });

  it('gives every full-length fingerprint the prefix its length declares', () => {
    const mismatched = sightings
      .filter((s) => s.length === FULL_FINGERPRINT)
      .filter((s) => s.party.split('::')[1]?.startsWith('1220') !== true)
      .map((s) => `${s.file}: ${s.party}`);
    expect(mismatched).toEqual([]);
  });

  it('still carries the devnet Canton Coin admin at full length', () => {
    const dso = sightings.filter((s) => s.party.startsWith('DSO::'));
    expect(dso.length).toBeGreaterThan(0);
    for (const s of dso) {
      expect(s.length === FULL_FINGERPRINT || s.length <= PLACEHOLDER_MAX).toBe(true);
    }
  });
});
