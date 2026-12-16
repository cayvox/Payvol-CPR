/**
 * **DRAFT** validation for profile `0.2-draft`.
 *
 * Every rejection is deterministic and carries a named reason code, so a second
 * implementation can be held to the same behaviour by vector rather than by
 * reading this file.
 *
 * The rule that shapes the whole module: **unknown keys are rejected**
 * (ADR-0040). v0.1 dropped them during canonicalisation, which made its digest a
 * pin over the *known* fields only, not over the artifact. Closing the key set
 * here is what lets `payloadDigest` be a content pin, and it is why validation
 * must run before canonicalisation rather than after.
 *
 * @packageDocumentation
 */

import { assertWellFormedUnicode } from '../canonical';
import { isRfc3339FullDate, parseRfc3339DateTime } from '../rfc3339';
import { MAX_ARTIFACT_LENGTH, PayvolError } from '../types';
import type { PayvolReasonCode } from '../types';
import type {
  Account,
  Draft02ReasonCode,
  EnvelopeContext,
  PayvolArtifact,
  PayvolPayload,
  SecurityEnvelope,
} from './types';
import { DRAFT_VERSION } from './types';

/** Reason codes a 0.2 reader can return: the stable v0.1 set plus this profile's. */
export type Draft02Code = PayvolReasonCode | Draft02ReasonCode;

/** Result of {@link validateArtifact}. Never throws on bad input. */
export type Draft02Result =
  | {
      valid: true;
      artifact: PayvolArtifact;
      /**
       * `'absent'` when the payload allows unsigned and none arrived;
       * `'not-checked'` when an envelope is present and was not verified — the
       * Canton key/signature scheme is OPEN (ROADMAP §6, M1), so `true`/`false`
       * would both be dishonest (ADR-0034 carried forward).
       */
      signatureVerified: 'absent' | 'not-checked';
    }
  | { valid: false; code: Draft02Code; message: string };

function fail(code: Draft02Code, message: string): Draft02Result {
  return { valid: false, code, message };
}

const AMOUNT_PATTERN = /^\d+(\.\d+)?$/;
const BASE64_PATTERN =
  /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{4}|[A-Za-z0-9+/]{3}=|[A-Za-z0-9+/]{2}==)$/;
/*
 * DATES COME FROM THE SHARED RFC 3339 MODULE (audit N04). This file carried its
 * own copy of the parser, so when hour 24 was bounded in the 0.1 profile (F03)
 * this copy kept accepting `2027-07-01T24:00:00Z`. Same rule, one home; this
 * also covers `envelope.context.signedAt`, which uses the same helper.
 */
const parseDateTime = parseRfc3339DateTime;
const isFullDate = isRfc3339FullDate;

/**
 * Unicode control (Cc) and format (Cf) characters, which no request field may
 * carry (ADR-0051).
 *
 * WHY THIS IS A REJECTION AND NOT A NORMALISATION. Every one of these is
 * invisible, and every one of them changes the identifier. Measured across
 * twelve of them, including U+FEFF, U+200B, U+202E RIGHT-TO-LEFT OVERRIDE, NUL,
 * BELL and ESC: both profiles accepted all twelve and all twelve moved the
 * digest. Two references that render identically to a payer, 23 code points
 * against 24, produced 96454e12... and 52a922a2...
 *
 * That is a clear-signing failure: a payer cannot review a character they cannot
 * see, so they cannot know which of two identical looking requests they are
 * signing. Stripping them silently would be worse, because the sender's bytes
 * and the receiver's would then differ with nobody told.
 *
 * Cc includes newline and tab. That is intended: a line break in a payment
 * request field is not reviewable either, and it is an injection surface for
 * anything that renders the value into a line-oriented format.
 */
const INVISIBLE = /[\p{Cc}\p{Cf}]/u;

/**
 * Walk every string in the payload, at every depth, and refuse invisibles.
 *
 * Recursive rather than per-field on purpose: a per-field check is one edit away
 * from missing a field somebody adds later, and this is a security boundary
 * rather than a formatting preference.
 */
