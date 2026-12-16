/**
 * Canonical JSON for Payvol (SPEC.md §5.2): signing, hashing, and equality use
 * **JCS (RFC 8785, JSON Canonicalization Scheme)** over the object **excluding**
 * the `signature` field.
 *
 * Per CONTRIBUTING.md, "Engineering standard" / SPEC.md §5.2 we MUST NOT hand-roll canonicalization: the
 * JCS implementation is the maintained `canonicalize` package (RFC 8785), and a
 * `json-canonical` conformance vector pins byte-equality + the digest.
 *
 * @packageDocumentation
 */

import { sha256 as nobleSha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import canonicalize from 'canonicalize';

import type { Payvol } from './types';
import { PayvolError } from './types';

/**
 * Field projection used for canonicalization. We canonicalize an explicit,
 * deterministic projection of the **known** Payvol fields (SPEC.md §5/§6), which:
 *  - **excludes `signature`** (SPEC.md §5.2 — the signer signs everything but it),
 *  - excludes `undefined`-valued optional fields, and
 *  - excludes unknown/extension keys (their handling is OPEN, post-v1, SPEC.md §5.1).
 *
 * JCS then sorts keys and serializes deterministically, so the result is the
 * exact byte string a requester signs.
 */
function projectForCanonical(payvol: Payvol): Record<string, unknown> {
  const out: Record<string, unknown> = { version: payvol.version, type: payvol.type };

  if (payvol.type === 'transfer') {
    out.recipient = payvol.recipient;
    out.instrument = payvol.instrument;
    const optional = [
      'amount',
      'reason',
      'reference',
      'expiry',
      'dueDate',
      'label',
      'message',
      'signer',
    ] as const;
    for (const key of optional) {
      if (payvol[key] !== undefined) out[key] = payvol[key];
    }
  } else {
    out.url = payvol.url;
    if (payvol.domains !== undefined) out.domains = payvol.domains;
    if (payvol.signer !== undefined) out.signer = payvol.signer;
  }
  return out;
}

/**
 * Refuse a value carrying an unpaired UTF-16 surrogate, anywhere inside it.
 *
 * RFC 8785 §3.2.2.2 requires a canonicalizer to reject invalid Unicode rather
 * than emit something for it. `canonicalize` does not: `toCanonical` with
 * `message: '\uD800'` produced canonical text and a SHA-256 over it (audit
 * F05). A lone surrogate is not a character, has no UTF-8 encoding, and what a
 * conforming implementation in another language does with it is refuse the
 * input. Two implementations that disagree about whether an artifact can be
 * canonicalized disagree about what was signed, which is the whole point of
 * having a canonical form.
 *
 * Exported so both profiles share one rule (SPEC.md §5.2, ADR-0037).
 *
 * @throws {@link PayvolError} `MALFORMED` naming the offending path.
 */
export function assertWellFormedUnicode(value: unknown, path = ''): void {
  if (typeof value === 'string') {
    for (let i = 0; i < value.length; i++) {
      const unit = value.charCodeAt(i);
      const isHigh = unit >= 0xd800 && unit <= 0xdbff;
      const isLow = unit >= 0xdc00 && unit <= 0xdfff;
      if (!isHigh && !isLow) continue;
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : Number.NaN;
      const paired = isHigh && next >= 0xdc00 && next <= 0xdfff;
      if (!paired) {
        throw new PayvolError(
          'MALFORMED',
          `${path === '' ? 'value' : path} contains an unpaired UTF-16 surrogate at index ${i}, ` +
            'which is not valid Unicode and cannot be canonicalized (RFC 8785 §3.2.2.2)',
        );
      }
      i++; // consume the low half of a valid pair
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertWellFormedUnicode(item, `${path}[${index}]`));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      assertWellFormedUnicode(key, path === '' ? key : `${path}.${key}`);
      assertWellFormedUnicode(item, path === '' ? key : `${path}.${key}`);
    }
  }
}

/**
 * Return the JCS (RFC 8785) canonical JSON for a Payvol, excluding `signature`
 * (SPEC.md §5.2). This is the exact byte string a requester signs over.
 *
 * @throws {@link PayvolError} `MALFORMED` if the projection is not canonicalizable.
 */
export function toCanonical(payvol: Payvol): string {
  const projected = projectForCanonical(payvol);
  assertWellFormedUnicode(projected);
  const canonical = canonicalize(projected);
  /* v8 ignore next 3 -- defensive: the projection is always a plain object, so JCS never returns undefined */
  if (canonical === undefined) {
    throw new PayvolError('MALFORMED', 'Payvol is not canonicalizable');
  }
  return canonical;
}

/**
 * Lowercase hex SHA-256 of a canonical JSON string (its UTF-8 bytes).
 *
 * Uses the audited, dependency-free `@noble/hashes` instead of `node:crypto`
 * so `@payvol/core` runs unchanged in browsers (ADR-0016; the playground
 * bundling surfaced the `node:crypto` import as node-only). Output equality
 * with the previous implementation is pinned by the `json-canonical`
 * conformance vectors.
 */
export function sha256(canonical: string): string {
  return bytesToHex(nobleSha256(utf8ToBytes(canonical)));
}

// TODO(OPEN: Canton key/sig scheme — M1): signature *verification* is intentionally
// not implemented here. `toCanonical` yields the exact bytes a signer signs, but the
// Canton external-party key/signature scheme (curve, encoding, PartyId↔key binding)
// is unverified (ROADMAP.md §6). Implementing verify now would require assuming that
// scheme, which violates the 0-varsayım rule. Deferred to M1 (SPEC.md §12 L2).
