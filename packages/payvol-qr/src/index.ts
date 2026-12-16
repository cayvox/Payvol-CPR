/**
 * `@payvol/qr`: QR / link / NFC payloads for Payvol artifacts, layered thinly
 * over `@payvol/core` (ARCHITECTURE.md §2). Pure and side-effect free: this
 * package only produces the exact payloads; rendering a QR symbol is left to
 * any maintained QR library (see {@link qrPayload} for a usage example), and
 * writing an NFC tag is left to the host platform's NFC API.
 *
 * @packageDocumentation
 */

import { SPEC_VERSION } from '@payvol/core';

/** The Payvol spec version these encodings target. */
export const QR_SPEC_VERSION = SPEC_VERSION;

export {
  normalizeToUri,
  qrPayload,
  linkPayload,
  type LinkScheme,
  type LinkOptions,
} from './payloads';

export { ndefUriRecord, parseNdefUriRecord, NDEF_URI_PREFIXES } from './ndef';
