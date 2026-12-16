/**
 * Defensive validation of untrusted Payvol input (SPEC.md §5/§6/§10). Accepts either
 * a parsed object or a `canton:` URI string, and returns a stable
 * {@link ValidationResult} — never throws on bad input.
 *
 * Signature *verification* is **not** done here — the Canton key/signature scheme
 * is OPEN (deferred to M1; see `canonical.ts` and ROADMAP.md §6).
 *
 * @packageDocumentation
 */

import { assertWellFormedUnicode } from './canonical';
import { isRfc3339FullDate, parseRfc3339DateTime } from './rfc3339';
import { PayvolError, MAX_ARTIFACT_LENGTH, SPEC_VERSION, SUPPORTED_VERSIONS } from './types';
import type { Payvol, PayvolReasonCode, TransactionPayvol, TransferPayvol } from './types';
import { decode } from './uri';
import { splitInstrument } from './instrument';

/**
 * What {@link validate} was able to determine about a Payvol's signature.
 *
 * Deliberately **not** a boolean. `validate` does not verify signatures — the
 * Canton external-party key/signature scheme is OPEN (ROADMAP §6, deferred to
 * M1) — so neither `true` nor `false` would be an honest answer for a signature
 * that is present. `'not-checked'` says exactly what happened (ADR-0034).
 *
 * - `'absent'` — the artifact carries no `signature`; it makes no authenticity claim.
 * - `'not-checked'` — a syntactically well-formed signature is present and was **not** verified.
 */
export type SignatureStatus = 'absent' | 'not-checked';

/**
 * Result of {@link validate}: a typed Payvol on success, or a stable reason code
 * on failure.
 *
 * On success, `signatureVerified` is always present. `valid: true` means "this
 * artifact is structurally well formed"; on its own it has never meant "this
 * signature is good", and carrying the status in the result makes that
 * impossible to misread (ADR-0034).
 */
/**
 * Why a well-formed request still could not be settled as written.
 *
 * SHAPE AND PAYABILITY ARE DIFFERENT QUESTIONS, and conflating them is the
 * defect this exists for. `validate()` used to return `valid: true` for
 * `{ recipient: 'acme-ltd', instrument: 'CantonCoin' }`: correct about the
 * shape, and a green light on a request no wallet on Canton could ever pay. A
 * developer can encode that, render a QR, print it on an invoice, and learn
 * nothing until a payer fails.
 *
 * These are WARNINGS and never failures. The conformance vectors are full of
 * deliberate placeholders like `alice::1220ab`, and a rule that failed them
 * would be a rule that gets switched off. `valid` still answers "is this the
 * right shape"; `warnings` answers "would a real network recognise it".
 */
export type PayvolWarningCode = 'RECIPIENT_NOT_A_PARTY_ID' | 'INSTRUMENT_ADMIN_NOT_A_PARTY_ID';

/** One reason a valid request is not settleable as written. */
export interface PayvolWarning {
  code: PayvolWarningCode;
  /** Which field the warning is about. */
  field: 'recipient' | 'instrument';
  /** What is wrong, and what a settleable value looks like. */
  message: string;
}

export type ValidationResult =
  | {
      valid: true;
      payvol: Payvol;
      signatureVerified: SignatureStatus;
      /**
       * Empty when nothing is questionable. Never absent, so a caller that
       * checks `warnings.length` does not have to guard for undefined.
       */
      warnings: PayvolWarning[];
    }
  | { valid: false; code: PayvolReasonCode; message: string };

/** Options for {@link validate}. */
export interface ValidateOptions {
  /** Evaluation time for the `expiry` check (defaults to the current time). */
  now?: Date;
}

/** A clean decimal string: digits, optional single `.` fraction, no sign/exponent/whitespace. */
const AMOUNT_PATTERN = /^\d+(\.\d+)?$/;

