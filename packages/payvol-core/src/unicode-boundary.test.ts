/**
 * A lone surrogate is refused wherever a string becomes UTF-8 (A06, A06-b).
 *
 * A lone UTF-16 surrogate is not a character and has no UTF-8 encoding. Two
 * places in this package already knew that — `canonicalize` (F05) and
 * `percentDecode` (F02) — and each learned it separately, from the finding that
 * showed it. The third review found the two that had not:
 *
 *   - `validate()` and `validateArtifact()` called `message: '\ud800'` VALID,
 *     and `toCanonical()` on that same validated payload threw (A06);
 *   - `percentEncode()` handed it to `TextEncoder`, which substitutes U+FFFD,
 *     so `encode()` produced a URI that decoded to a DIFFERENT artifact —
 *     silently, with nothing in the output to show what was lost (A06-b). That
 *     is the same corruption F02 fixed on the decode side, still live on the
 *     encode side.
 *
 * So this is a test over the boundary rather than over those two call sites:
 * every entry point that admits a value as valid, or turns one into UTF-8
 * bytes, refuses every shape of unpaired surrogate — and none of them touches
 * valid Unicode, which is the other half of the rule. Refusing is not the same
 * as replacing, and a character blacklist is not the same as a well-formedness
 * rule.
 */
import { describe, expect, it } from 'vitest';

import { toCanonical } from './canonical';
import { toCanonicalPayload } from './draft02/canonical';
import { validateArtifact } from './draft02/validate';
import type { Payvol } from './types';
import { PayvolError } from './types';
import { decode, encode, percentDecode, percentEncode } from './uri';
import { validate } from './validate';

/** Every shape an unpaired surrogate takes. */
const LONE: Record<string, string> = {
  'lone high': '\ud800',
  'lone low': '\udc00',
  'high at the end': 'ab\ud800',
  'low at the start': '\udc00ab',
  'high between letters': 'a\ud800b',
  'reversed pair, low then high': '\udc00\ud800',
  'two highs': '\ud800\ud800',
  'two lows': '\udc00\udc00',
  'the last high, alone': '\udbff',
  'the last low, alone': '\udfff',
  'a valid pair followed by a lone high': '😀\ud800',
};

/** Valid Unicode the rule must leave completely alone. */
const VALID: Record<string, string> = {
  ascii: 'INV-2026-0042',
  'a valid surrogate pair (emoji)': '😀',
  'Turkish text': 'İstanbul ödeme',
  'an astral character': '𝄞',
  'a combining mark': 'é',
  'two pairs in a row': '😀😁',
};

/** Characters RFC 3986 admits nowhere in a URI unescaped. */
const CONTROLS: Record<string, string> = {
  NUL: '\u0000',
  'unit separator, 0x1f': '\u001f',
  DEL: '\u007f',
  'line feed': '\n',
};

const transfer = (message: string): Record<string, unknown> => ({
  version: '0.1',
  type: 'transfer',
  recipient: 'payee::1220aabbcc',
  instrument: 'coin-xyz',
  amount: '125.00',
  message,
});

/*
 * `draft` carries a fixed expiry, so it is judged at a fixed moment: the day this
 * file was written (cc619cb, 2026-09-12). Against the wall clock it would go
 * invalid on 2027-01-01, and the "accepts" cases below would then fail for a
 * reason that has nothing to do with Unicode.
 */
const CLOCK = { now: new Date('2026-09-12T00:00:00Z') };

const draft = (reference: string): Record<string, unknown> => ({
  version: '0.2-draft',
  type: 'transfer',
  executionScope: { network: 'canton-devnet', synchronizerPolicy: 'any' },
  payee: { party: 'payvol-demo-recipient::1220ffff' },
  requestedReceive: {
    instrument: { admin: 'DSO::1220be58', id: 'Amulet' },
    amount: '100',
    destination: { owner: 'payvol-demo-recipient::1220ffff', provider: 'DSO::1220be58', id: '' },
  },
  securityRequirement: { mode: 'unsignedAllowed', allowedSuites: ['ed25519-raw'] },
  expiry: '2027-01-01T00:00:00Z',
  reference,
});

const validPayload = (message: string): Payvol => {
  const r = validate(transfer(message));
  if (!r.valid) throw new Error(`fixture is not valid: ${r.code} ${r.message}`);
  return r.payvol;
};

describe('a lone surrogate never reads as valid', () => {
  it.each(Object.entries(LONE))('validate() refuses %s, by name', (_label, bad) => {
    const r = validate(transfer(bad));
    expect(r.valid).toBe(false);
    if (r.valid) return;
    expect(r.code).toBe('MALFORMED');
    expect(r.message).toMatch(/surrogate/i);
  });

  it.each(Object.entries(LONE))('validateArtifact() refuses %s, by name', (_label, bad) => {
    const r = validateArtifact({ payload: draft(bad) }, CLOCK);
    expect(r.valid).toBe(false);
    if (r.valid) return;
    expect(String(r.message ?? '')).toMatch(/surrogate/i);
  });

  it.each(Object.entries(LONE))('a surrogate in a KEY is refused too, %s', (_label, bad) => {
    expect(validate({ ...transfer('ok'), [bad]: 'x' }).valid).toBe(false);
  });
});

