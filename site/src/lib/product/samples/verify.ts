/* eslint-disable @typescript-eslint/no-unused-expressions */
/*
 * The Verify sample. Everything above the marker is what the reader already has
 * and is not rendered; everything below it is the sample, typechecked against
 * the package by `astro check` like any other source file.
 */
declare const scanned: string;
declare const wallet: { present(request: unknown): void; refuse(code: string): void };
// ---- sample ----
import { validate } from '@payvol/core';

// the canton: URI read from a QR code, a link or an NFC tap
const result = validate(scanned);

if (result.valid) {
  result.warnings; // what is questionable, never a refusal
  result.signatureVerified; // 'absent' | 'not-checked': no signature was verified
  wallet.present(result.payvol);
} else {
  wallet.refuse(result.code); // the rule that refused it, for example 'EXPIRED'
}
