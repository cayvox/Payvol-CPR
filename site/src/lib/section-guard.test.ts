/**
 * The landing section guard must not be able to go blind.
 *
 * WHY THIS TEST EXISTS. `compare-sections.mjs` keyed a Map by each section's id
 * and skipped any section that had none. Measured on main at `82faf34` the
 * landing has ELEVEN top-level sections: five carry no id, and `id="features"`
 * appeared three times because `FeatureGrid` hardcoded it and the landing mounts
 * that component three times. So the guard compared FOUR of eleven and reported
 * `PASS: 4/4 sections identical` on a file whose headline had been changed.
 *
 * It cleared its own non-empty check throughout, which is exactly the failure
 * site/README names: a verification that cannot fail is worse than none. The
 * fix was to compare by document position, and this pins it.
 *
 * IT IS RUN AS A SUBPROCESS rather than imported, because the script is a CLI:
 * it reads argv and calls process.exit. Running it end to end also puts the exit
 * code under test, which is what CI would act on.
 */
import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'scripts',
  'compare-sections.mjs',
);

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'pv-sections-'));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/**
 * The shape that broke it: an anonymous section, then the same id three times.
 * `where` marks the FIRST duplicate, which is the one an id-keyed Map discards.
 */
function page(where: string): string {
  return [
    '<html><body>',
    '<section class="anon"><p>no id at all</p></section>',
    '<section id="hero"><p>hero</p></section>',
    `<section id="features"><p>${where}</p></section>`,
    '<section id="features"><p>second</p><section><p>nested, not top level</p></section></section>',
    '<section id="features"><p>third</p></section>',
    '</body></html>',
  ].join('\n');
}

/** Returns the exit code and the output, since the guard reports through both. */
function run(a: string, b: string): { code: number; out: string } {
  const pa = join(dir, a.replace(/\W/g, '') + '-a.html');
  const pb = join(dir, a.replace(/\W/g, '') + '-b.html');
  writeFileSync(pa, page('first'));
  writeFileSync(pb, b);
  try {
    return { code: 0, out: execFileSync('node', [SCRIPT, pa, pb], { encoding: 'utf8' }) };
  } catch (e) {
    const err = e as { status: number; stdout: string };
    return { code: err.status, out: err.stdout };
  }
}

describe('the section guard sees every top-level section', () => {
  it('counts the anonymous section and all three duplicates, not one of each', () => {
    const { out } = run('identity', page('first'));
    expect(out).toContain('5 top-level sections');
  });

  it('does not descend into a nested section', () => {
    const { out } = run('nested', page('first'));
    // Six <section> tags are in the fixture; only five are top level.
    expect(out).not.toContain('6 top-level sections');
  });

  it('passes when the two files are identical', () => {
    const { code, out } = run('same', page('first'));
    expect(out).toContain('PASS');
    expect(code).toBe(0);
  });

  it('FAILS on a change inside the first of three sections sharing an id', () => {
    /* The regression itself. An id-keyed Map overwrote this section with the
       third and reported a pass. */
    const { code, out } = run('planted', page('PLANTED'));
    expect(out).toContain('DIFFERS');
    expect(code).toBe(1);
  });

  it('warns that a repeated id is invalid HTML rather than passing over it', () => {
    const { out } = run('warn', page('first'));
    expect(out).toContain('appears 3 times');
    expect(out).toContain('invalid HTML');
  });

  it('reports a section that was added or removed as a count difference', () => {
    const shorter = page('first').replace('<section id="features"><p>third</p></section>', '');
    const { code, out } = run('count', shorter);
    expect(out).toContain('COUNT');
    expect(code).toBe(1);
  });
});