function checkNoInvisible(value: unknown, path: string): Draft02Result | undefined {
  if (typeof value === 'string') {
    const match = INVISIBLE.exec(value);
    if (match) {
      const cp = match[0].codePointAt(0) ?? 0;
      const hex = cp.toString(16).toUpperCase().padStart(4, '0');
      return fail(
        'INVISIBLE_CHARACTER',
        `${path} contains U+${hex}, a Unicode control or format character. ` +
          `It is invisible, it changes the identifier, and a payer cannot review it.`,
      );
    }
    return undefined;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const bad = checkNoInvisible(value[i], `${path}.${i}`);
      if (bad) return bad;
    }
    return undefined;
  }
  if (isRecord(value)) {
    for (const [key, inner] of Object.entries(value)) {
      const bad = checkNoInvisible(inner, `${path}.${key}`);
      if (bad) return bad;
    }
  }
  return undefined;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function nonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

/**
 * Reject any key outside `allowed` (ADR-0040).
 *
 * Applied at every level, not just the top: an unknown key nested inside
 * `requestedReceive` would otherwise ride along inside the digest with no
 * defined meaning, which is the same hole one level down.
 */
function closedKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  where: string,
): Draft02Result | undefined {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      return fail('UNKNOWN_FIELD', `unknown field ${JSON.stringify(key)} in ${where}`);
    }
  }
  return undefined;
}

const PAYLOAD_KEYS = [
  'version',
  'type',
  'executionScope',
  'payee',
  'requestedReceive',
  'securityRequirement',
  'commercialAmount',
  'requirementDefs',
  'options',
  'reference',
  'expiry',
  'dueDate',
  'label',
  'message',
] as const;

const ACCOUNT_KEYS = ['owner', 'provider', 'id'] as const;
const INSTRUMENT_KEYS = ['admin', 'id'] as const;

/** A basic account: a real destination with no sub-account selector (ADR-0043). */
function checkAccount(value: unknown, where: string): Draft02Result | undefined {
  if (!isRecord(value)) return fail('MALFORMED', `${where} must be an object`);
  const unknown = closedKeys(value, ACCOUNT_KEYS, where);
  if (unknown) return unknown;
  if (!nonEmptyString(value.owner)) return fail('MALFORMED', `${where}.owner must be non-empty`);
  if (!nonEmptyString(value.provider)) {
    return fail('MALFORMED', `${where}.provider must be non-empty`);
  }
  if (typeof value.id !== 'string') return fail('MALFORMED', `${where}.id must be a string`);
  if (value.id !== '') {
    // The live registry accepts a sub-account id without complaint
    // (docs/spike/00-ENVIRONMENT.md §3.5), so refusing it is Payvol's job: a
    // silently-ignored selector would credit an account the payer never named.
    return fail(
      'NON_BASIC_ACCOUNT',
      `${where}.id must be "" in this profile: only basic accounts are supported`,
    );
  }
  return undefined;
}

function checkExecutionScope(value: unknown): Draft02Result | undefined {
  if (!isRecord(value)) {
    return fail('BAD_EXECUTION_SCOPE', 'executionScope is required and must be an object');
  }
  const unknown = closedKeys(
    value,
    ['network', 'synchronizerPolicy', 'synchronizerId'],
    'executionScope',
  );
  if (unknown) return unknown;
  if (!nonEmptyString(value.network)) {
    return fail('BAD_EXECUTION_SCOPE', 'executionScope.network must be non-empty');
  }
  if (value.synchronizerPolicy !== 'any' && value.synchronizerPolicy !== 'pinned') {
    return fail(
      'BAD_EXECUTION_SCOPE',
      'executionScope.synchronizerPolicy must be "any" or "pinned"',
    );
  }
  // The policy and the id must agree, in both directions: a pinned scope with
  // nothing to pin, or an id that the policy says to ignore, are both artifacts
  // whose execution context cannot be read off unambiguously.
  if (value.synchronizerPolicy === 'pinned' && !nonEmptyString(value.synchronizerId)) {
    return fail('BAD_EXECUTION_SCOPE', 'a pinned executionScope requires a synchronizerId');
  }
  if (value.synchronizerPolicy === 'any' && value.synchronizerId !== undefined) {
    return fail(
      'BAD_EXECUTION_SCOPE',
      'executionScope policy "any" must not carry a synchronizerId',
    );
  }
  return undefined;
}

