/**
 * A new token may not re-type a colour the brand kit already names.
 *
 * WHY THIS GATE EXISTS. The design package ships its own palette, and a straight
 * port of it defines `--blue: #2F51ED` and `--soft: #FBFCFE`. Both of those
 * values are ALREADY in the brand kit, as `--pv-blue-600` and `--pv-paper`. Two
 * names for one colour is how a palette forks: the next person changes the brand
 * token, the copy does not move, and the site drifts from the kit one hex at a
 * time with nothing failing.
 *
 * The build brief states the rule directly: if the repository already has a token
 * that means the same thing, use it rather than adding a second. ADR-0018 makes
 * the brand kit the source of truth for colour, and the mocks' declared authority
 * is layout, spacing, motion, figures and copy, which does not include colour. So
 * where the package's value is a near-match for a brand token, the brand token
 * wins and no new token is added at all. Where the package introduces a role the
 * kit has no colour for, a new token is added WITH a reason.
 *
 * This test enforces only the mechanical half: no token added by the site may
 * hold a hex value the brand kit already holds under another name.
 * It reads every stylesheet of the site.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const BRAND = join(ROOT, 'brand', 'color', 'payvol.tokens.css');
const STYLES = join(ROOT, 'site', 'src', 'styles');
const sheets = readdirSync(STYLES, { recursive: true, encoding: 'utf8' }).filter((f) =>
  f.endsWith('.css'),
);

/** `--name: #hex` definitions, lowercased value, in source order. */
function hexTokens(file: string): { name: string; value: string }[] {
  const css = readFileSync(file, 'utf8');
  return [...css.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-f]{3,8})\b/gi)].map((m) => ({
    name: (m[1] as string).toLowerCase(),
    value: (m[2] as string).toLowerCase(),
  }));
}

const brand = hexTokens(BRAND);
const brandByValue = new Map(brand.map((t) => [t.value, t.name]));

describe('the brand kit is the palette', () => {
  it('was read, so these assertions are not vacuous', () => {
    expect(brand.length).toBeGreaterThan(20);
    expect(brandByValue.get('#2f51ed')).toBe('--pv-blue-600');
    expect(brandByValue.get('#fbfcfe')).toBe('--pv-paper');
  });

  it('names each of its own colours once', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const t of brand) {
      const prior = seen.get(t.value);
      if (prior && prior !== t.name) clashes.push(`${t.value}: ${prior} and ${t.name}`);
      else seen.set(t.value, t.name);
    }
    expect(clashes, `the kit itself repeats a value:\n  ${clashes.join('\n  ')}`).toEqual([]);
  });
});

describe('no site token re-types a brand colour', () => {
  const site = sheets.flatMap((f) =>
    hexTokens(join(STYLES, f)).map((t) => ({ ...t, name: `${f} ${t.name}` })),
  );

  it('found site tokens to check', () => {
    expect(site.length).toBeGreaterThan(0);
  });

  it('every site hex token holds a value the kit does not already name', () => {
    const dupes = site
      .filter((t) => brandByValue.has(t.value))
      .map((t) => `${t.name}: ${t.value} is already ${brandByValue.get(t.value)}`);
    expect(
      dupes,
      `these re-type a colour the brand kit already names. Use the kit token ` +
        `instead of adding a second name for one colour:\n  ${dupes.join('\n  ')}`,
    ).toEqual([]);
  });
});
