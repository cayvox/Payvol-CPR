/**
 * Core Payvol data model (SPEC.md §5/§6).
 *
 * Payvol's own data model (the URI grammar, the JSON shape, and these field names)
 * is a design decision (ADR-0002/0003), not an external fact. The Canton-side
 * identifiers it carries (`recipient` PartyId, `instrument` id) are treated as
 * **opaque non-empty strings** here: their exact Canton serialization is still
 * OPEN (ROADMAP.md §6, Q2/Q6) and MUST NOT be assumed.
 *
 * @packageDocumentation
 */

/** The Payvol spec version this package implements (SPEC.md §5.1). */
export const SPEC_VERSION = '0.1';

/**
 * Every profile version this implementation actually implements (SPEC.md §5.1).
 *
 * `validate` rejects a present-but-unlisted `version` with
 * {@link PayvolReasonCode.UNKNOWN_VERSION} rather than parsing it as though it
 * were {@link SPEC_VERSION} (ADR-0033). A profile bump is only safe if deployed
 * readers of the older profile refuse the newer one outright: a reader that
 * half-understands a future artifact is worse than one that declines it.
 *
 * An **absent** version is not an unknown version — the `canton:` URI form
 * carries no `version` at all (SPEC.md §4.1), so it defaults to
 * {@link SPEC_VERSION}.
 */
export const SUPPORTED_VERSIONS: readonly string[] = [SPEC_VERSION];

/**
 * Discriminator for the two Payvol forms (SPEC.md §3):
 * - `transfer` — a self-contained Static Transfer Request (SPEC.md §7.1).
 * - `transaction` — a Dynamic Transaction Request pointing at an HTTPS endpoint
 *   (SPEC.md §7.2).
 */
export type PayvolType = 'transfer' | 'transaction';

/**
 * A Static Transfer Request: a self-contained Payvol a wallet can fulfil with no
 * server round-trip (SPEC.md §7.1). `recipient` and `instrument` are opaque
 * non-empty strings (Q2/Q6).
 */
export interface TransferPayvol {
  /** Spec version (SPEC.md §5.1). Always {@link SPEC_VERSION} for this draft. */
  version: string;
  type: 'transfer';
  /** Payee party (or CNS name, Q6). ISO 20022 *Creditor*. Opaque, non-empty. */
  recipient: string;
  /** Token Standard asset id (Q2). Opaque, non-empty. */
  instrument: string;
  /** Optional decimal string; if absent the payer enters it. `.` separator, no locale formatting. */
  amount?: string;
  /** Human reason; the wallet writes it to the Token Standard `reason` metadata key (SPEC.md §8). */
  reason?: string;
  /** Correlation id for private reconciliation (ISO 20022 *EndToEndId*). */
  reference?: string;
  /**
   * RFC 3339 §5.6 `date-time` **with a mandatory offset** (`Z` or `±HH:MM`),
   * after which wallets SHOULD reject the request. Validated strictly, not with
   * `Date.parse` (ADR-0036).
   */
  expiry?: string;
  /**
   * RFC 3339 §5.6 `full-date` (`YYYY-MM-DD`) — settle-by date
   * (display/scheduling). A date-time is rejected: this is a date, and a more
   * precise value here would mean something the field does not define (ADR-0036).
   */
  dueDate?: string;
  /** Who is requesting (display). */
  label?: string;
  /** Free-text note (display). */
  message?: string;
  /** Requester identity for a signed Payvol (JSON form only; carried, not yet verified until M1). */
  signer?: string;
  /** Base64 signature over the canonical JSON sans `signature` (JSON form only; M1). */
  signature?: string;
}

/**
 * A Dynamic Transaction Request: a Payvol pointing at an HTTPS endpoint that returns
 * a prepared transaction (SPEC.md §7.2).
 */
export interface TransactionPayvol {
  /** Spec version (SPEC.md §5.1). */
  version: string;
  type: 'transaction';
  /** HTTPS endpoint implementing the Transaction Request protocol (MUST be `https`). */
  url: string;
  /**
   * Allowed **hostnames** for the dynamic endpoint (anti-phishing, SPEC.md §10).
   * JSON form only. Bare hostnames, not full origins — no scheme, no port, no
   * wildcards. If present, it MUST contain the host of this artifact's own
   * {@link TransactionPayvol.url}, or the artifact is self-contradictory and is
   * rejected with `DOMAIN_MISMATCH` (ADR-0035).
   *
   * The core checks only that internal consistency. Binding the request to the
   * origin it was *obtained from* is context this library does not have, and
   * stays a wallet responsibility (SPEC.md §10).
   */
  domains?: string[];
  /** Requester identity for a signed Payvol (JSON form only; M1). */
  signer?: string;
  /** Base64 signature over the canonical JSON sans `signature` (JSON form only; M1). */
  signature?: string;
}

/** A Payvol artifact in object form: a discriminated union on {@link PayvolType}. */
export type Payvol = TransferPayvol | TransactionPayvol;

/**
 * Stable reason codes for parse/validation failures. Kept stable across a spec
 * version so conformance vectors and cross-implementation error handling agree
 * (docs/TEST-VECTORS.md §3). Decode raises the structural ones; `validate`
 * (PR feat/cpr-core-canonical-validate) reuses the same set for object input.
 */
export const PayvolReasonCode = {
  /** Transfer with no `recipient`. */
  MISSING_RECIPIENT: 'MISSING_RECIPIENT',
  /** Transfer with no `instrument`. */
  MISSING_INSTRUMENT: 'MISSING_INSTRUMENT',
  /** Transaction with no `url`. */
  MISSING_URL: 'MISSING_URL',
  /** `amount` is not a clean decimal string. */
  BAD_AMOUNT: 'BAD_AMOUNT',
  /** Dynamic `url` does not use the `https` scheme. */
  BAD_URL_SCHEME: 'BAD_URL_SCHEME',
  /** Request evaluated after its `expiry`. */
  EXPIRED: 'EXPIRED',
  /** `type` is neither `transfer` nor `transaction`. */
  UNKNOWN_TYPE: 'UNKNOWN_TYPE',
  /** `version` names a profile this implementation does not implement (ADR-0033). */
  UNKNOWN_VERSION: 'UNKNOWN_VERSION',
  /** `signature` is present but is not syntactically standard base64 (ADR-0034). */
  BAD_SIGNATURE: 'BAD_SIGNATURE',
  /** `domains` is present but does not contain the host of the artifact's own `url` (ADR-0035). */
  DOMAIN_MISMATCH: 'DOMAIN_MISMATCH',
  /** Input larger than the accepted bound (untrusted-input defence). */
  INPUT_TOO_LARGE: 'INPUT_TOO_LARGE',
  /** Structurally malformed input (bad URI grammar, bad percent-encoding, non-object JSON, …). */
  MALFORMED: 'MALFORMED',
} as const;

/** A reason code value from {@link PayvolReasonCode}. */
export type PayvolReasonCode = (typeof PayvolReasonCode)[keyof typeof PayvolReasonCode];

/** Error thrown by the Payvol core on parse/structural failures, carrying a stable {@link PayvolReasonCode}. */
export class PayvolError extends Error {
  readonly code: PayvolReasonCode;

  constructor(code: PayvolReasonCode, message?: string) {
    super(message ?? code);
    this.name = 'PayvolError';
    this.code = code;
  }
}

/** Largest artifact (URI or JSON string) the parsers will accept, in bytes/chars. */
export const MAX_ARTIFACT_LENGTH = 8192;
