/**
 * The Google Search Console verification file, described once.
 *
 * WHAT IT IS. Search Console proves domain ownership by fetching one file at a
 * path it chooses and comparing the bytes to what it issued. The name and the
 * body are Google's, not ours: they are an EXTERNAL FACT copied from the
 * Search Console screen that issued them, and neither may be edited, tidied or
 * regenerated here. Changing either byte-for-byte un-verifies the property.
 *
 * WHY IT MUST NOT MOVE OR CHANGE. Verification is not a one-time handshake.
 * Google refetches the file periodically and REVOKES the property if it stops
 * matching, which takes the site out of Search Console silently and without an
 * error anyone here would see. So this is not a file that can be cleaned up
 * once verification succeeds, and `google-verification.test.ts` is what stops
 * that from happening by accident: it asserts the exact bytes ship in `dist`
 * on every build.
 *
 * WHY THE HASH IS PINNED RATHER THAN DERIVED. `SHA256` is written out rather
 * than computed from `BODY`, so the two check each other. A hash computed from
 * the body would agree with any body, including a body an editor had "fixed"
 * by appending a newline. That is the exact failure this guards: the file is
 * 53 bytes with NO trailing newline and NO BOM, and most editors will add one
 * of the two on save without saying so.
 *
 * The value here is the one Google issued, confirmed against the bytes served
 * live at https://payvol.xyz/google8c9b6d1925f423a7.html.
 */

/** The filename Google issued. Also the path it fetches, at the site root. */
export const GOOGLE_VERIFICATION_FILE = 'google8c9b6d1925f423a7.html';

/** The exact body Google issued: one line, no trailing newline, no BOM. */
export const GOOGLE_VERIFICATION_BODY = 'google-site-verification: google8c9b6d1925f423a7.html';

/** Byte length of {@link GOOGLE_VERIFICATION_BODY}, stated so a test can pin it. */
export const GOOGLE_VERIFICATION_BYTES = 53;

/** SHA-256 of those exact bytes, lowercase hex. */
export const GOOGLE_VERIFICATION_SHA256 =
  '1a029af1f0e5b70654e438a35f7a4910b31df1e01fec7624d32402824f8cc290';
