#!/usr/bin/env node
/**
 * Derive the documentation that ships inside a package from its one source.
 *
 * A12: `@payvol/conformance`'s README printed `96 passed … (96 total)` and
 * `profile 0.2-draft: 41` while the tarball's own `vectors/` held 101 and 46.
 * `@payvol/core`'s `SPEC.md` was six lines behind the root `SPEC.md` — the
 * paragraph ADR-0108 added never reached the copy. Both were hand-maintained
 * duplicates with nothing checking them, so both drifted, quietly, in a file a
 * reader has no reason to distrust.
 *
 * Two derivations, one rule: the copy comes from the source, and the check runs
 * in CI.
 *
 *   node tools/sync-packaged-docs.mjs           # write
 *   node tools/sync-packaged-docs.mjs --check   # fail on drift, write nothing
 *
 * `packaged-docs.test.ts` runs the same comparison, and
 * `publish-contract.test.ts` opens the packed tarballs and checks what is
 * actually inside them — which is the only place the question is finally
 * settled, because `files` in a manifest is a claim about a tarball and not the
 * tarball.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const REPO = new URL('..', import.meta.url);
const at = (path) => fileURLToPath(new URL(path, REPO));

const check = process.argv.includes('--check');
const drift = [];
const wrote = [];

const settle = (label, path, expected) => {
  const actual = readFileSync(at(path), 'utf8');
  if (actual === expected) return;
  if (check) {
    drift.push(`${label}: ${path} is not what its source produces`);
    return;
  }
  writeFileSync(at(path), expected);
  wrote.push(path);
};

// --- 1. the conformance README's summary blocks -----------------------------

/** The suite as the shipped data actually is, counted rather than remembered. */
const countVectors = () => {
  const dir = at('packages/payvol-conformance/vectors/');
  const byProfile = new Map();
  const perFile = new Map();
  let total = 0;
  for (const file of readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()) {
    const vectors = JSON.parse(readFileSync(dir + file, 'utf8'));
    perFile.set(file, vectors.length);
    total += vectors.length;
    for (const v of vectors) {
      byProfile.set(v.specVersion, (byProfile.get(v.specVersion) ?? 0) + 1);
    }
  }
  return { total, byProfile, perFile };
};

const { total, byProfile, perFile } = countVectors();
const line = (label, n) => `  profile ${label}: ${n} passed, 0 failed, 0 skipped (${n})`;
const suiteBlock = [
  ...[...byProfile.entries()].sort().map(([profile, n]) => line(profile, n)),
  `PASS: ${total} passed, 0 failed, 0 skipped (${total} total)`,
].join('\n');

/* The browser example fetches ONE file, so it prints that file's numbers. The
   README uses validate.json, and saying so is the point of the example. */
const validateCount = perFile.get('validate.json');
const browserBlock = [
  line('0.1', validateCount),
  `PASS: ${validateCount} passed, 0 failed, 0 skipped (${validateCount} total)`,
].join('\n');

{
  const path = 'packages/payvol-conformance/README.md';
  const source = readFileSync(at(path), 'utf8');
  const blocks = [...source.matchAll(/```\n( {2}profile [\s\S]*?)```/g)];
  if (blocks.length !== 2) {
    throw new Error(`expected 2 summary blocks in ${path}, found ${blocks.length}`);
  }
  let next = source;
  next = next.replace(blocks[0][1], suiteBlock + '\n');
  next = next.replace(blocks[1][1], browserBlock + '\n');
  settle('conformance README', path, next);
}

// --- 2. the SPEC copy that ships inside @payvol/core ------------------------

settle('core SPEC copy', 'packages/payvol-core/SPEC.md', readFileSync(at('SPEC.md'), 'utf8'));

// --- report -----------------------------------------------------------------

if (check) {
  if (drift.length > 0) {
    console.error('Packaged documentation has drifted from its source:\n');
    for (const d of drift) console.error(`  ${d}`);
    console.error('\nRun `node tools/sync-packaged-docs.mjs` and commit the result.');
    process.exit(1);
  }
  console.log(`packaged docs match their source (${total} vectors, SPEC copy identical)`);
} else if (wrote.length === 0) {
  console.log(`already in sync (${total} vectors, SPEC copy identical)`);
} else {
  for (const path of wrote) console.log(`wrote ${path}`);
}