describe('a lone surrogate never becomes bytes', () => {
  const throwsMalformed = (attempt: () => unknown): void => {
    try {
      attempt();
    } catch (error) {
      expect(error).toBeInstanceOf(PayvolError);
      expect((error as PayvolError).code).toBe('MALFORMED');
      return;
    }
    throw new Error('expected a refusal, got a value');
  };

  it.each(Object.entries(LONE))('percentEncode() refuses %s', (_label, bad) => {
    throwsMalformed(() => percentEncode(bad));
  });

  it.each(Object.entries(LONE))('percentDecode() refuses %s', (_label, bad) => {
    throwsMalformed(() => percentDecode(bad));
  });

  it.each(Object.entries(LONE))('encode() refuses %s in a transfer', (_label, bad) => {
    throwsMalformed(() => encode(transfer(bad) as unknown as Payvol));
  });

  it.each(Object.entries(LONE))('encode() refuses %s in a transaction url', (_label, bad) => {
    throwsMalformed(() =>
      encode({
        version: '0.1',
        type: 'transaction',
        url: `https://pay.example.com/${bad}`,
      } as unknown as Payvol),
    );
  });

  it.each(Object.entries(LONE))('toCanonical() refuses %s', (_label, bad) => {
    throwsMalformed(() => toCanonical(transfer(bad) as unknown as Payvol));
  });

  it.each(Object.entries(LONE))('toCanonicalPayload() refuses %s', (_label, bad) => {
    throwsMalformed(() => toCanonicalPayload(draft(bad) as never));
  });
});

describe('nothing is ever silently replaced', () => {
  it.each(Object.entries(LONE))('%s never becomes U+FFFD anywhere', (_label, bad) => {
    const attempts: (() => unknown)[] = [
      () => percentEncode(bad),
      () => encode(transfer(bad) as unknown as Payvol),
      () => toCanonical(transfer(bad) as unknown as Payvol),
    ];
    for (const attempt of attempts) {
      let out: unknown;
      try {
        out = attempt();
      } catch {
        continue; // refusing is the rule
      }
      throw new Error(`produced output for a lone surrogate: ${JSON.stringify(out)}`);
    }
  });
});

describe('valid Unicode is untouched, and round-trips', () => {
  it.each(Object.entries(VALID))('validate() accepts %s', (_label, good) => {
    expect(validate(transfer(good)).valid).toBe(true);
  });

  it.each(Object.entries(VALID))('validateArtifact() accepts %s', (_label, good) => {
    expect(validateArtifact({ payload: draft(good) }, CLOCK).valid).toBe(true);
  });

  it.each(Object.entries(VALID))('percentEncode/percentDecode round-trip %s', (_label, good) => {
    expect(percentDecode(percentEncode(good))).toBe(good);
  });

  it.each(Object.entries(VALID))('decode(encode(x)) is x for %s', (_label, good) => {
    const payvol = validPayload(good);
    expect(decode(encode(payvol))).toEqual(payvol);
  });

  it.each(Object.entries(VALID))('toCanonical() accepts %s', (_label, good) => {
    expect(() => toCanonical(validPayload(good))).not.toThrow();
  });

  it('the two profiles keep their own field rules, and this rule does not merge them', () => {
    /*
     * U+FEFF is well-formed Unicode, so the surrogate rule says nothing about
     * it — and the two profiles disagree about it on purpose. 0.1 carries it (a
     * BOM a decoder once dropped is vector `uri-decode-0007`); the draft
     * refuses it as INVISIBLE_CHARACTER, because a payer cannot review a
     * character they cannot see. One blacklist applied to every field would
     * have flattened that difference, which is not what this fix is.
     */
    const bom = '\ufeff';
    expect(validate(transfer(bom)).valid).toBe(true);
    const draftResult = validateArtifact({ payload: draft(bom) }, CLOCK);
    expect(draftResult.valid).toBe(false);
    if (draftResult.valid) return;
    expect(draftResult.code).toBe('INVISIBLE_CHARACTER');
  });
});

describe('a control character is not a URI character', () => {
  it.each(Object.entries(CONTROLS))(
    'validate() refuses %s in a transaction url, by name',
    (_label, bad) => {
      const r = validate({
        version: '0.1',
        type: 'transaction',
        url: `https://pay.example.com/a${bad}b`,
      });
      expect(r.valid).toBe(false);
      if (r.valid) return;
      expect(r.code).toBe('MALFORMED');
      expect(r.message).toMatch(/control character/i);
    },
  );

  it('an ordinary https url still validates', () => {
    expect(
      validate({ version: '0.1', type: 'transaction', url: 'https://pay.example.com/r/1' }).valid,
    ).toBe(true);
  });

  it('a percent-encoded control in a url is not a raw control', () => {
    expect(
      validate({ version: '0.1', type: 'transaction', url: 'https://pay.example.com/a%7Fb' }).valid,
    ).toBe(true);
  });

  it('a control character in a transfer field is percent-escaped, not refused', () => {
    // Only the transaction url is emitted verbatim (SPEC.md §4.2). Transfer
    // fields go through percentEncode, which escapes a control into %XX, so the
    // URI grammar is satisfied and there is nothing to refuse.
    const r = validate(transfer('a\u0001b'));
    expect(r.valid).toBe(true);
    if (!r.valid) return;
    expect(encode(r.payvol)).toContain('%01');
    const back = decode(encode(r.payvol));
    expect(back.type).toBe('transfer');
    if (back.type !== 'transfer') return;
    expect(back.message).toBe('a\u0001b');
  });
});
