/**
 * `canton:` URI encoding/decoding for Payvol artifacts (SPEC.md §4).
 *
 * Encoding/decoding is deterministic and round-trip stable over the
 * URI-expressible fields: `decode(encode(x))` deep-equals `x`, and
 * `encode(decode(s))` normalizes predictably.
 *
 * **Scope of the URI form (ADR-0010, this PR).** Per the SPEC §6 field table,
 * the URI carries only the transfer/transaction fields. `version` is implicit
 * (always {@link SPEC_VERSION}) and `signer`/`signature`/`domains` are
 * JSON-form-only — they are NOT serialized into, nor recovered from, a URI. The
 * normative form for a signed Payvol is the JSON object (SPEC.md §3/§5).
 *
 * @packageDocumentation
 */

import { assertWellFormedUnicode } from './canonical';
import type { Payvol, TransactionPayvol, TransferPayvol } from './types';
import { PayvolError, MAX_ARTIFACT_LENGTH, SPEC_VERSION } from './types';

const SCHEME = 'canton:';
/** Browser protocol-handler form (SPEC.md §4); accepted on decode, normalized to `canton:` on encode. */
const WEB_SCHEME = 'web+canton:';

/** The fixed, deterministic order of transfer query keys (mirrors SPEC.md §4.1). */
const TRANSFER_QUERY_KEYS = [
  'instrument',
  'amount',
  'reason',
  'reference',
  'expiry',
  'dueDate',
  'label',
  'message',
] as const satisfies ReadonlyArray<Exclude<keyof TransferPayvol, 'version' | 'type' | 'recipient'>>;

function isUnreservedByte(b: number): boolean {
  return (
    (b >= 0x41 && b <= 0x5a) || // A-Z
    (b >= 0x61 && b <= 0x7a) || // a-z
    (b >= 0x30 && b <= 0x39) || // 0-9
    b === 0x2d || // -
    b === 0x2e || // .
    b === 0x5f || // _
    b === 0x7e // ~
  );
}

const utf8Encoder = new TextEncoder();
/*
 * `ignoreBOM: true` is REQUIRED, and its name is the opposite of what it does.
 *
 * With the default `ignoreBOM: false`, TextDecoder CONSUMES a leading U+FEFF and
 * returns the string without it. `ignoreBOM: true` means "do not treat it as a
 * byte order mark", which is what a percent-decoder needs: it is decoding one
 * field value, not a file, so U+FEFF is data and deleting it is data loss.
 *
 * Found by the round-trip property, which failed roughly once in 100,000 cases
 * and shrank to:
 *
 *   {version:'0.1', type:'transfer', recipient:' ', instrument:' ', message:'\uFEFF'}
 *   round-tripped to the same object with message:''
 *
 * The encoder was correct throughout (it emits %EF%BB%BF), and URLSearchParams
 * and URL both round-trip the character; only this decoder dropped it. Because
 * the canonical form is computed over the decoded object, the loss CHANGED THE
 * IDENTIFIER across a URI round trip, which is why it is a correctness bug and
 * not a cosmetic one. `uri-decode` vector `uri-decode-0007` pins it.
 */
const utf8Decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/**
 * Strict RFC 3986 percent-encoding: every byte outside the unreserved set
 * (`A–Z a–z 0–9 - . _ ~`) is encoded as uppercase `%XX` over its UTF-8 bytes.
 * Deterministic, unlike the platform `encodeURIComponent` (which leaves
 * `!'()*` unescaped).
 */
