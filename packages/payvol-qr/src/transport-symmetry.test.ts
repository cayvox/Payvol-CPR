/**
 * What this package writes, this package reads back (A09).
 *
 * The NDEF parser refuses a URI character in `0x00..0x1f` or `0x7f` — RFC 3986
 * admits none of them unescaped (audit F06). The encoder checked only
 * `<= 0x1f`, so `0x7f` was WRITTEN into a record its own parser then rejected
 * as `MALFORMED`: a tag this library produced, that this library could not
 * read.
 *
 * The rule is one rule, so it is stated once and tested from both sides. This
 * file walks the whole single-byte range rather than the one character the
 * review happened to find: for every code point, the encoder and the parser
 * must agree about whether it belongs in a URI.
 */
import { describe, expect, it } from 'vitest';

import { PayvolError } from '@payvol/core';

import { ndefUriRecord, parseNdefUriRecord } from './ndef';

/**
 * A transaction URI carrying the character, handed to the encoder directly.
 *
 * The transaction url is the one field emitted VERBATIM (SPEC.md §4.2). Every
 * transfer field goes through `percentEncode`, which turns a control byte into
 * `%XX` before the encoder ever sees it — which is why the encoder's own
 * comment said its check "cannot fire for well-formed input", and why the
 * review reached it through a url.
 */
const uriWith = (ch: string): string => `canton:https://pay.example.com/a${ch}b`;

const encodes = (uri: string): { ok: boolean; bytes?: Uint8Array } => {
  try {
    return { ok: true, bytes: ndefUriRecord(uri) };
  } catch (error) {
    expect(error).toBeInstanceOf(PayvolError);
    return { ok: false };
  }
};

const parses = (bytes: Uint8Array): boolean => {
  try {
    parseNdefUriRecord(bytes);
    return true;
  } catch {
    return false;
  }
};

describe('the encoder and the parser accept exactly the same characters', () => {
  const codePoints = Array.from({ length: 0x100 }, (_, i) => i);

  it.each(codePoints.map((c) => [`U+${c.toString(16).padStart(4, '0')}`, c]))(
    '%s: what the encoder writes, the parser reads',
    (_label, code) => {
      const written = encodes(uriWith(String.fromCodePoint(code)));
      if (!written.ok) return; // refusing is allowed; writing an unreadable record is not
      expect(parses(written.bytes!)).toBe(true);
    },
  );

  it('the DEL the review found is refused rather than written', () => {
    expect(encodes(uriWith('\u007f')).ok).toBe(false);
  });

  it('C0 controls are refused, as they always were', () => {
    for (let code = 0; code <= 0x1f; code++) {
      expect(encodes(uriWith(String.fromCodePoint(code))).ok).toBe(false);
    }
  });

  it('ordinary URI characters still round-trip byte for byte', () => {
    const uri = 'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=125.00';
    const bytes = ndefUriRecord(uri);
    expect(parseNdefUriRecord(bytes)).toBe(uri);
  });

  it('a percent-escaped control is data, not a control character', () => {
    const uri = 'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=1&message=a%7Fb';
    expect(parseNdefUriRecord(ndefUriRecord(uri))).toBe(uri);
  });
});

describe('a lone surrogate never becomes NDEF bytes', () => {
  const LONE = ['\ud800', '\udc00', 'a\ud800b', '\udc00\ud800', '\udbff'];

  it.each(LONE.map((s, i) => [`shape ${i + 1}`, s]))(
    'the encoder refuses %s rather than writing U+FFFD',
    (_label, bad) => {
      let bytes: Uint8Array | undefined;
      try {
        bytes = ndefUriRecord(`canton:https://pay.example.com/${bad}`);
      } catch (error) {
        expect(error).toBeInstanceOf(PayvolError);
        return;
      }
      // If it did encode, it must not have substituted a replacement character.
      expect([...bytes]).not.toEqual(expect.arrayContaining([0xef, 0xbf, 0xbd]));
      throw new Error('expected a refusal for an unpaired surrogate');
    },
  );

  it('a valid surrogate pair still round-trips', () => {
    const uri =
      'canton:payee%3A%3A1220aabbcc?instrument=coin-xyz&amount=125.00&message=%F0%9F%98%80';
    expect(parseNdefUriRecord(ndefUriRecord(uri))).toBe(uri);
  });
});
