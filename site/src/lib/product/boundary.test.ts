/**
 * The adaptor boundary, asserted.
 *
 * WHY. The protocol lane is drafting a profile that renames and restructures
 * request fields: the artifact splits into a payload and a security envelope,
 * `recipient` becomes a payee reference plus a settlement destination, and
 * `amount` splits in two. Every direct import of an encoder type is a place
 * that breaks separately when it lands, in a different file, with a different
 * error.
 *
 * So the landing and the product layer read the encoder through exactly one
 * module. When the profile changes, that module changes and the pages follow.
 *
 * SCOPE, stated rather than implied, because a rule whose edges are vague is a
 * rule that gets an exception added to it every week.
 *
 *   IN    src/components/**, src/pages/**, and src/lib/*.ts
 *   OUT   src/lib/product/**  is the adaptor. Scanning it would fail the
 *                             boundary for being the boundary.
 *   OUT   src/lib/app/**      is the application, not the site. Its screens are
 *                             a Payvol client: Verify exists to run `validate`
 *                             in front of a person and name the rule that
 *                             fired, and routing that through a display adaptor
 *                             would hide the thing the screen is for. It has
 *                             its own tests and is out of this lane's scope.
 *
 * If `src/lib/app/**` ever renders a landing-style value, it comes in here.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const OUT_OF_SCOPE = [join('lib', 'product'), join('lib', 'app')];

function walk(dir: string, recurse = true): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (recurse) out.push(...walk(full, true));
    } else if (/\.(astro|ts)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const governed = [
  ...walk(join(SRC, 'components')),
  ...walk(join(SRC, 'pages')),
  ...walk(join(SRC, 'lib'), false), // top-level lib modules only
].filter((f) => !OUT_OF_SCOPE.some((skip) => relative(SRC, f).startsWith(skip)));

/*
 * A code sample is not an import. `/products/verify` shows a reader the line
 * `import { validate } from '@payvol/core'` inside a template literal, which is
 * the page doing its job. Template literals are stripped, then what remains
 * must be a real import STATEMENT.
 */
const encoderImports = (source: string): string[] =>
  (
    source
      .replace(/`(?:\\.|[^`\\])*`/gs, '``')
      .match(/^[ \t]*import\b[^\n]*\bfrom\s+['"]@payvol\/(?:core|qr|conformance)['"]/gm) ?? []
  ).map((line) => line.trim());

describe('the adaptor boundary', () => {
  // A verification that cannot fail is worse than none.
  it('found files to check', () => {
    expect(governed.length).toBeGreaterThan(10);
  });

  it('tells a code sample apart from an import', () => {
    expect(encoderImports("import { encode } from '@payvol/core';")).toHaveLength(1);
    expect(encoderImports("const s = `import { encode } from '@payvol/core';`;")).toHaveLength(0);
  });

  it('no landing component, page or shared module imports the encoder', () => {
    const offenders = governed
      .map((file) => ({
        file: relative(SRC, file),
        lines: encoderImports(readFileSync(file, 'utf8')),
      }))
      .filter((f) => f.lines.length > 0);

    expect(
      offenders.map((o) => o.file),
      `these read the encoder directly; go through src/lib/product/request-shape.ts:\n` +
        offenders.map((o) => `  ${o.file}\n    ${o.lines.join('\n    ')}`).join('\n'),
    ).toEqual([]);
  });
});
