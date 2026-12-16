/**
 * A committed evidence manifest describes the bytes that ship with it (R05).
 *
 * `fixtures/localnet-2026-09-12/sha256.json` was written, and then Prettier
 * reformatted the six raw ledger captures and the run summary beside it. All
 * seven hashes and byte counts then disagreed with the files they named.
 * Nothing was fabricated and no content changed — the same parsed content
 * produced the listed hashes under a different formatting — but a manifest that
 * does not describe what shipped is not an integrity manifest, and the only way
 * to find that out was to check.
 *
 * So it is checked, here and in CI, and this reads BYTES. Re-parsing before
 * comparing is exactly the move that hides the disagreement: the whole finding
 * was that the content matched and the bytes did not.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const DIR = fileURLToPath(new URL('../fixtures/localnet-2026-09-12/', import.meta.url));
const MANIFEST = 'sha256.json';

interface Entry {
  path: string;
  bytes: number;
  sha256: string;
}
const manifest = JSON.parse(readFileSync(join(DIR, MANIFEST), 'utf8')) as {
  algorithm: string;
  note: string;
  files: Entry[];
};
const committed = readdirSync(DIR)
  .filter((name) => name !== MANIFEST)
  .sort();

describe('the manifest and the directory describe each other', () => {
  it('covers every file that ships, and only those', () => {
    expect(manifest.files.map((f) => f.path).sort()).toEqual(committed);
  });

  it('does not cover itself, which it cannot', () => {
    expect(manifest.files.some((f) => f.path === MANIFEST)).toBe(false);
  });

  it('says which algorithm it used', () => {
    expect(manifest.algorithm).toBe('SHA-256');
  });
});

describe('every listed hash and byte count is the file on disk', () => {
  it.each(manifest.files.map((f) => [f.path, f] as const))('%s', (_path, entry) => {
    const bytes = readFileSync(join(DIR, entry.path));
    expect(statSync(join(DIR, entry.path)).size).toBe(entry.bytes);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(entry.sha256);
  });
});

describe('the evidence itself is what it claims to be', () => {
  it('every capture is readable JSON', () => {
    for (const name of committed) {
      expect(() => JSON.parse(readFileSync(join(DIR, name), 'utf8'))).not.toThrow();
    }
  });

  it('no key material is in any of it', () => {
    // These are ledger responses and a run summary. A private key in a
    // committed fixture is not a formatting problem.
    for (const name of committed) {
      const text = readFileSync(join(DIR, name), 'utf8');
      expect(text).not.toMatch(/-----BEGIN [A-Z ]*PRIVATE KEY-----/);
      expect(text).not.toMatch(/"privateKey"/);
      expect(text).not.toMatch(/"seed"/);
    }
  });
});
