/**
 * QR and link payloads for Payvol artifacts (ARCHITECTURE.md §2).
 *
 * Both payloads are plain strings; rendering (a QR symbol, an anchor tag) is
 * left to the host application. The payload is always the normalized `canton:`
 * URI produced by `@payvol/core`, so scanning or clicking round-trips through
 * `decode()` losslessly (ADR-0010, ADR-0015).
 *
 * @packageDocumentation
 */

import { decode, encode } from '@payvol/core';
import type { Payvol } from '@payvol/core';

/**
 * Normalize any accepted input to the canonical `canton:` URI string.
 *
 * - A {@link Payvol} object is encoded with `encode()`.
 * - A string is parsed with `decode()` (which also accepts the `web+canton:`
 *   alias, ADR-0010) and re-encoded, so the result is always the normalized
 *   native form. Throws `PayvolError` if the string is not a valid Payvol URI.
 */
export function normalizeToUri(input: Payvol | string): string {
  if (typeof input === 'string') return encode(decode(input));
  return encode(input);
}

/**
 * The exact string payload to put in a QR code for this Payvol request.
 *
 * This is the normalized `canton:` URI; no transformation (such as
 * upper-casing for QR alphanumeric mode) is applied, because RFC 3986
 * percent-encoding is case-sensitive in the encoded octets' meaning and the
 * URI must scan back byte-identical. Encode the string in QR byte mode.
 *
 * Rendering example with the `qrcode` npm package:
 * ```ts
 * import QRCode from 'qrcode';
 * import { qrPayload } from '@payvol/qr';
 *
 * await QRCode.toCanvas(canvasElement, qrPayload(payvol));
 * ```
 */
export function qrPayload(input: Payvol | string): string {
  return normalizeToUri(input);
}

/** Scheme form for {@link linkPayload} (see SPEC.md §4 and ADR-0002/ADR-0015). */
export type LinkScheme = 'canton' | 'web+canton';

/** Options for {@link linkPayload}. */
export interface LinkOptions {
  /**
   * `'canton'` (default): the native scheme placeholder per ADR-0002.
   * `'web+canton'`: the browser-registration alias; the only form a web
   * wallet can register via `navigator.registerProtocolHandler()` (Q1,
   * verified against the WHATWG HTML Standard; see `docs/RESEARCH-CANTON.md`).
   */
  scheme?: LinkScheme;
}

/**
 * The href string for a Payvol payment link.
 *
 * Defaults to the native `canton:` form. Pass `{ scheme: 'web+canton' }` for
 * pages that target browser-registered handlers; `decode()` accepts both
 * forms as input (ADR-0010), so either link round-trips.
 */
export function linkPayload(input: Payvol | string, options?: LinkOptions): string {
  const uri = normalizeToUri(input);
  if (options?.scheme === 'web+canton') return `web+${uri}`;
  return uri;
}
