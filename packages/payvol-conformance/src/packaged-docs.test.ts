/**
 * The documentation inside a package is derived, and checked (A12).
 *
 * Two hand-maintained duplicates drifted, quietly, in files a reader has no
 * reason to distrust:
 *
 *   - this package's README printed `PASS: 96 passed … (96 total)` and
 *     `profile 0.2-draft: 41` while the tarball's own `vectors/` held 101 and
 *     46. The first regression run against 0.3.2 failed on the number in the
 *     README, not on anything the runner did;
 *   - `@payvol/core`'s `SPEC.md` was six lines behind the root `SPEC.md`: the
 *     paragraph ADR-0108 added never reached the copy.
 *
 * `tools/sync-packaged-docs.mjs` derives both. This checks them, and it checks
 * the README block a second way — against `formatSummary(runAllVectors(…))`,
 * the program whose output the README claims to be showing. Two independent
 * derivations agreeing is a stronger statement than one.
 *
 * What is actually inside the tarball is settled in `publish-contract.test.ts`,
 * which unpacks it: `files` in a manifest is a claim about a tarball, not the
 * tarball.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { loadAllVectors, loadVectorFile } from './node';
import { runAllVectors } from './run-all';
import { formatSummary } from './runner';

const REPO = new URL('../../../', import.meta.url);
const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, REPO)), 'utf8');

const summaryBlocks = (readme: string): string[] =>
  [...readme.matchAll(/```\n( {2}profile [\s\S]*?)```/g)].map((m) => m[1]!.trimEnd());

describe('the README shows what the runner prints', () => {
  const readme = read('packages/payvol-conformance/README.md');

  it('there are exactly the two blocks the sync script maintains', () => {
    expect(summaryBlocks(readme)).toHaveLength(2);
  });

  it('the suite block is the whole suite, as the runner reports it', () => {
    const [suite] = summaryBlocks(readme);
    expect(suite).toBe(formatSummary(runAllVectors(loadAllVectors())));
  });

  it('the browser block is one file, as the runner reports it', () => {
    // The example fetches `validate.json`, and the point of showing it is that
    // one file's numbers are not the suite's.
    const [, browser] = summaryBlocks(readme);
    expect(browser).toBe(formatSummary(runAllVectors(loadVectorFile('validate.json'))));
    expect(browser).not.toBe(summaryBlocks(readme)[0]);
  });

  it('the numbers in it are the data on disk, counted independently', () => {
    const vectors = loadAllVectors();
    const [suite] = summaryBlocks(readme);
    expect(suite).toContain(`PASS: ${vectors.length} passed, 0 failed, 0 skipped`);
    const draft = vectors.filter((v) => v.specVersion === '0.2-draft').length;
    expect(suite).toContain(`profile 0.2-draft: ${draft} passed`);
  });
});

describe('the SPEC that ships in @payvol/core is the SPEC', () => {
  it('the packaged copy is byte-identical to the root document', () => {
    expect(read('packages/payvol-core/SPEC.md')).toBe(read('SPEC.md'));
  });

  it('the manifest still ships it, so the check is about something published', () => {
    const manifest = JSON.parse(read('packages/payvol-core/package.json')) as { files: string[] };
    expect(manifest.files).toContain('SPEC.md');
  });
});
