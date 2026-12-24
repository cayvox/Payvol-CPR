/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Verify sample. Everything above the marker is what the reader already has
 * and is not rendered; everything below it is the sample, typechecked against
 * the package by `astro check` like any other source file.
 */
declare const scanned: string;
declare const artifact: unknown;
declare const wallet: { present(request: unknown): void; refuse(code: string): void };
// ---- sample ----
import { validate } from '@payvol/core';
import { validateArtifact } from '@payvol/core/draft02';

// the canton: URI from a QR code, a link or an NFC tap
const result = validate(scanned);

if (result.valid) {
  result.warnings; // questionable, never a refusal
  result.signatureVerified; // 'absent' or 'not-checked'
  wallet.present(result.payvol);
} else {
  wallet.refuse(result.code); // for example 'EXPIRED'
}

// in the 0.2 draft this can give 'INVISIBLE_CHARACTER'
const draft = validateArtifact(artifact);
if (!draft.valid) wallet.refuse(draft.code);
