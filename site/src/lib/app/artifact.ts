/**
 * One request object in, every representation out, computed by the packages.
 *
 * Create, Verify and Spec all go through here, so there is exactly one place
 * where a Payvol artifact is turned into a URI, a canonical document, a digest
 * and a QR payload, and exactly one place that checks the four agree.
 *
 * Nothing in this module hard-codes a length, a digest, a QR version or an
 * encode time. Every one of those is measured from the output.
 */
import { encode, decode, toCanonical, sha256, validate } from '@payvol/core';
import type { Payvol, TransferPayvol } from '@payvol/core';
import { qrPayload } from '@payvol/qr';

export interface Artifact {
  /** The object the packages were given. */
  payvol: Payvol;
  /** `canton:` URI, from `encode`. */
  uri: string;
  /** Canonical JSON, from `toCanonical` (JCS, RFC 8785). */
  canonical: string;
  /** sha256 of the canonical bytes, hex. */
  digest: string;
  /** What a QR symbol would carry, from `qrPayload`. */
  qr: string;
  /** URI length in BYTES, not characters: a QR encodes bytes. */
  uriBytes: number;
  /** Wall-clock milliseconds for the encode path, measured not estimated. */
  encodeMs: number;
}

/**
 * The four-way agreement, which is the assertion BUILD-PROMPT section 6 asks
 * for on Create and Verify.
 *
 * It is not decoration. Each of the four representations is produced by a
 * different code path, and a change that breaks one of them without breaking
 * the others is exactly the class of bug a wallet implementer would hit and we
 * would not.
 */
export interface Agreement {
  /** `decode(encode(x))` gives back the same object. */
  uriRoundTrips: boolean;
  /** The decoded object re-canonicalizes to the same canonical document. */
  canonicalStable: boolean;
  /** The re-canonicalized document has the same digest. */
  digestStable: boolean;
  /** `qrPayload` is byte for byte the URI. */
  qrEqualsUri: boolean;
  /** All four, which is the only value a screen should show. */
  ok: boolean;
}

/** Build every representation, measuring the encode rather than guessing it. */
export async function buildArtifact(payvol: Payvol): Promise<Artifact> {
  const started = performance.now();
  const uri = encode(payvol);
  const canonical = toCanonical(payvol);
  const digest = await sha256(canonical);
  const encodeMs = performance.now() - started;

  return {
    payvol,
    uri,
    canonical,
    digest,
    qr: qrPayload(payvol),
    uriBytes: new TextEncoder().encode(uri).length,
    encodeMs,
  };
}

/** Check the four representations agree. Every field is computed, none assumed. */
export async function checkAgreement(a: Artifact): Promise<Agreement> {
  let uriRoundTrips = false;
  let canonicalStable = false;
  let digestStable = false;

  try {
    const back = decode(a.uri);
    // JCS gives a deterministic serialisation, so comparing canonical documents
    // compares the objects without needing a deep-equal of our own.
    const backCanonical = toCanonical(back);
    uriRoundTrips = backCanonical === toCanonical(a.payvol);
    canonicalStable = backCanonical === a.canonical;
    digestStable = (await sha256(backCanonical)) === a.digest;
  } catch {
    // a decode failure is itself the answer: the three stay false
  }

  const qrEqualsUri = a.qr === a.uri;

  return {
    uriRoundTrips,
    canonicalStable,
    digestStable,
    qrEqualsUri,
    ok: uriRoundTrips && canonicalStable && digestStable && qrEqualsUri,
  };
}

/**
 * The QR symbol version that fits a payload, from the byte count.
 *
 * Table from ISO/IEC 18004 for byte mode at error correction level M, which is
 * the level the app renders at. Only the versions the app can reach are listed;
 * anything past the last entry is reported as not fitting rather than guessed.
 *
 * This is a lookup of a published table, not a measurement, so it is the one
 * place a value is written down. It is checked against the rendered symbol at
 * runtime: `qrVersionFor` is compared to what the QR library actually produced,
 * and they must agree.
 */
const BYTE_CAPACITY_ECC_M: readonly number[] = [
  14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666,
  711, 779, 857, 911, 997, 1059, 1125, 1190, 1264, 1370, 1452, 1538, 1628, 1722, 1809, 1911, 1989,
  2099, 2213, 2331,
];

/** The smallest version that fits, or null when the payload is too large. */
export function qrVersionFor(bytes: number): number | null {
  const index = BYTE_CAPACITY_ECC_M.findIndex((capacity) => bytes <= capacity);
  return index === -1 ? null : index + 1;
}

/** The largest payload the app will put in a symbol, from the same table. */
export const QR_MAX_BYTES = BYTE_CAPACITY_ECC_M[BYTE_CAPACITY_ECC_M.length - 1] as number;

/**
 * NDEF capacity for the "safe to write to a tag" check.
 *
 * 8192 is the NTAG216 user memory figure the design source quotes. It is a
 * property of one tag part, not of the standard, so it is named as that here
 * rather than presented as a limit of NFC.
 */
export const NTAG216_USER_BYTES = 8192;

/** Re-exported so a screen never imports the package twice under two names. */
export { validate, decode, encode, toCanonical, sha256 };
export type { Payvol, TransferPayvol };
