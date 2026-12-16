/**
 * **DRAFT** data model for Payvol profile `0.2-draft` (ROADMAP ADR-0037…ADR-0045).
 *
 * Nothing here is canonical, final, stable, or 1.0. The profile exists alongside
 * v0.1, which is unchanged and whose vectors keep running (ADR-0037). Bytes
 * emitted under this profile may change until it is frozen.
 *
 * External facts this module relies on, and where they came from:
 *  - {@link Account} mirrors the `Account { owner, provider, id }` record that the
 *    live devnet registry's Token Standard **v2** `TransferFactory_Transfer`
 *    decoder named when rejecting a wrong shape, 2026-08-27. It is recorded in
 *    `docs/spike/00-ENVIRONMENT.md §3.4` with the raw transcript in
 *    `docs/spike/raw/02-v2-shape-walk.txt`. It is NOT taken from an unread Daml
 *    source (CONTRIBUTING.md, "Zero assumptions").
 *  - {@link InstrumentId} `{ admin, id }` is the same shape v0.1 already packs into
 *    its opaque `instrument` string (ADR-0011), verified by live registry capture.
 *
 * Everything else here — field names, the payload/envelope split, the digest
 * pre-image, the basic-account boundary — is a Payvol **design decision** and is
 * labelled as such in the ADRs, not presented as an external fact.
 *
 * @packageDocumentation
 */

/** The profile version this draft module implements. Deliberately not `"0.2"`. */
export const DRAFT_VERSION = '0.2-draft';

/**
 * A Token Standard instrument identity (ADR-0011). Structured here, where v0.1
 * carried both halves packed into one opaque string.
 */
export interface InstrumentId {
  /** Registry admin party. */
  admin: string;
  /** Instrument id within that registry (e.g. `Amulet`). */
  id: string;
}

/**
 * A settlement destination, compatible with the CIP-0112 `Account` record the
 * live devnet registry accepts (see the module note for provenance).
 *
 * **v1 boundary: basic accounts only** (ADR-0043). A *basic account* is defined
 * by Payvol as one whose {@link Account.id} is the empty string — "the owner's
 * default account at that provider, with no sub-account selector". That reading
 * is a Payvol decision, not a fact read off the registry: the live registry
 * accepted `id: "sub-1"` and `id: ""` alike, and accepted both
 * `provider = admin` and `provider = owner`, so it enforces no boundary of its
 * own (`docs/spike/00-ENVIRONMENT.md §3.5`). Whether the registry's `Account.id`
 * semantics match this reading is **OPEN** and must be confirmed before freeze.
 */
export interface Account {
  /** The party that owns the account. Non-empty. */
  owner: string;
  /** The party that provides/holds it. Non-empty. Semantics OPEN (see above). */
  provider: string;
  /** Sub-account selector. MUST be `''` in this profile — a basic account. */
  id: string;
}

/** Who is asking to be paid. Identity only — never a settlement destination. */
export interface PayeeRef {
  /** The payee's party identity. Opaque, non-empty. */
  party: string;
  /** Display name for the payer's UI. Never used for routing or matching. */
  displayName?: string;
}

/**
 * What the payer is asked to send: the **only** source of truth for the amount
 * that settles (ADR-0044).
 */
export interface RequestedReceive {
  instrument: InstrumentId;
  /** Decimal string, `.` separator, no sign/exponent/locale formatting. */
  amount: string;
  /** Where it settles. Separate from {@link PayeeRef} on purpose. */
  destination: Account;
}

/**
 * The business debt being settled, which need not be denominated in the
 * instrument that settles it (an invoice in EUR paid in CC).
 *
 * Informational only. A wallet MUST NOT derive a transfer amount from this
 * field; {@link RequestedReceive.amount} is the single source of truth. `currency`
 * is REQUIRED precisely so this can never be mistaken for the settlement amount
 * (ADR-0044).
 */
export interface CommercialAmount {
  value: string;
  /** Unit of the debt: an ISO 4217 code, or another agreed unit label. */
  currency: string;
}

/**
 * Where this request may be executed, inside the signed bytes (ADR-0042).
 *
 * REQUIRED. A signature that does not cover the execution context cannot bind
 * it, so an artifact that does not say which network it is for could be replayed
 * on another one under the same signature.
 */
export interface ExecutionScope {
  /** Opaque network label chosen by the requester, e.g. `canton-devnet`. */
  network: string;
  /** `'pinned'` requires {@link ExecutionScope.synchronizerId}. */
  synchronizerPolicy: 'any' | 'pinned';
  /** Required iff the policy is `'pinned'`; forbidden otherwise. */
  synchronizerId?: string;
}

/** What the payload demands of its own {@link SecurityEnvelope} (ADR-0041). */
export interface SecurityRequirement {
  mode: 'signatureRequired' | 'unsignedAllowed';
  /**
   * Signature suites the requester will accept. MUST be non-empty when the mode
   * is `signatureRequired`. Suite identifiers are opaque strings here: the
   * Canton external-party key/signature scheme is OPEN (ROADMAP §6, M1), so
   * naming a concrete suite would be an assumption.
   */
  allowedSuites: string[];
}

