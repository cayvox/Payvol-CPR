/**
 * The ONE place the product pages touch the request encoder.
 *
 * WHY THIS EXISTS. The protocol lane is changing the request shape underneath
 * these pages: the profile splits the artifact into a payload and a security
 * envelope, `recipient` becomes a payee reference plus a settlement
 * destination, and the single `amount` splits into a commercial amount and a
 * requested receive. Every one of those changes the field names a component
 * would otherwise read.
 *
 * So no component reads request fields directly. A page describes a request in
 * product terms, this module adapts that to whatever the current encoder wants,
 * and every derived string the page needs comes back in one object. When the
 * new profile lands, this file changes and every page follows.
 *
 * THE RULE, stated so it can be checked: if you find yourself importing a type
 * from `@payvol/core` into a component, stop and put it behind this module.
 * `request-shape.test.ts` asserts that no product page or product component
 * imports the encoder.
 *
 * WRITTEN TODAY AGAINST v0.1. `toEncoderInput` below is the whole adapter, and
 * it is deliberately the only function that names a v0.1 field.
 */
import { decode, encode, sha256, splitInstrument, toCanonical, validate } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';
import { qrPayload } from '@payvol/qr';

/**
 * A request in PRODUCT terms.
 *
 * These names are chosen to survive the profile change: a payee is a payee
 * whatever the wire calls it, and an instrument is an admin plus an id whether
 * v0.1 carries it as one opaque string or v1 carries it structured.
 */
export interface RequestInput {
  /** Who is being paid, as the page wants to show it. */
  payee: string;
  /** The instrument registry's admin party. */
  instrumentAdmin: string;
  /** The instrument id within that registry. */
  instrumentId: string;
  /** Decimal string. Absent means the payer enters it. */
  amount?: string;
  /** Correlation id the payee reconciles against. */
  reference?: string;
  /** RFC 3339 timestamp. */
  expiry?: string;
  /** Human reason, carried into the transfer's metadata. */
  reason?: string;
  /** Who is asking, for display. */
  label?: string;
}

/** An instrument, split the way every page wants to render it. */
export interface InstrumentDisplay {
  admin: string;
  id: string;
  /** `admin/id`, the form v0.1 puts on the wire. */
  wire: string;
  /** `prefix::1220abcd…471a`, for a line that cannot hold the whole party. */
  shortAdmin: string;
}

/** Everything a page needs about one request, all of it derived. */
export interface RequestDisplay {
  payee: string;
  amount: string | null;
  /** `1,245.40`. Null when the request carries no amount. */
  amountGrouped: string | null;
  instrument: InstrumentDisplay;
  reference: string | null;
  expiry: string | null;
  /** The `canton:` URI, from the encoder. */
  uri: string;
  /** The exact bytes a requester signs (JCS, RFC 8785). */
  canonical: string;
  /** Lowercase hex SHA-256 of those bytes. */
  digest: string;
  /** `c7f2…c6a3`, the form the pages print. */
  shortDigest: string;
  /** What a QR symbol should carry. */
  qr: string;
}

/**
 * THE ADAPTER. The only function in the site that names a v0.1 field.
 *
 * v0.1 carries the instrument as one opaque string holding both parts
 * (SPEC.md section 4.1, ADR-0011: structured encoding is deferred), so the two
 * product-side fields are joined here rather than at every call site.
 */
export function toEncoderInput(input: RequestInput): TransferPayvol {
  const request: TransferPayvol = {
    version: '0.1',
    type: 'transfer',
    recipient: input.payee,
    instrument: `${input.instrumentAdmin}/${input.instrumentId}`,
  };
  if (input.amount !== undefined) request.amount = input.amount;
  if (input.reference !== undefined) request.reference = input.reference;
  if (input.expiry !== undefined) request.expiry = input.expiry;
  if (input.reason !== undefined) request.reason = input.reason;
  if (input.label !== undefined) request.label = input.label;
  return request;
}