/**
 * A Canton party id is `name::fingerprint`, and a real fingerprint is exactly
 * 68 hex characters beginning `1220`.
 *
 * WHY THOSE NUMBERS. `1220` is a multihash prefix: sha2-256 (`0x12`) over 32
 * bytes (`0x20`). A fingerprint that begins with it therefore has 64 hex digits
 * to follow, 68 in total, and one that does not is self-contradictory. The same
 * rule is asserted across the repository by `party-ids.test.ts`, which exists
 * because a party id truncated to 18 characters was sent to a wallet and came
 * back as "insufficient balance" on an account holding 30 CC. The server
 * searched for an instrument that does not exist, found nothing, and reported
 * zero as a balance problem: true about what it found, false about why.
 */
const FULL_PARTY_ID = /^[A-Za-z0-9_-]+::1220[0-9a-f]{64}$/;

/** The `admin/id` half of an instrument, where `admin` is a party id. */
function instrumentAdmin(instrument: string): string | undefined {
  return splitInstrument(instrument)?.admin;
}

/**
 * Warnings about whether this request names things a network would recognise.
 *
 * Deliberately syntactic. Nothing here contacts a network, so it cannot know
 * that a well-formed party exists; what it can say is that a value is not even
 * the right shape to exist, which is the case that silently reaches production.
 */
function payabilityWarnings(recipient: string, instrument: string): PayvolWarning[] {
  const warnings: PayvolWarning[] = [];
  if (!FULL_PARTY_ID.test(recipient)) {
    warnings.push({
      code: 'RECIPIENT_NOT_A_PARTY_ID',
      field: 'recipient',
      message:
        `recipient "${recipient}" is not a Canton party id, so no wallet can pay it. ` +
        'A party id is name::fingerprint, where the fingerprint is 68 hex characters ' +
        'beginning 1220 (for example alice::1220' +
        'a'.repeat(8) +
        '...). ' +
        'This request is well formed but not settleable as written.',
    });
  }
  const admin = instrumentAdmin(instrument);
  if (admin === undefined || !FULL_PARTY_ID.test(admin)) {
    warnings.push({
      code: 'INSTRUMENT_ADMIN_NOT_A_PARTY_ID',
      field: 'instrument',
      message:
        `instrument "${instrument}" does not name a registry admin party. ` +
        'An instrument is admin/id, where admin is the party id of the registry ' +
        'that issues it and id is its symbol (for example DSO::1220.../Amulet). ' +
        'This request is well formed but not settleable as written.',
    });
  }
  return warnings;
}

/** Optional transfer fields that, if present, MUST be strings. */
const TRANSFER_STRING_FIELDS = [
  'amount',
  'reason',
  'reference',
  'expiry',
  'dueDate',
  'label',
  'message',
  'signer',
  'signature',
] as const;

function fail(code: PayvolReasonCode, message: string): ValidationResult {
  return { valid: false, code, message };
}

/**
 * Standard base64 (RFC 4648 §4) with correct padding: groups of four, a final
 * group of 2 or 3 characters padded to four.
 *
 * The **base64url** alphabet (`-`/`_`) is deliberately not accepted: SPEC §5
 * specifies one encoding for `signature`, and quietly accepting a second means
 * two implementations can disagree on the bytes a signature covers while both
 * believe they are conformant (ADR-0034).
 */
const BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)$/;

/**
 * Syntactic-only check on a present `signature`. This is not verification and
 * cannot become verification: it proves the field could decode to bytes, never
 * that those bytes authenticate anything.
 */
function checkSignatureSyntax(value: unknown): ValidationResult | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || !BASE64_PATTERN.test(value)) {
    return fail('BAD_SIGNATURE', 'signature must be non-empty standard base64 (RFC 4648 §4)');
  }
  return undefined;
}

/**
 * Validate untrusted Payvol input.
 *
 * @param input - a Payvol object, or a `canton:`/`web+canton:` URI string.
 * @param options - see {@link ValidateOptions}.
 */