/**
 * A named condition attached to paying, declared by id.
 *
 * The request declares requirements; it never carries their **state**. Whether a
 * requirement is satisfied is resolved outside the artifact, so the same artifact
 * stays valid as the world changes around it.
 *
 * NOTE for the product lane: the Baseline v6 design says these are "checked live
 * at pay time", which would introduce a network call into a read path the landing
 * currently sells as carrying everything a wallet needs. This profile deliberately
 * implements only the **declaration** and its referential integrity; nothing here
 * fetches anything (ADR-0045).
 */
export interface RequirementDef {
  /** Unique within a payload. */
  id: string;
  /** Opaque requirement kind. */
  kind: string;
  description?: string;
}

/** One way to satisfy the request, referencing requirements by id. */
export interface PaymentOption {
  /** Unique within a payload. */
  id: string;
  /** Each entry MUST resolve to a {@link RequirementDef.id} in the same payload. */
  requirementRefs: string[];
}

/**
 * The signed-over part of a 0.2 artifact.
 *
 * The digest covers **only** this object (ADR-0038), so the same payload signed
 * and unsigned has the same digest — which is what makes a digest usable as a
 * content pin independent of authenticity.
 */
export interface PayvolPayload {
  version: typeof DRAFT_VERSION;
  type: 'transfer';
  executionScope: ExecutionScope;
  payee: PayeeRef;
  requestedReceive: RequestedReceive;
  securityRequirement: SecurityRequirement;
  commercialAmount?: CommercialAmount;
  requirementDefs?: RequirementDef[];
  options?: PaymentOption[];
  /** Correlation id held by the payee. Never written to the ledger (ADR-0046). */
  reference?: string;
  /** RFC 3339 §5.6 date-time with a mandatory offset. */
  expiry?: string;
  /** RFC 3339 §5.6 full-date. */
  dueDate?: string;
  label?: string;
  message?: string;
}

/** What an envelope's signature is bound to, beyond the payload digest (ADR-0039). */
export interface EnvelopeContext {
  /** Who signed. */
  signer: string;
  /** RFC 3339 §5.6 date-time with a mandatory offset. */
  signedAt: string;
  /** Optional key identifier within the signer's namespace. */
  keyId?: string;
}

/**
 * Authenticity, carried **outside** the payload so that attaching it does not
 * change the payload digest (ADR-0038).
 */
export interface SecurityEnvelope {
  /** Suite identifier; MUST appear in the payload's `allowedSuites`. */
  suite: string;
  context: EnvelopeContext;
  /** Standard base64 (RFC 4648 §4) over the signature input (ADR-0039). */
  signature: string;
}

/** A complete 0.2 artifact: a payload, optionally sealed by an envelope. */
export interface PayvolArtifact {
  payload: PayvolPayload;
  envelope?: SecurityEnvelope;
}

/**
 * Reason codes added by this profile. The v0.1 codes stay valid and stable; a
 * 0.2 reader reuses them where the meaning is identical (`MALFORMED`,
 * `BAD_AMOUNT`, `EXPIRED`, `UNKNOWN_TYPE`, `UNKNOWN_VERSION`, `BAD_SIGNATURE`,
 * `INPUT_TOO_LARGE`).
 */
export const Draft02ReasonCode = {
  /** A key not defined by this profile appeared. Unknown keys are rejected (ADR-0040). */
  UNKNOWN_FIELD: 'UNKNOWN_FIELD',
  /**
   * `expiry` is absent. Required in `0.2-draft` (ADR-0055).
   *
   * A request with no deadline stays payable forever, which is where replay,
   * double payment and "when is this closed" all come from. Distinct from
   * `EXPIRED`, which is a deadline that has passed: this is the absence of one.
   */
  MISSING_EXPIRY: 'MISSING_EXPIRY',
  /** `securityRequirement.mode` is `signatureRequired` and no envelope arrived (ADR-0041). */
  MISSING_ENVELOPE: 'MISSING_ENVELOPE',
  /** The envelope's suite is not in the payload's `allowedSuites` (ADR-0041). */
  UNSUPPORTED_SUITE: 'UNSUPPORTED_SUITE',
  /** A settlement destination that is not a basic account (ADR-0043). */
  NON_BASIC_ACCOUNT: 'NON_BASIC_ACCOUNT',
  /** Two `requirementDefs` share an id, or two options do (ADR-0045). */
  DUPLICATE_REQUIREMENT_ID: 'DUPLICATE_REQUIREMENT_ID',
  /** An option references a requirement id that no def defines (ADR-0045). */
  UNRESOLVED_REQUIREMENT_REF: 'UNRESOLVED_REQUIREMENT_REF',
  /** `executionScope` is absent, or its policy and `synchronizerId` disagree (ADR-0042). */
  BAD_EXECUTION_SCOPE: 'BAD_EXECUTION_SCOPE',
  /**
   * A string carried a Unicode control or format character (ADR-0051).
   *
   * These are invisible, they change the identifier, and a payer cannot review
   * a character they cannot see. Two requests that render identically to a
   * human must not be able to carry two different identifiers.
   */
  INVISIBLE_CHARACTER: 'INVISIBLE_CHARACTER',
} as const;

/** A reason code value from {@link Draft02ReasonCode}. */
export type Draft02ReasonCode = (typeof Draft02ReasonCode)[keyof typeof Draft02ReasonCode];