function checkSecurityRequirement(value: unknown): Draft02Result | undefined {
  if (!isRecord(value)) return fail('MALFORMED', 'securityRequirement is required');
  const unknown = closedKeys(value, ['mode', 'allowedSuites'], 'securityRequirement');
  if (unknown) return unknown;
  if (value.mode !== 'signatureRequired' && value.mode !== 'unsignedAllowed') {
    return fail(
      'MALFORMED',
      'securityRequirement.mode must be "signatureRequired" or "unsignedAllowed"',
    );
  }
  if (!Array.isArray(value.allowedSuites) || !value.allowedSuites.every(nonEmptyString)) {
    return fail(
      'MALFORMED',
      'securityRequirement.allowedSuites must be an array of non-empty strings',
    );
  }
  if (value.mode === 'signatureRequired' && value.allowedSuites.length === 0) {
    return fail(
      'MALFORMED',
      'securityRequirement demands a signature but allows no suite to produce one',
    );
  }
  return undefined;
}

function checkRequirements(payload: Record<string, unknown>): Draft02Result | undefined {
  const defs = payload.requirementDefs;
  const options = payload.options;
  const ids = new Set<string>();

  if (defs !== undefined) {
    if (!Array.isArray(defs)) return fail('MALFORMED', 'requirementDefs must be an array');
    for (const def of defs) {
      if (!isRecord(def)) return fail('MALFORMED', 'each requirementDef must be an object');
      const unknown = closedKeys(def, ['id', 'kind', 'description'], 'requirementDef');
      if (unknown) return unknown;
      if (!nonEmptyString(def.id)) return fail('MALFORMED', 'requirementDef.id must be non-empty');
      if (!nonEmptyString(def.kind))
        return fail('MALFORMED', 'requirementDef.kind must be non-empty');
      if (def.description !== undefined && typeof def.description !== 'string') {
        return fail('MALFORMED', 'requirementDef.description must be a string');
      }
      if (ids.has(def.id)) {
        return fail(
          'DUPLICATE_REQUIREMENT_ID',
          `requirementDef id ${JSON.stringify(def.id)} is not unique`,
        );
      }
      ids.add(def.id);
    }
  }

  if (options !== undefined) {
    if (!Array.isArray(options)) return fail('MALFORMED', 'options must be an array');
    const optionIds = new Set<string>();
    for (const option of options) {
      if (!isRecord(option)) return fail('MALFORMED', 'each option must be an object');
      const unknown = closedKeys(option, ['id', 'requirementRefs'], 'option');
      if (unknown) return unknown;
      if (!nonEmptyString(option.id)) return fail('MALFORMED', 'option.id must be non-empty');
      if (optionIds.has(option.id)) {
        return fail(
          'DUPLICATE_REQUIREMENT_ID',
          `option id ${JSON.stringify(option.id)} is not unique`,
        );
      }
      optionIds.add(option.id);
      if (!Array.isArray(option.requirementRefs) || !option.requirementRefs.every(nonEmptyString)) {
        return fail('MALFORMED', 'option.requirementRefs must be an array of non-empty strings');
      }
      for (const ref of option.requirementRefs) {
        // A dangling reference is rejected rather than ignored: an option whose
        // conditions cannot be enumerated is one a payer cannot evaluate.
        if (!ids.has(ref)) {
          return fail(
            'UNRESOLVED_REQUIREMENT_REF',
            `option ${JSON.stringify(option.id)} references unknown requirement ${JSON.stringify(ref)}`,
          );
        }
      }
    }
  }
  return undefined;
}

function checkEnvelope(envelope: unknown, payload: PayvolPayload): Draft02Result | undefined {
  if (!isRecord(envelope)) return fail('MALFORMED', 'envelope must be an object');
  const unknown = closedKeys(envelope, ['suite', 'context', 'signature'], 'envelope');
  if (unknown) return unknown;
  if (!nonEmptyString(envelope.suite)) return fail('MALFORMED', 'envelope.suite must be non-empty');
  if (!payload.securityRequirement.allowedSuites.includes(envelope.suite)) {
    return fail(
      'UNSUPPORTED_SUITE',
      `envelope suite ${JSON.stringify(envelope.suite)} is not in the payload's allowedSuites`,
    );
  }
  if (typeof envelope.signature !== 'string' || !BASE64_PATTERN.test(envelope.signature)) {
    return fail(
      'BAD_SIGNATURE',
      'envelope.signature must be non-empty standard base64 (RFC 4648 §4)',
    );
  }
  const context = envelope.context;
  if (!isRecord(context)) return fail('MALFORMED', 'envelope.context must be an object');
  const unknownCtx = closedKeys(context, ['signer', 'signedAt', 'keyId'], 'envelope.context');
  if (unknownCtx) return unknownCtx;
  if (!nonEmptyString(context.signer)) {
    return fail('MALFORMED', 'envelope.context.signer must be non-empty');
  }
  if (parseDateTime(context.signedAt) === undefined) {
    return fail(
      'MALFORMED',
      'envelope.context.signedAt must be an RFC 3339 date-time with an offset',
    );
  }
  if (context.keyId !== undefined && !nonEmptyString(context.keyId)) {
    return fail('MALFORMED', 'envelope.context.keyId must be non-empty when present');
  }
  return undefined;
}

