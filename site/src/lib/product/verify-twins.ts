/**
 * Two references a reader cannot tell apart, and what the library says of each.
 *
 * Pure and small, because it runs in the visitor's browser: the payload comes
 * in from the page, which built and checked it, and nothing here imports the
 * fixtures. The invisible-character rule exists in the 0.2 draft only
 * (ADR-0051); the 0.1 `validate()` accepts every one of these, and the page
 * says so.
 */
import { validate } from '@payvol/core';
import { payloadDigest, validateArtifact, type PayvolPayload } from '@payvol/core/draft02';
import { toEncoderInput } from './request-shape';

export interface HiddenCharacter {
  id: string;
  char: string;
  /** `U+200B`, as the library's own message writes it. */
  point: string;
  name: string;
}

/**
 * What the visitor can hide after the last digit. All four draw nothing on
 * screen. The last one is refused by no rule, and stays on the list for that
 * reason: a page that offered only the ones that get caught would be implying
 * a protection the package does not give.
 */
export const HIDDEN: readonly HiddenCharacter[] = [
  { id: 'zwsp', char: '\u200B', point: 'U+200B', name: 'Zero width space' },
  { id: 'shy', char: '\u00AD', point: 'U+00AD', name: 'Soft hyphen' },
  { id: 'bom', char: '\uFEFF', point: 'U+FEFF', name: 'Byte order mark' },
  { id: 'nbsp', char: '\u00A0', point: 'U+00A0', name: 'No-break space' },
];

export type TwinAnswer = { digest: string } & (
  | { valid: true }
  | { valid: false; code: string; message: string }
);

/** Run the draft's own check over the same payload carrying another reference. */
export function checkReference(payload: PayvolPayload, reference: string, now: Date): TwinAnswer {
  const next = { ...payload, reference };
  const digest = payloadDigest(next);
  const r = validateArtifact({ payload: next }, { now });
  return r.valid
    ? { valid: true, digest }
    : { valid: false, digest, code: r.code, message: r.message };
}

/** An answer as a slip prints it: one word, and what the library returned. */
export interface Verdict {
  word: 'Refused' | 'Passes';
  code: string;
}
export function verdictOf(answer: TwinAnswer): Verdict {
  return answer.valid ? { word: 'Passes', code: 'valid' } : { word: 'Refused', code: answer.code };
}

/** What the draft's check does with the copy, said beside the reader's choice. */
export function aboutCopy(answer: TwinAnswer, picked: boolean): string {
  if (answer.valid)
    return picked ? 'It gets past the check too.' : 'The copy gets past the check too.';
  return `The 0.2 draft check refuses ${picked ? 'it' : 'the copy'}.`;
}

/**
 * The same invoice handed to the 0.1 `validate()`: `valid`, or the code of the
 * rule that refused it. A warning would be a third answer the page has no words
 * for, so it is returned as its own code and never folded into `valid`.
 */
export function checkReference01(payload: PayvolPayload, reference: string, now: Date): string {
  const { instrument, amount } = payload.requestedReceive;
  const r = validate(
    toEncoderInput({
      payee: payload.payee.party,
      instrumentAdmin: instrument.admin,
      instrumentId: instrument.id,
      amount,
      reference,
    }),
    { now },
  );
  return r.valid ? (r.warnings[0]?.code ?? 'valid') : r.code;
}

export interface Cell {
  char: string;
  /** Set when the character draws nothing: its code point, to print under it. */
  point?: string;
}

/** A reference as its characters, the ones that draw nothing named. */
export function cellsOf(reference: string): Cell[] {
  return [...reference].map((char) => {
    const known = HIDDEN.find((h) => h.char === char);
    return known ? { char, point: known.point } : { char };
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `31 Aug 2026`, the site's one date form. */
export function shortDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
