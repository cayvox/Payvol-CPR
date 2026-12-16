/**
 * **DRAFT** canonicalisation, digest, and signature input for profile
 * `0.2-draft` (ADR-0038, ADR-0039, ADR-0040).
 *
 * Three things change from v0.1, and each is a deliberate break:
 *
 * 1. **The digest covers the payload only.** v0.1 canonicalised one flat object
 *    that included `signer`, so attaching a signer changed the digest — signing
 *    an existing request produced a different artifact identity. Here the
 *    envelope lives outside the payload, so a payload signed and unsigned share
 *    a digest (ADR-0038).
 * 2. **Domain separation.** v0.1 hashed the JCS bytes raw
 *    (`sha256(utf8(canonical))`), so a digest carried no statement of what it was
 *    a digest *of*. Two different structures that happened to canonicalise
 *    identically would collide, and a payload digest could be replayed as a
 *    signature input. Both pre-images are now tagged and length-framed (ADR-0039).
 * 3. **Unknown keys are rejected, not dropped.** v0.1's projection was an
 *    allow-list that silently discarded anything outside it, so
 *    `canonical({...base})` and `canonical({...base, evil: 1})` were byte-identical
 *    and the digest was not a content pin. Here canonicalisation runs over a
 *    payload that validation has already proved closed, so the digest pins the
 *    whole content (ADR-0040).
 *
 * @packageDocumentation
 */

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';

import { PayvolError } from '../types';
import { assertWellFormedUnicode } from '../canonical';
import type { EnvelopeContext, PayvolPayload } from './types';

/**
 * Domain tag for the payload digest pre-image.
 *
 * Carries the profile version, so a 0.2 digest can never equal a digest computed
 * under another profile over the same bytes. This is the versioned pre-image
 * v0.1 lacked, and it is why v0.1 digests cannot be migrated — they were
 * computed with no domain at all.
 */
export const DIGEST_DOMAIN = 'payvol.digest.payload.v0.2-draft';

/**
 * Domain tag for the signature input. Distinct from {@link DIGEST_DOMAIN} so a
 * payload digest can never be presented as something that was signed, nor a
 * signature input mistaken for a content digest.
 */
export const SIGNATURE_DOMAIN = 'payvol.signature.envelope.v0.2-draft';

/** Four-byte big-endian length prefix. */
function u32be(n: number): Uint8Array {
  return new Uint8Array([(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff]);
}

/**
 * Concatenate a domain tag and its components, each length-prefixed.
 *
 * Length framing, not a separator byte: with a separator, a component that
 * happened to contain that byte could be split differently and two distinct
 * inputs could produce one pre-image. Framing makes the parse unambiguous, which
 * is the entire point of domain separation.
 */
function framed(domain: string, parts: readonly Uint8Array[]): Uint8Array {
  const tag = utf8ToBytes(domain);
  const chunks: Uint8Array[] = [u32be(tag.length), tag];
  for (const part of parts) {
    chunks.push(u32be(part.length), part);
  }
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/**
 * JCS (RFC 8785) over the payload, **whole**.
 *
 * Unlike v0.1's `projectForCanonical` this is not an allow-list projection: the
 * payload is canonicalised as given, `undefined`-valued optionals aside (JCS
 * omits those). Closing the key set is validation's job
 * ({@link validatePayload}), which must run first — that division is what makes
 * the digest a content pin (ADR-0040).
 *
 * @throws {@link PayvolError} `MALFORMED` if the payload is not canonicalizable.
 */
export function toCanonicalPayload(payload: PayvolPayload): string {
  // Same rule for both profiles (audit F05, RFC 8785 §3.2.2.2).
  assertWellFormedUnicode(payload);
  const canonical = canonicalize(payload);
  /* v8 ignore next 3 -- defensive: a validated payload is always a plain object */
  if (canonical === undefined) {
    throw new PayvolError('MALFORMED', 'payload is not canonicalizable');
  }
  return canonical;
}

/**
 * The payload digest: `SHA-256( frame(DIGEST_DOMAIN, [ JCS(payload) ]) )`,
 * lowercase hex.
 *
 * Identical for a payload whether or not an envelope is later attached, which is
 * the property that makes it usable as a content pin (ADR-0038).
 */
export function payloadDigest(payload: PayvolPayload): string {
  const canonical = utf8ToBytes(toCanonicalPayload(payload));
  return bytesToHex(nobleSha256(framed(DIGEST_DOMAIN, [canonical])));
}

/**
 * The bytes an envelope signs:
 * `frame(SIGNATURE_DOMAIN, [ JCS(context), payloadDigest ])`.
 *
 * The envelope's context is bound into the signature input, so a signature
 * cannot be lifted off one envelope and re-presented inside another that claims a
 * different signer, key, or time (ADR-0039). The digest enters as its hex bytes,
 * which is what a verifier has in hand.
 *
 * This function does **not** sign or verify: the Canton external-party
 * key/signature scheme is OPEN (ROADMAP §6, M1). It defines the input those
 * operations will take, which is the part that must be pinned by a vector now so
 * a second implementation cannot diverge later.
 */
export function signatureInput(context: EnvelopeContext, digest: string): Uint8Array {
  const canonicalContext = canonicalize(context);
  /* v8 ignore next 3 -- defensive: a validated context is always a plain object */
  if (canonicalContext === undefined) {
    throw new PayvolError('MALFORMED', 'envelope context is not canonicalizable');
  }
  return framed(SIGNATURE_DOMAIN, [utf8ToBytes(canonicalContext), utf8ToBytes(digest)]);
}

/** Lowercase hex of {@link signatureInput}, for vectors and diagnostics. */
export function signatureInputHex(context: EnvelopeContext, digest: string): string {
  return bytesToHex(signatureInput(context, digest));
}
