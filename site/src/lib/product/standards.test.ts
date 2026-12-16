/**
 * The built-on strip cites the repository, and this opens the repository.
 *
 * The strip is the one element on the first screen that says what the product is
 * built on. We have no customer logos, so it stands where those would, which
 * makes it exactly the place a number gets copied from a mock and never checked.
 * The mock had five entries and two of them were wrong for this page.
 *
 * So every entry names a file and an exact string in it, and this reads them. A
 * standard we stopped using, a renamed section heading, or a moved endpoint all
 * fail here rather than sitting on the landing page being plausible.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { BUILT_ON, FOUNDATIONS } from './standards';

/** Both lists carry the same obligation: a citation that resolves. */
const ALL = [...BUILT_ON, ...FOUNDATIONS];

/** `site/src/lib/product` up to the repository root. */
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');

describe('the built-on strip', () => {
  it('the hero line is exactly one item', () => {
    /* Four is a specification note, one is a statement. If a fifth standard is
       ever worth naming it goes to FOUNDATIONS, not to the first screen. */
    expect(BUILT_ON).toHaveLength(1);
    expect(BUILT_ON[0]!.name).toBe('Canton Network');
    expect(BUILT_ON[0]!.ref).toBeUndefined();
  });

  it('the three that left the hero are still on the site', () => {
    /* They were verified and correct, so removing them from the strip moved
       them rather than dropping them. This is the assertion that makes that
       true rather than intended. */
    expect(FOUNDATIONS.map((s) => s.ref)).toEqual(['CIP-0056', 'v2', 'RFC 8785']);
  });

  it('the repository root resolved, so the assertions below are not vacuous', () => {
    expect(existsSync(join(REPO, 'SPEC.md')), `looked in ${REPO}`).toBe(true);
  });

  it.each(ALL.map((s) => [s.name, s]))('%s cites a file that exists', (_n, s) => {
    expect(existsSync(join(REPO, s.source)), `${s.source} is not in the repository`).toBe(true);
  });

  it.each(ALL.map((s) => [s.name, s]))('%s is proved by what it cites', (_n, s) => {
    const text = readFileSync(join(REPO, s.source), 'utf8');
    expect(
      text.includes(s.proof),
      `${s.source} no longer contains "${s.proof}", so the strip is claiming something this repository does not say`,
    ).toBe(true);
  });

  it('the check can fail', () => {
    /* Without this the suite passes just as well against an empty proof. */
    const text = readFileSync(join(REPO, 'SPEC.md'), 'utf8');
    expect(text.includes('## 99. A section that does not exist')).toBe(false);
  });

  it('claims nothing about CIP-0103, which is complementary rather than underneath us', () => {
    /* `docs/RESEARCH-CANTON.md` records CIP-0103 as VERIFIED and as session-based
       dApp connectivity COMPLEMENTARY to CPR. The design package's mock put it in
       this strip. A complementary standard in a "Built on" strip is a false claim
       about the architecture, and it is the flattering kind. */
    expect(ALL.some((s) => s.ref === 'CIP-0103')).toBe(false);
  });

  it('claims nothing about CIP-0112 while only the 0.2 draft consumes it', () => {
    /* Real, and in this repository nineteen times, but the only code that uses it
       is `draft02`. The published profile is 0.1. It goes on the first screen when
       the profile does. */
    expect(ALL.some((s) => s.ref === 'CIP-0112')).toBe(false);
  });
});

/**
 * The vendored Canton mark, and its reverse variant.
 *
 * TWO FILES, ONE SOURCE OF TRUTH. `canton-network.svg` is the file the maintainer
 * supplied; `canton-network-reverse.svg` is that file with its wordmark fills
 * set to white, because the supplied near-black measures 1.14:1 on the hero's
 * darkest region. Everything else must be identical, and the lime brand colour
 * in particular must survive untouched: a "reverse variant" that quietly
 * restyles the mark is not a variant, it is a different logo.
 *
 * This is asserted rather than trusted because the two files are 33 KB of paths
 * each and nobody will ever diff them by eye.
 */
describe('the vendored Canton mark', () => {
  const ASSETS = join(REPO, 'site', 'src', 'assets');
  const dark = readFileSync(join(ASSETS, 'canton-network.svg'), 'utf8');
  const light = readFileSync(join(ASSETS, 'canton-network-reverse.svg'), 'utf8');

  it('the reverse variant is the supplied file with only the wordmark recoloured', () => {
    expect(light).toBe(dark.replaceAll('fill="#030206"', 'fill="#FFFFFF"'));
  });

  it('recolours every wordmark fill and no other', () => {
    expect(dark.split('fill="#030206"').length - 1).toBe(108);
    expect(light.includes('fill="#030206"')).toBe(false);
    expect(light.split('fill="#FFFFFF"').length - 1).toBe(108);
  });

  it('leaves the lime brand colour alone in both', () => {
    /* The half that makes the assertion above mean something. A substitution
       that also swept the brand colour would still satisfy "derived". */
    expect(dark.split('fill="#F3FF97"').length - 1).toBe(102);
    expect(light.split('fill="#F3FF97"').length - 1).toBe(102);
  });

  it('the site copy matches the brand copy, so neither can be edited alone', () => {
    const brand = readFileSync(join(REPO, 'brand', 'assets', 'canton-network.svg'), 'utf8');
    expect(brand).toBe(dark);
  });

  it('is the network mark and not the coin', () => {
    /* The finding this replaces: the repository's only Canton asset used to be
       `canton-coin.png`, and `BuiltOn.astro` recorded that putting it beside
       "Canton Network" would present one as the other. Both still exist, so the
       cheapest way to end up back there is a one-character edit in the registry. */
    expect(BUILT_ON[0]!.mark).toBe('canton-network');
    expect(BUILT_ON[0]!.mark).not.toContain('coin');
  });
});