export function validate(input: unknown, options?: ValidateOptions): ValidationResult {
  const now = options?.now ?? new Date();

  if (typeof input === 'string') {
    let decoded: Payvol;
    try {
      decoded = decode(input);
    } catch (error) {
      if (error instanceof PayvolError) return fail(error.code, error.message);
      throw error;
    }
    return validateObject(decoded, now);
  }

  return validateObject(input, now);
}

function validateObject(input: unknown, now: Date): ValidationResult {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return fail('MALFORMED', 'Payvol must be a JSON object');
  }

  // Untrusted-input defence: bound the overall size (SPEC.md §10).
  let serialized: string;
  try {
    serialized = JSON.stringify(input);
  } catch {
    return fail('MALFORMED', 'Payvol is not JSON-serializable');
  }
  if (serialized.length > MAX_ARTIFACT_LENGTH) {
    return fail('INPUT_TOO_LARGE', `Payvol exceeds ${MAX_ARTIFACT_LENGTH} chars`);
  }

  /*
   * WELL-FORMED UNICODE IS PART OF BEING VALID (A06).
   *
   * `canonicalize` has refused unpaired surrogates since F05, and this function
   * did not, so `message: '\uD800'` was VALID and `toCanonical()` on the very
   * payload this function returned threw. Callers were told an artifact was
   * good and then found it could not be canonicalized, hashed or signed —
   * which is the same as not being good. One rule, checked where validity is
   * decided, over keys as well as values (RFC 8785 §3.2.2.2).
   */
  try {
    assertWellFormedUnicode(input);
  } catch (error) {
    if (error instanceof PayvolError) return fail('MALFORMED', error.message);
    throw error;
  }

  const record = input as Record<string, unknown>;
  if (record.version !== undefined && typeof record.version !== 'string') {
    return fail('MALFORMED', 'version must be a string');
  }
  // Profile gate, BEFORE any type-specific check (ADR-0033): a future profile
  // may restructure the very fields those checks read, so reporting
  // MISSING_INSTRUMENT for a 0.2 artifact would name the wrong problem. An
  // absent version is the URI form's normal state and defaults below.
  if (record.version !== undefined && !SUPPORTED_VERSIONS.includes(record.version)) {
    return fail(
      'UNKNOWN_VERSION',
      `unsupported Payvol profile version ${JSON.stringify(record.version)}; ` +
        `this implementation implements ${SUPPORTED_VERSIONS.join(', ')}`,
    );
  }

  switch (record.type) {
    case 'transfer':
      return validateTransfer(record, now);
    case 'transaction':
      return validateTransaction(record);
    default:
      return fail('UNKNOWN_TYPE', `unknown Payvol type: ${String(record.type)}`);
  }
}

function validateTransfer(record: Record<string, unknown>, now: Date): ValidationResult {
  if (typeof record.recipient !== 'string' || record.recipient.length === 0) {
    return fail('MISSING_RECIPIENT', 'transfer requires a non-empty recipient');
  }
  if (typeof record.instrument !== 'string' || record.instrument.length === 0) {
    return fail('MISSING_INSTRUMENT', 'transfer requires a non-empty instrument');
  }

  for (const key of TRANSFER_STRING_FIELDS) {
    if (record[key] !== undefined && typeof record[key] !== 'string') {
      return fail('MALFORMED', `${key} must be a string`);
    }
  }

  if (record.amount !== undefined && !AMOUNT_PATTERN.test(record.amount as string)) {
    return fail('BAD_AMOUNT', 'amount must be a clean decimal string (e.g. "125.00")');
  }

  const badSignature = checkSignatureSyntax(record.signature);
  if (badSignature) return badSignature;

  if (record.expiry !== undefined) {
    const expiryMs = parseRfc3339DateTime(record.expiry as string);
    if (expiryMs === undefined) {
      return fail(
        'MALFORMED',
        'expiry must be an RFC 3339 date-time with an offset (e.g. "2027-07-01T00:00:00Z")',
      );
    }
    if (now.getTime() > expiryMs) {
      return fail('EXPIRED', `request expired at ${record.expiry as string}`);
    }
  }

  // `dueDate` is a settle-by DATE, so a date-time is the wrong shape, not a
  // more precise one. Before ADR-0036 it was never date-checked at all.
  if (record.dueDate !== undefined && !isRfc3339FullDate(record.dueDate as string)) {
    return fail('MALFORMED', 'dueDate must be an RFC 3339 full-date (e.g. "2027-07-01")');
  }

  const payvol: TransferPayvol = {
    version: typeof record.version === 'string' ? record.version : SPEC_VERSION,
    type: 'transfer',
    recipient: record.recipient,
    instrument: record.instrument,
  };
  for (const key of TRANSFER_STRING_FIELDS) {
    const value = record[key];
    if (typeof value === 'string') payvol[key] = value;
  }
  return {
    valid: true,
    payvol,
    signatureVerified: payvol.signature === undefined ? 'absent' : 'not-checked',
    warnings: payabilityWarnings(payvol.recipient, payvol.instrument),
  };
}