export function percentEncode(input: string): string {
  /*
   * REFUSE, NEVER REPLACE (A06-b).
   *
   * `TextEncoder` substitutes U+FFFD for an unpaired surrogate, so this emitted
   * `%EF%BF%BD` for input it could not encode: `decode(encode(x))` came back a
   * DIFFERENT artifact, with a different canonical form and a different digest,
   * and nothing in the output said so. That is exactly the corruption F02 fixed
   * in `percentDecode`; the encode side never got the same rule, and the third
   * review measured it (A06-b).
   */
  assertWellFormedUnicode(input);
  let out = '';
  for (const byte of utf8Encoder.encode(input)) {
    out += isUnreservedByte(byte)
      ? String.fromCharCode(byte)
      : '%' + byte.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

/**
 * Inverse of {@link percentEncode}. `+` decodes literally to `+` (Payvol uses `%20`
 * for spaces, never `+`). Throws {@link PayvolError} `MALFORMED` on truncated or
 * non-hex escapes, or on invalid UTF-8.
 */
export function percentDecode(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; ) {
    const ch = input[i]!;
    if (ch === '%') {
      const hex = input.slice(i + 1, i + 3);
      if (hex.length !== 2 || !/^[0-9A-Fa-f]{2}$/.test(hex)) {
        throw new PayvolError('MALFORMED', `invalid percent-encoding at index ${i}`);
      }
      bytes.push(Number.parseInt(hex, 16));
      i += 3;
    } else {
      /*
       * ADVANCE BY CODE POINT, NOT BY CODE UNIT (audit F02).
       *
       * `input[i]` is one UTF-16 code unit, so an astral character arrived here
       * as its two surrogate halves and each was UTF-8 encoded on its own. A
       * lone surrogate has no UTF-8 encoding, `TextEncoder` substitutes U+FFFD
       * for it, and `percentDecode('😀')` returned `'\uFFFD\uFFFD'`: silent
       * corruption, with no error and nothing in the output to show what was
       * lost. Percent-encoded input was always fine, because those bytes never
       * take this branch; only raw Unicode did.
       *
       * A lone surrogate that is genuinely unpaired is refused rather than
       * quietly replaced, which is the same rule the canonicalizer applies
       * (RFC 8785 §3.2.2.2, audit F05).
       */
      const codePoint = input.codePointAt(i)!;
      if (codePoint >= 0xd800 && codePoint <= 0xdfff) {
        throw new PayvolError(
          'MALFORMED',
          `unpaired UTF-16 surrogate at index ${i}, which has no UTF-8 encoding`,
        );
      }
      const char = String.fromCodePoint(codePoint);
      for (const byte of utf8Encoder.encode(char)) bytes.push(byte);
      i += char.length;
    }
  }
  try {
    return utf8Decoder.decode(new Uint8Array(bytes));
  } catch {
    throw new PayvolError('MALFORMED', 'percent-encoded bytes are not valid UTF-8');
  }
}

/**
 * Serialize a Payvol to its `canton:` URI (SPEC.md §4). Throws {@link PayvolError} if a
 * structurally required field is missing. JSON-only fields (`signer`/`signature`/
 * `domains`) and `version` are intentionally omitted (see module note).
 */
export function encode(payvol: Payvol): string {
  /*
   * THE ENCODER ENFORCES THE SAME BOUND THE DECODER DOES (audit F04).
   *
   * `decode` refused anything over `MAX_ARTIFACT_LENGTH` and `encode` did not,
   * so a request that passed `validate` could be encoded into a URI that this
   * library's own reader rejects with `INPUT_TOO_LARGE`. The review's repro is
   * a `message` of 1000 CJK characters: valid JSON, valid Payvol, and a
   * percent-encoded URI three times over the limit. A payee would have got a QR
   * or a link back with no error and discovered at the till that no wallet
   * could read it.
   *
   * The two limits are the same number because they bound the same artifact.
   * The JSON form stays valid: what is refused here is the claim that this
   * particular request FITS THE URI TRANSPORT, which is a different question
   * and now has its own answer.
   */
  const uri =
    payvol.type === 'transfer'
      ? encodeTransfer(payvol)
      : payvol.type === 'transaction'
        ? encodeTransaction(payvol)
        : undefined;
  if (uri !== undefined) {
    if (uri.length > MAX_ARTIFACT_LENGTH) {
      throw new PayvolError(
        'INPUT_TOO_LARGE',
        `encoded uri is ${uri.length} chars, over the ${MAX_ARTIFACT_LENGTH} the transport ` +
          'accepts; the request is valid but does not fit a canton: URI',
      );
    }
    return uri;
  }
  // Defensive: untrusted callers may pass an unknown discriminant.
  throw new PayvolError(
    'UNKNOWN_TYPE',
    `unknown Payvol type: ${String((payvol as { type?: unknown }).type)}`,
  );
}

function encodeTransfer(payvol: TransferPayvol): string {
  if (!payvol.recipient)
    throw new PayvolError('MISSING_RECIPIENT', 'transfer requires a recipient');
  if (!payvol.instrument)
    throw new PayvolError('MISSING_INSTRUMENT', 'transfer requires an instrument');

  const query: string[] = [];
  for (const key of TRANSFER_QUERY_KEYS) {
    const value = payvol[key];
    if (value === undefined) continue;
    query.push(`${key}=${percentEncode(value)}`);
  }
  return `${SCHEME}${percentEncode(payvol.recipient)}?${query.join('&')}`;
}

function encodeTransaction(payvol: TransactionPayvol): string {
  if (!payvol.url) throw new PayvolError('MISSING_URL', 'transaction requires a url');
  /*
   * THE ONE FIELD THAT IS NOT PERCENT-ENCODED (A06-b, A09).
   *
   * The URL is emitted verbatim (SPEC.md §4.2), so it is the only way a raw
   * character reaches the URI without passing `percentEncode`. Both rules that
   * function applies therefore have to be applied here as well: a lone
   * surrogate has no UTF-8 encoding, and RFC 3986 §2 admits no control
   * character in a URI unescaped. `validate()` refuses both earlier; this is
   * for the caller who hands `encode()` an object it never saw.
   */
  assertWellFormedUnicode(payvol.url, 'url');
  const control = [...payvol.url].findIndex((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
  if (control !== -1) {
    throw new PayvolError(
      'MALFORMED',
      `url contains a control character at index ${control}, ` +
        'which RFC 3986 admits nowhere in a URI unescaped',
    );
  }
  return `${SCHEME}${payvol.url}`;
}

/**
 * Parse a `canton:` (or `web+canton:`) URI into a {@link Payvol} (SPEC.md §4).
 *
 * The type is inferred from the path: an `http(s)` URL ⇒ `transaction`, anything
 * else ⇒ `transfer` (SPEC.md §6). Unknown query keys are ignored (SPEC.md §5.1,
 * forward compatibility). Throws {@link PayvolError} on structural errors.
 */
export function decode(uri: string): Payvol {
  if (typeof uri !== 'string') throw new PayvolError('MALFORMED', 'uri must be a string');
  if (uri.length > MAX_ARTIFACT_LENGTH) {
    throw new PayvolError('INPUT_TOO_LARGE', `uri exceeds ${MAX_ARTIFACT_LENGTH} chars`);
  }

  const body = stripScheme(uri);

  // Dynamic Transaction Request: the path is an http(s) URL (SPEC.md §4.2/§6).
  // `http` is accepted structurally so validate() can flag BAD_URL_SCHEME.
  if (/^https?:\/\//i.test(body)) {
    return { version: SPEC_VERSION, type: 'transaction', url: body };
  }

  return decodeTransfer(body);
}

function stripScheme(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.startsWith(SCHEME)) return uri.slice(SCHEME.length);
  if (lower.startsWith(WEB_SCHEME)) return uri.slice(WEB_SCHEME.length);
  throw new PayvolError('MALFORMED', "uri must start with 'canton:' or 'web+canton:'");
}

function decodeTransfer(body: string): TransferPayvol {
  const queryStart = body.indexOf('?');
  const recipientRaw = queryStart === -1 ? body : body.slice(0, queryStart);
  const queryRaw = queryStart === -1 ? '' : body.slice(queryStart + 1);

  const recipient = percentDecode(recipientRaw);
  if (!recipient) throw new PayvolError('MISSING_RECIPIENT', 'transfer URI has no recipient');

  const fields = parseQuery(queryRaw);
  const instrument = fields.get('instrument');
  if (instrument === undefined) {
    throw new PayvolError('MISSING_INSTRUMENT', 'transfer URI has no instrument');
  }

  const payvol: TransferPayvol = {
    version: SPEC_VERSION,
    type: 'transfer',
    recipient,
    instrument,
  };
  // Assign optional fields only when present, preserving deterministic shape.
  for (const key of TRANSFER_QUERY_KEYS) {
    if (key === 'instrument') continue;
    const value = fields.get(key);
    if (value !== undefined) payvol[key] = value;
  }
  return payvol;
}

/** Parse `a=b&c=d` into a map, percent-decoding each value and keeping the first of any duplicate key. */
function parseQuery(query: string): Map<string, string> {
  const out = new Map<string, string>();
  if (query === '') return out;
  for (const pair of query.split('&')) {
    if (pair === '') continue;
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    const rawValue = eq === -1 ? '' : pair.slice(eq + 1);
    if (!out.has(key)) out.set(key, percentDecode(rawValue));
  }
  return out;
}