/** `1245.40` becomes `1,245.40`. Thousands only; the fraction is untouched. */
function group(value: string): string {
  const [whole, fraction] = value.split('.');
  const grouped = Number(whole).toLocaleString('en-US');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** `prefix::1220abcdef…471a`. Returns the input unchanged if it has no `::`. */
function shortenParty(party: string): string {
  const [prefix, hash] = party.split('::');
  if (hash === undefined) return party;
  return `${prefix}::${hash.slice(0, 8)}…${hash.slice(-4)}`;
}

/**
 * The moment every product sample is judged at. Not the build's clock.
 *
 * A sample carries a fixed expiry, because the URI, the digest and the QR on the
 * page are derived from it and must not change from one build to the next. It
 * was checked against `new Date()`, so the sample was valid until its expiry
 * passed and then stopped the build: the how-it-works sample expired on
 * 2026-09-20, and from that day `main` no longer built, with no change to any
 * file. A check that passes or fails by the calendar is not a check of the page.
 *
 * So the samples are judged as of the day they were written: 2026-08-22, the
 * commit (`cc46ede`) that gave the how-it-works sample its expiry. A sample that
 * was already expired on that day still fails, which is what the guard is for.
 */
export const SAMPLE_CLOCK = new Date('2026-08-22T00:00:00Z');

/**
 * Describe a request for display. Everything on the returned object is derived
 * by running the packages; nothing is typed.
 *
 * @throws if the request does not validate as of {@link SAMPLE_CLOCK}, because a
 * product page must never render an artifact the reference implementation would
 * reject. The build stops with the reason code rather than the page shipping a
 * bad example.
 */
export function describeRequest(input: RequestInput): RequestDisplay {
  const encoderInput = toEncoderInput(input);

  const checked = validate(encoderInput, { now: SAMPLE_CLOCK });
  if (!checked.valid) {
    throw new Error(
      `a product page tried to show a request that does not validate: ${checked.code} (${checked.message})`,
    );
  }

  const canonical = toCanonical(checked.payvol);
  const digest = sha256(canonical);

  return {
    payee: input.payee,
    amount: input.amount ?? null,
    amountGrouped: input.amount === undefined ? null : group(input.amount),
    instrument: {
      admin: input.instrumentAdmin,
      id: input.instrumentId,
      wire: `${input.instrumentAdmin}/${input.instrumentId}`,
      shortAdmin: shortenParty(input.instrumentAdmin),
    },
    reference: input.reference ?? null,
    expiry: input.expiry ?? null,
    uri: encode(checked.payvol),
    canonical,
    digest,
    shortDigest: `${digest.slice(0, 4)}…${digest.slice(-4)}`,
    qr: qrPayload(checked.payvol),
  };
}

/**
 * Read a `canton:` URI back into product terms.
 *
 * The landing's client islands re-derive their values in the browser from what
 * the page rendered, which means going the other way: URI in, product shape
 * out. Doing that here rather than in five islands is the whole point of the
 * boundary. Returns null on anything the decoder rejects, because an island
 * that cannot re-derive should leave the served markup alone rather than
 * replace it with an error.
 */
export function parseUri(uri: string): RequestInput | null {
  let decoded;
  try {
    decoded = decode(uri);
  } catch {
    return null;
  }
  if (decoded.type !== 'transfer') return null;

  // v0.1 carries both instrument parts in one opaque string (SPEC 4.1). Split
  // with the package's own function, at the first `/`, the way validate() reads
  // it; this used the last one.
  const parts = splitInstrument(decoded.instrument);
  if (parts === undefined || parts.admin === '') return null;

  const input: RequestInput = {
    payee: decoded.recipient,
    instrumentAdmin: parts.admin,
    instrumentId: parts.id,
  };
  if (decoded.amount !== undefined) input.amount = decoded.amount;
  if (decoded.reference !== undefined) input.reference = decoded.reference;
  if (decoded.expiry !== undefined) input.expiry = decoded.expiry;
  if (decoded.reason !== undefined) input.reason = decoded.reason;
  if (decoded.label !== undefined) input.label = decoded.label;
  return input;
}

/**
 * Does this URI survive a decode and re-encode unchanged?
 *
 * The hero card and the surface section both assert round-trip stability in the
 * browser, against the URI the build put in the markup. Same question, one
 * implementation.
 */
export function uriRoundTrips(uri: string): boolean {
  try {
    return encode(decode(uri)) === uri;
  } catch {
    return false;
  }
}

/**
 * Describe a request, or return null instead of throwing.
 *
 * `describeRequest` throws, which is right at build time: a page that would
 * render an invalid artifact should fail the build. In a browser island the
 * same failure should leave the served markup in place, so this is the variant
 * the islands use.
 */
export function tryDescribeRequest(input: RequestInput): RequestDisplay | null {
  try {
    return describeRequest(input);
  } catch {
    return null;
  }
}
