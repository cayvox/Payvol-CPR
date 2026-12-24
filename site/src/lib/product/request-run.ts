/**
 * What a reader's own request comes to, for the pages that run the packages in
 * the browser. Product terms in, derived values or the library's refusal out;
 * the encoder's field names stay behind `request-shape.ts`'s adapter.
 */
import { PayvolError, decode, encode, sha256, toCanonical, validate } from '@payvol/core';
import { ndefUriRecord, qrPayload } from '@payvol/qr';
import { SAMPLE_CLOCK, toEncoderInput, type RequestInput } from './request-shape';

export interface RunNote {
  code: string;
  message: string;
  /** The part of the request it is about, in the page's words. */
  part: 'payee' | 'registry';
}
export interface RunArtifact {
  uri: string;
  qr: string;
  digest: string;
  /** Bytes of the NDEF URI record. */
  ndef: number;
  /** The reference as accepted, or '' when the request carries none. */
  reference: string;
  notes: RunNote[];
}
export type RunOutcome =
  | { ok: true; artifact: RunArtifact }
  | { ok: false; code: string; message: string };

const PART_OF = { recipient: 'payee', instrument: 'registry' } as const;

export function runRequest(input: RequestInput, now: Date = SAMPLE_CLOCK): RunOutcome {
  const checked = validate(toEncoderInput(input), { now });
  if (!checked.valid) return { ok: false, code: checked.code, message: checked.message };
  try {
    const { payvol } = checked;
    return {
      ok: true,
      artifact: {
        uri: encode(payvol),
        qr: qrPayload(payvol),
        digest: sha256(toCanonical(payvol)),
        ndef: ndefUriRecord(payvol).length,
        reference: payvol.type === 'transfer' ? (payvol.reference ?? '') : '',
        notes: checked.warnings.map((w) => ({
          code: w.code,
          message: w.message,
          part: PART_OF[w.field],
        })),
      },
    };
  } catch (error) {
    if (error instanceof PayvolError)
      return { ok: false, code: error.code, message: error.message };
    throw error;
  }
}

const REFERENCE_KEY = '&reference=';

/** The reference as the URI spells it, percent-encoded where it must be, or ''. */
export function referenceInUri(uri: string): string {
  const at = uri.lastIndexOf(REFERENCE_KEY);
  return at === -1 ? '' : uri.slice(at + REFERENCE_KEY.length);
}

/** The reference `decode()` reads back out of a URI, or '' when it carries none. */
export function readBack(uri: string): string {
  const request = decode(uri);
  return request.type === 'transfer' ? (request.reference ?? '') : '';
}

/** The NFC record for a request's line, as the pairs a tag holds them in. */
export const tagBytes = (uri: string): string[] =>
  [...ndefUriRecord(uri)].map((b) => b.toString(16).padStart(2, '0'));

/**
 * What the calls on a request's line give back, for a page that lists them.
 * @throws if the line does not survive a round trip or the library has anything
 * to say about it, so the list can never show a clean answer that was not given.
 */
export function readLine(uri: string, now: Date = SAMPLE_CLOCK) {
  const request = decode(uri);
  if (request.type !== 'transfer' || encode(request) !== uri)
    throw new Error('readLine: the request does not survive decode and encode.');
  const checked = validate(request, { now });
  if (!checked.valid || checked.warnings.length > 0)
    throw new Error('readLine: the request is not clean.');
  return {
    amount: request.amount ?? '',
    reference: request.reference ?? '',
    valid: checked.valid,
    digest: sha256(toCanonical(request)),
  };
}

/** What one call gave back, or the code it stopped with. */
export type Gave = { ok: true; gives: string } | { ok: false; code: string; threw: boolean };

/**
 * `encode()`, `decode()` and `validate()` on a reader's own request, one after
 * the other, each given what the one before it returned. A call that throws
 * stops the ones after it, which are left out.
 */
export function threeCalls(input: RequestInput, now: Date = SAMPLE_CLOCK): Gave[] {
  const gave: Gave[] = [];
  try {
    const uri = encode(toEncoderInput(input));
    gave.push({ ok: true, gives: uri });
    const request = decode(uri);
    gave.push({ ok: true, gives: request.type === 'transfer' ? (request.reference ?? '') : '' });
    const checked = validate(request, { now });
    gave.push(
      checked.valid ? { ok: true, gives: 'true' } : { ok: false, code: checked.code, threw: false },
    );
  } catch (error) {
    if (!(error instanceof PayvolError)) throw error;
    gave.push({ ok: false, code: error.code, threw: true });
  }
  return gave;
}

