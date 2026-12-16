/**
 * The Search Console verification file ships, byte for byte, on every build.
 *
 * WHY THIS TEST EXISTS. Verification is not a handshake that completes. Google
 * refetches the file and REVOKES the property when it stops matching, and it
 * does so silently: nothing here would fail, no page would break, and the first
 * symptom is a Search Console that has quietly forgotten the domain. So the
 * file needs a guard that outlives whoever remembers why it is there. A comment
 * asking a future reader not to tidy up an unreferenced 53-byte file at the
 * site root is not that guard. This is.
 *
 * THE FAILURE IT IS ACTUALLY SHAPED AROUND is not deletion, which someone would
 * at least think about. It is an editor adding a trailing newline on save, or a
 * formatter adding a BOM. Both leave a file that looks completely correct in
 * every viewer and every diff, and both break verification, because Google
 * compares bytes. That is why the assertions are on the LENGTH and the HASH
 * rather than on `toContain`.
 *
 * IT READS `dist`, not `public`: what ships is what Google fetches. `public` is
 * checked too and without a build, because a missing source file should fail
 * everywhere rather than only where someone has built first.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GOOGLE_VERIFICATION_FILE,
  GOOGLE_VERIFICATION_BODY,
  GOOGLE_VERIFICATION_BYTES,
  GOOGLE_VERIFICATION_SHA256,
} from './google-verification';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const DIST = join(SITE, 'dist');
const built = existsSync(DIST);

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

describe('the Google verification constants describe themselves consistently', () => {
  /* The pinned hash and the pinned body check each other. Either one drifting
     on its own is the mistake this catches; a derived hash would agree with a
     body that had picked up a newline. */
  it('the pinned hash is the hash of the pinned body', () => {
    expect(sha256(Buffer.from(GOOGLE_VERIFICATION_BODY, 'utf8'))).toBe(GOOGLE_VERIFICATION_SHA256);
  });

  it('the pinned body is the pinned number of bytes', () => {
    expect(Buffer.byteLength(GOOGLE_VERIFICATION_BODY, 'utf8')).toBe(GOOGLE_VERIFICATION_BYTES);
  });

  it('the body names the file, which is the form Search Console issues', () => {
    expect(GOOGLE_VERIFICATION_BODY).toBe(`google-site-verification: ${GOOGLE_VERIFICATION_FILE}`);
  });
});

describe('the verification file is in the source tree', () => {
  const source = join(SITE, 'public', GOOGLE_VERIFICATION_FILE);

  it('exists at the root of public/, so it builds to the root of the site', () => {
    expect(existsSync(source)).toBe(true);
  });

  it('is the exact bytes Google issued', () => {
    const bytes = readFileSync(source);
    expect(bytes.byteLength).toBe(GOOGLE_VERIFICATION_BYTES);
    expect(sha256(bytes)).toBe(GOOGLE_VERIFICATION_SHA256);
  });

  it('has no trailing newline and no BOM', () => {
    const bytes = readFileSync(source);
    expect(bytes.at(-1)).not.toBe(0x0a);
    expect(bytes.at(-1)).not.toBe(0x0d);
    expect(bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(false);
  });
});

describe.skipIf(!built)('the verification file is in what shipped', () => {
  const shipped = join(DIST, GOOGLE_VERIFICATION_FILE);

  it('is copied to the root of dist', () => {
    expect(existsSync(shipped)).toBe(true);
  });

  it('is copied unchanged: same length, same hash', () => {
    const bytes = readFileSync(shipped);
    expect(bytes.byteLength).toBe(GOOGLE_VERIFICATION_BYTES);
    expect(sha256(bytes)).toBe(GOOGLE_VERIFICATION_SHA256);
  });

  it('is byte-identical to the source, so no build step rewrote it', () => {
    expect(
      readFileSync(shipped).equals(readFileSync(join(SITE, 'public', GOOGLE_VERIFICATION_FILE))),
    ).toBe(true);
  });
});

describe('the holding build keeps it', () => {
  /*
   * `build:holding` removes every page that is not the curtain. Before this
   * file existed it had never seen a non-index `.html` at the dist ROOT, and
   * trimming that filename to get its directory yields `dist/` itself: the
   * first holding build after adding this file deleted the entire output and
   * then crashed. The curtain must also not drop the verification, or putting
   * the curtain up would un-verify the domain.
   */
  const prune = readFileSync(join(SITE, 'scripts', 'prune-unreferenced.mjs'), 'utf8');

  it('reads the filename from this module rather than repeating it', () => {
    expect(prune).toContain('GOOGLE_VERIFICATION_FILE');
    expect(prune).toContain('google-verification.ts');
  });

  it('never removes a root-level page by trimming its filename to dist/', () => {
    expect(prune).toContain("rel.includes('/')");
  });
});