/**
 * Is this a bare hostname — the form `new URL(url).hostname` produces (A10)?
 *
 * Two checks, because neither alone is enough. The DNS name grammar (RFC 1123
 * §2.1, relaxing RFC 952 to allow a leading digit) is letters, digits, hyphens
 * and dots, with no label empty, leading-hyphen, trailing-hyphen or over 63
 * octets; that admits IPv4 literals, which are hosts. WHATWG URL host parsing
 * is more permissive than DNS — it accepts `*.example.com` as a hostname — so
 * the grammar is checked here rather than delegated. And the round trip through
 * `URL` is still needed for the IPv6 literal form, and to catch anything the
 * grammar admits that the parser would rewrite.
 */
function isBareHostname(entry: string): boolean {
  if (entry === '' || entry.length > 253) return false;
  let parsed: string;
  try {
    parsed = new URL(`https://${entry}`).hostname;
  } catch {
    return false;
  }
  if (parsed !== entry) return false;
  if (entry.startsWith('[')) return entry.endsWith(']'); // IPv6 literal, parsed above
  const labels = entry.replace(/\.$/, '').split('.');
  return labels.every((label) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

function validateTransaction(record: Record<string, unknown>): ValidationResult {
  if (typeof record.url !== 'string' || record.url.length === 0) {
    return fail('MISSING_URL', 'transaction requires a non-empty url');
  }
  if (!/^https:\/\//i.test(record.url)) {
    return fail('BAD_URL_SCHEME', 'transaction url must use the https scheme');
  }
  /*
   * A CONTROL CHARACTER IS NOT A URI CHARACTER (A09).
   *
   * The transaction url is the one field emitted verbatim into the `canton:`
   * URI (SPEC.md §4.2); every transfer field goes through `percentEncode`
   * first. So a raw control here reaches the wire, and it reached the NFC
   * encoder, which wrote a `0x7f` byte its own parser then rejected. RFC 3986
   * §2 builds a URI from unreserved, reserved and percent-encoded characters
   * and admits no control unescaped, so this is malformed input rather than
   * something to normalise: rewriting it would change bytes a signature covers.
   */
  const control = [...record.url].findIndex((ch) => {
    const code = ch.codePointAt(0) ?? 0;
    return code <= 0x1f || code === 0x7f;
  });
  if (control !== -1) {
    return fail(
      'MALFORMED',
      `transaction url contains a control character at index ${control}, ` +
        'which RFC 3986 admits nowhere in a URI unescaped',
    );
  }
  /*
   * PARSE THE URL WHETHER OR NOT `domains` IS PRESENT (audit F01).
   *
   * The prefix test above accepts the literal string `https://`, which has no
   * host and cannot be fetched. It only got caught when `domains` was supplied,
   * because that branch parses the URL to compare hostnames: adding an
   * allow-list made validation stricter, so the artifact with LESS declared
   * about it was the one that passed. A dynamic request whose endpoint cannot
   * exist is not valid, independently of anything else it declares.
   *
   * This is a structural check on the artifact, not a network one. Nothing here
   * resolves DNS or opens a connection.
   */
  let parsed: URL;
  try {
    parsed = new URL(record.url);
  } catch {
    return fail('MALFORMED', 'transaction url is not a parseable URL');
  }
  if (parsed.protocol !== 'https:') {
    return fail('BAD_URL_SCHEME', 'transaction url must use the https scheme');
  }
  if (parsed.hostname === '') {
    return fail('MALFORMED', 'transaction url has no host');
  }
  if (record.domains !== undefined) {
    if (!Array.isArray(record.domains) || !record.domains.every((d) => typeof d === 'string')) {
      return fail('MALFORMED', 'domains must be an array of strings');
    }
    // Internal consistency only (ADR-0035): an artifact whose own url is outside
    // its own allow-list contradicts itself, and that is checkable here with no
    // external context. Comparing against the origin the artifact was OBTAINED
    // from needs context this library does not have, and stays with the wallet.
    let host: string;
    try {
      host = new URL(record.url).hostname.toLowerCase();
    } catch {
      return fail('MALFORMED', 'url is not a parseable URL');
    }
    const allowed = (record.domains as string[]).map((d) => d.trim().toLowerCase());
    /*
     * EVERY ENTRY IS A HOSTNAME (A10).
     *
     * The membership test below was the only thing this list ever got, so
     * `['example.com', 'https://evil.example:443', '*.example.com', '']`
     * validated. Nothing was bypassed — a url whose host is absent still fails
     * DOMAIN_MISMATCH — but an author who wrote a scheme, a port or a wildcard
     * got no error and an allow-list entry that could never match anything.
     *
     * The rule has to be the form the comparison uses, which is
     * `new URL(url).hostname`. An entry is a hostname when it parses as one and
     * comes back unchanged. IPv4 and IPv6 literals pass, because they are
     * hosts. A Unicode IDN in U-label form does not: `hostname` is always the
     * A-label, so a U-label entry could never have matched, and a silent
     * never-match becomes a named error (RFC 3986 §3.2.2; WHATWG URL host
     * parsing).
     */
    const notAHostname = allowed.find((entry) => !isBareHostname(entry));
    if (notAHostname !== undefined) {
      return fail(
        'MALFORMED',
        `domains entry ${JSON.stringify(notAHostname)} is not a bare hostname; ` +
          'entries carry no scheme, port, path or wildcard, and an internationalised ' +
          'name is given in its A-label (xn--) form',
      );
    }
    if (!allowed.includes(host)) {
      return fail(
        'DOMAIN_MISMATCH',
        `url host ${JSON.stringify(host)} is not in the artifact's own domains list`,
      );
    }
  }
  if (record.signer !== undefined && typeof record.signer !== 'string') {
    return fail('MALFORMED', 'signer must be a string');
  }
  if (record.signature !== undefined && typeof record.signature !== 'string') {
    return fail('MALFORMED', 'signature must be a string');
  }
  const badSignature = checkSignatureSyntax(record.signature);
  if (badSignature) return badSignature;

  const payvol: TransactionPayvol = {
    version: typeof record.version === 'string' ? record.version : SPEC_VERSION,
    type: 'transaction',
    url: record.url,
  };
  if (Array.isArray(record.domains)) payvol.domains = record.domains as string[];
  if (typeof record.signer === 'string') payvol.signer = record.signer;
  if (typeof record.signature === 'string') payvol.signature = record.signature;
  return {
    valid: true,
    payvol,
    signatureVerified: payvol.signature === undefined ? 'absent' : 'not-checked',
    /* A dynamic request names no recipient or instrument: the server it points
       at supplies both, so there is nothing here to judge. Empty rather than
       absent, so the field is always safe to read. */
    warnings: [],
  };
}
