/**
 * One `canton:` line, spoiled one part at a time, and what `validate()` answers.
 *
 * Every fault here is one a sender can really cause in a line, checked
 * against the shipped 0.1 profile. `UNKNOWN_VERSION` is not among them because
 * the line carries no version, and `BAD_SIGNATURE` is not because it carries
 * no signature. `validate()` stops at the first rule that fails, so each fault
 * is a single one.
 */
import { validate } from '@payvol/core';
import { toEncoderInput, type RequestInput } from './request-shape';

/** The parts of a line, in the order they stand in, each spoiled in one ordinary way. */
export type PartOfLine = 'scheme' | 'payee' | 'asset' | 'amount' | 'number' | 'until';
export interface LinePart {
  id: PartOfLine;
  /** What names it in the line, or '' for the two that have no name. */
  key: string;
  value: string;
}

/** The invoice's own due date, as the encoder writes a time into a line. */
const PAST = '2026-08-31T23%3A59%3A59Z';

function cut(uri: string) {
  const m = /^(canton:)([^?]+)\?instrument=([^&]+)&amount=([^&]+)&reference=([^&]+)$/.exec(uri);
  if (!m) throw new Error('verify-line: the example line has an unexpected shape.');
  const [, scheme, payee, asset, amount, number] = m as unknown as string[];
  return { scheme, payee, asset, amount, number } as Record<Exclude<PartOfLine, 'until'>, string>;
}

/**
 * The line in its six parts, with at most one of them spoiled. A part that is
 * not in the line has an empty value: the asset once it is left out, and the
 * end date until one is written.
 */
export function partsOf(uri: string, spoiled: PartOfLine | null): LinePart[] {
  const c = cut(uri);
  const value = { ...c, until: '' };
  if (spoiled === 'scheme') value.scheme = 'wallet:';
  if (spoiled === 'payee') {
    const at = c.payee.indexOf('%3A%3A');
    if (at < 1) throw new Error('verify-line: the payee is not a full party id.');
    value.payee = c.payee.slice(0, at);
  }
  if (spoiled === 'asset') value.asset = '';
  if (spoiled === 'amount') {
    const at = c.amount.split('.')[0]!.length - 3;
    if (at < 1) throw new Error('verify-line: the amount has no thousands to group.');
    value.amount = `${c.amount.slice(0, at)},${c.amount.slice(at)}`;
  }
  if (spoiled === 'number') {
    value.number = c.number.replace(/(.)(.)$/, '$2$1');
    if (value.number === c.number) throw new Error('verify-line: the last two digits are one.');
  }
  if (spoiled === 'until') value.until = PAST;
  const key = { asset: 'instrument=', amount: 'amount=', number: 'reference=', until: 'expiry=' };
  return (['scheme', 'payee', 'asset', 'amount', 'number', 'until'] as const).map((id) => ({
    id,
    key: id === 'scheme' || id === 'payee' ? '' : key[id],
    value: value[id],
  }));
}

/** The parts put together again: the line a wallet would be handed. */
export function lineOf(parts: readonly LinePart[]): string {
  const [head, query] = [parts.filter((p) => !p.key), parts.filter((p) => p.key && p.value)];
  return `${head.map((p) => p.value).join('')}?${query.map((p) => p.key + p.value).join('&')}`;
}

/** An account's fingerprint is 64 characters nobody reads one by one: four, and four. */
export const shortIds = (text: string): string =>
  text.replace(/(1220[0-9a-f]{4})[0-9a-f]{56}([0-9a-f]{4})(?![0-9a-f])/g, '$1…$2');

const firstSentence = (message: string): string => /^.*?\.(?=\s|$)/.exec(message)?.[0] ?? message;

export interface LineAnswer {
  outcome: 'valid' | 'warned' | 'refused';
  code: string;
  message: string;
}

/** How each outcome is said. A warning is not a refusal, and is not called one. */
export const OUTCOME_WORDS: Record<LineAnswer['outcome'], string> = {
  refused: 'Refused',
  warned: 'It passes, with a warning',
  valid: 'It passes',
};

/**
 * What `validate()` returns for a line, reduced to what the page prints. The
 * payability warnings run to four sentences; the page prints the first, whole.
 */
export function answerFor(line: string, now: Date = new Date()): LineAnswer {
  const r = validate(line, { now });
  if (!r.valid) return { outcome: 'refused', code: r.code, message: r.message };
  const [warning] = r.warnings;
  if (warning)
    return { outcome: 'warned', code: warning.code, message: firstSentence(warning.message) };
  return { outcome: 'valid', code: 'valid', message: '' };
}

/** A request object's answer, for the two sections that send one. */
export interface ObjectAnswer {
  valid: boolean;
  signatureVerified: string;
  warnings: string[];
}
function answerForObject(request: Record<string, unknown>, now?: Date): ObjectAnswer {
  const r = validate(request, now ? { now } : undefined);
  if (!r.valid)
    throw new Error(`verify-line: refused with ${r.code}, which the page does not say.`);
  return {
    valid: r.valid,
    signatureVerified: r.signatureVerified,
    warnings: r.warnings.map((w) => w.code),
  };
}

/** The same request paid to another account. Nothing else is touched. */
export function answerWithPayee(input: RequestInput, payee: string): ObjectAnswer {
  return answerForObject({ ...toEncoderInput({ ...input, payee }) });
}

/** Any words at all as the bytes of a signature field: standard base64 of their UTF-8. */
export const asSignature = (words: string): string =>
  btoa(String.fromCharCode(...new TextEncoder().encode(words)));

/** The same request carrying whatever was written as its signature, or none. */
export function answerWithSignature(input: RequestInput, signature: string): ObjectAnswer {
  const request = { ...toEncoderInput(input) };
  return answerForObject(signature ? { ...request, signer: input.payee, signature } : request);
}