/** The parts of a request a reader can break on the slip, one at a time. */
export type PartId = 'payee' | 'amount' | 'registry' | 'version';

export interface BrokenPart {
  /** What the part reads once it is broken. */
  reads: string;
  /** `validate()` refuses the request, or passes it with a warning. */
  refused: boolean;
  code: string;
  /** The first sentence of the library's own message. */
  message: string;
}

/** The library's messages can run to four sentences. `(e.g. "125.00")` is not the end of one. */
export const firstSentence = (message: string): string =>
  /^.*?\.(?=\s+[A-Z]|$)/.exec(message)?.[0] ?? message;

/**
 * Break one part of this request and read back what `validate()` answers. The
 * breaks are ordinary mistakes: a profile nobody has written, an account with
 * its fingerprint gone, an asset with no registry, a decimal comma.
 *
 * @throws if the library lets the break through, so a page cannot claim a check
 * that does not exist.
 */
export function breakPart(input: RequestInput, part: PartId, now: Date = SAMPLE_CLOCK): BrokenPart {
  const good = toEncoderInput(input);
  const reads = {
    version: '9.9',
    payee: input.payee.split('::')[0] || input.payee,
    registry: input.instrumentId,
    amount: (input.amount?.includes('.') ? input.amount : `${input.amount ?? '0'}.00`).replace(
      '.',
      ',',
    ),
  }[part];
  const field = {
    version: 'version',
    payee: 'recipient',
    registry: 'instrument',
    amount: 'amount',
  }[part];
  const r = validate({ ...good, [field]: reads }, { now });
  if (!r.valid) return { reads, refused: true, code: r.code, message: firstSentence(r.message) };
  const warning = r.warnings.find((w) => w.field === field);
  if (!warning) throw new Error(`breakPart: a broken ${part} raised nothing.`);
  return { reads, refused: false, code: warning.code, message: firstSentence(warning.message) };
}

/**
 * How to write a refused amount so the encoder takes it, when only the
 * punctuation is wrong. Null when that cannot be told.
 */
export function amountAdvice(typed: string): string | null {
  const t = typed.trim();
  if (/^\d{1,3}([, ']\d{3})+(\.\d+)?$/.test(t)) {
    const what = t.includes(',') ? 'the comma' : 'the separator';
    return `Write it as ${t.replace(/[, ']/g, '')}, without ${what}.`;
  }
  if (/^\d+,\d{1,2}$/.test(t)) return `Write it as ${t.replace(',', '.')}, with a point.`;
  return null;
}

/** One question `validate()` asks of a request, and the code it answers with when it fails. */
export interface RuleAsked {
  asks: string;
  code: string;
}

/**
 * What `validate()` checks on a transfer, proved rather than listed: each line
 * breaks one field of the request given and reads back the code the library
 * answers with. The build stops if a break goes unnoticed, or if the request
 * itself raises anything, so a page can neither claim a check that does not
 * exist nor print the wrong code beside one that does. Build time only.
 */
export function rulesAsked(input: RequestInput, now: Date = SAMPLE_CLOCK): RuleAsked[] {
  const good = toEncoderInput(input);
  const clean = validate(good, { now });
  if (!clean.valid || clean.warnings.length > 0 || clean.signatureVerified !== 'absent') {
    throw new Error('rulesAsked: the example request is not clean, so its checks cannot be shown.');
  }
  const answer = (broken: Record<string, unknown>): string => {
    const r = validate({ ...good, ...broken }, { now });
    if (!r.valid) return r.code;
    const [warning] = r.warnings;
    if (!warning) throw new Error(`rulesAsked: ${JSON.stringify(broken)} raised nothing.`);
    return warning.code;
  };
  return [
    { asks: 'The profile version is one it knows', code: answer({ version: '9.9' }) },
    { asks: 'The payee is a full party id', code: answer({ recipient: 'northwind-supply' }) },
    { asks: 'The instrument names its registry', code: answer({ instrument: 'Amulet' }) },
    { asks: 'The amount is an exact decimal', code: answer({ amount: '1,250.00' }) },
  ];
}