/** Options for {@link validateArtifact}. */
export interface Draft02Options {
  /** Evaluation time for the `expiry` check (defaults to now). */
  now?: Date;
}

/**
 * Validate an untrusted 0.2 artifact.
 *
 * Order matters and is part of the contract: the profile gate runs first, so a
 * v0.1 artifact handed to a 0.2 reader is refused as an unknown profile rather
 * than reported as missing the fields 0.2 renamed (ADR-0037).
 */
export function validateArtifact(input: unknown, options?: Draft02Options): Draft02Result {
  const now = options?.now ?? new Date();

  if (!isRecord(input)) return fail('MALFORMED', 'artifact must be a JSON object');

  let serialized: string;
  try {
    serialized = JSON.stringify(input);
  } catch {
    return fail('MALFORMED', 'artifact is not JSON-serializable');
  }
  if (serialized.length > MAX_ARTIFACT_LENGTH) {
    return fail('INPUT_TOO_LARGE', `artifact exceeds ${MAX_ARTIFACT_LENGTH} chars`);
  }

  /*
   * WELL-FORMED UNICODE IS PART OF BEING VALID (A06).
   *
   * The same rule and the same shared implementation as the 0.1 validator: an
   * artifact this function calls valid must be one `toCanonicalPayload` can
   * canonicalize, or "valid" means nothing a signer can use. Both profiles read
   * it from `canonical.ts` so the two cannot drift, which is how N04 happened.
   */
  try {
    assertWellFormedUnicode(input);
  } catch (error) {
    if (error instanceof PayvolError) return fail('MALFORMED', error.message);
    throw error;
  }

  const outerUnknown = closedKeys(input, ['payload', 'envelope'], 'artifact');
  if (outerUnknown) return outerUnknown;

  const payload = input.payload;
  if (!isRecord(payload)) return fail('MALFORMED', 'artifact.payload is required');

  // Profile gate first — see the doc comment above.
  if (payload.version !== DRAFT_VERSION) {
    return fail(
      'UNKNOWN_VERSION',
      `unsupported Payvol profile version ${JSON.stringify(payload.version)}; ` +
        `this reader implements ${DRAFT_VERSION}`,
    );
  }
  if (payload.type !== 'transfer') {
    return fail('UNKNOWN_TYPE', `unknown Payvol type: ${String(payload.type)}`);
  }

  /* ADR-0051, before any field is read: an invisible character anywhere in the
     payload is refused, because it moves the identifier and cannot be reviewed. */
  const invisible = checkNoInvisible(payload, 'payload');
  if (invisible) return invisible;

  const unknownPayload = closedKeys(payload, PAYLOAD_KEYS, 'payload');
  if (unknownPayload) return unknownPayload;

  const scope = checkExecutionScope(payload.executionScope);
  if (scope) return scope;

  if (!isRecord(payload.payee)) return fail('MALFORMED', 'payee is required');
  const payeeUnknown = closedKeys(payload.payee, ['party', 'displayName'], 'payee');
  if (payeeUnknown) return payeeUnknown;
  if (!nonEmptyString(payload.payee.party)) {
    return fail('MALFORMED', 'payee.party must be non-empty');
  }
  if (payload.payee.displayName !== undefined && typeof payload.payee.displayName !== 'string') {
    return fail('MALFORMED', 'payee.displayName must be a string');
  }

  const rr = payload.requestedReceive;
  if (!isRecord(rr)) return fail('MALFORMED', 'requestedReceive is required');
  const rrUnknown = closedKeys(rr, ['instrument', 'amount', 'destination'], 'requestedReceive');
  if (rrUnknown) return rrUnknown;
  if (!isRecord(rr.instrument)) return fail('MALFORMED', 'requestedReceive.instrument is required');
  const instUnknown = closedKeys(rr.instrument, INSTRUMENT_KEYS, 'requestedReceive.instrument');
  if (instUnknown) return instUnknown;
  if (!nonEmptyString(rr.instrument.admin) || !nonEmptyString(rr.instrument.id)) {
    return fail('MALFORMED', 'requestedReceive.instrument needs a non-empty admin and id');
  }
  if (typeof rr.amount !== 'string' || !AMOUNT_PATTERN.test(rr.amount)) {
    return fail('BAD_AMOUNT', 'requestedReceive.amount must be a clean decimal string');
  }
  const destination = checkAccount(rr.destination, 'requestedReceive.destination');
  if (destination) return destination;

  const security = checkSecurityRequirement(payload.securityRequirement);
  if (security) return security;

  if (payload.commercialAmount !== undefined) {
    const ca = payload.commercialAmount;
    if (!isRecord(ca)) return fail('MALFORMED', 'commercialAmount must be an object');
    const caUnknown = closedKeys(ca, ['value', 'currency'], 'commercialAmount');
    if (caUnknown) return caUnknown;
    if (typeof ca.value !== 'string' || !AMOUNT_PATTERN.test(ca.value)) {
      return fail('BAD_AMOUNT', 'commercialAmount.value must be a clean decimal string');
    }
    // `currency` is mandatory so this can never be read as the settlement
    // amount: the settlement amount is requestedReceive.amount, always (ADR-0044).
    if (!nonEmptyString(ca.currency)) {
      return fail(
        'MALFORMED',
        'commercialAmount.currency is required, so it cannot be mistaken for the settlement amount',
      );
    }
  }

  const requirements = checkRequirements(payload);
  if (requirements) return requirements;

  for (const key of ['reference', 'label', 'message'] as const) {
    if (payload[key] !== undefined && typeof payload[key] !== 'string') {
      return fail('MALFORMED', `${key} must be a string`);
    }
  }
  /*
   * EXPIRY IS REQUIRED IN THIS PROFILE (ADR-0055), and it was optional until a
   * wallet refused a request for the want of it.
   *
   * Console's adapter rejects a transfer with no deadline rather than inventing
   * one, on the grounds that showing a payer a deadline they did not set would
   * be putting words in their mouth. That is the right instinct and it points
   * at a gap in the profile rather than at one wallet's constraint: a request
   * with no deadline stays payable forever, which is where replay, double
   * payment and "when is this closed" all come from. M1 already carries expiry,
   * replay and idempotency rules; this brings one of them forward.
   *
   * `0.1` is NOT changed, on the same reasoning ADR-0051 used: it is shipped
   * and deprecated, four of its vectors assert that an expiry-less transfer is
   * valid, and retroactively adding a rejection to a shipped profile is a
   * breaking change for a gain this profile already delivers.
   */
  if (payload.expiry === undefined) {
    return fail(
      'MISSING_EXPIRY',
      'expiry is required: a request with no deadline stays payable forever',
    );
  }
  const ms = parseDateTime(payload.expiry);
  if (ms === undefined) {
    return fail('MALFORMED', 'expiry must be an RFC 3339 date-time with an offset');
  }
  if (now.getTime() > ms) return fail('EXPIRED', `request expired at ${String(payload.expiry)}`);
  if (payload.dueDate !== undefined && !isFullDate(payload.dueDate)) {
    return fail('MALFORMED', 'dueDate must be an RFC 3339 full-date');
  }

  const typedPayload = payload as unknown as PayvolPayload;
  const envelope = input.envelope;

  if (envelope === undefined) {
    if (typedPayload.securityRequirement.mode === 'signatureRequired') {
      // A payload that demands an envelope and arrives without one is a hard
      // reject, not a downgrade to unsigned (ADR-0041).
      return fail(
        'MISSING_ENVELOPE',
        'payload requires a signature but no security envelope was supplied',
      );
    }
    return { valid: true, artifact: { payload: typedPayload }, signatureVerified: 'absent' };
  }

  const envelopeProblem = checkEnvelope(envelope, typedPayload);
  if (envelopeProblem) return envelopeProblem;

  return {
    valid: true,
    artifact: {
      payload: typedPayload,
      envelope: envelope as unknown as SecurityEnvelope,
    },
    signatureVerified: 'not-checked',
  };
}

/** Narrow an unknown value to an {@link EnvelopeContext} for signature-input tests. */
export type { EnvelopeContext, Account };
