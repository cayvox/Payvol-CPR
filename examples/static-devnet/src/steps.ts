/**
 * Pure steps of the static-devnet demo: everything here is deterministic and
 * unit-tested; no network, no filesystem beyond what the caller passes in.
 *
 * External shapes referenced (verified sources, see docs/RESEARCH-CANTON.md):
 * - Transfer choice arguments: Q2 (TransferInstructionV1.daml @ splice@fcdadce)
 * - reason metadata key: Q2 (CIP-0056 §Metadata)
 * - Factory request/response: splice@0.6.9 transfer-instruction-v1.yaml
 * - Prepare/execute JSON shapes: Q3 + the live participant's /docs/openapi (3.5.5)
 */

import { encode, decode, splitInstrument as coreSplitInstrument, validate } from '@payvol/core';
import type { TransferPayvol } from '@payvol/core';

/** The verified reason metadata key (Q2; CIP-0056). */
export const REASON_KEY = 'splice.lfdecentralizedtrust.org/reason';

/** Required .env variables for the demo (schema: .env.example). */
export const REQUIRED_ENV = [
  'PAYVOL_LEDGER_JSON_API_BASE_URL',
  'PAYVOL_LEDGER_HOST_HEADER',
  'PAYVOL_PAYER_PARTY',
  'PAYVOL_PAYER_KEY_FILE',
  'PAYVOL_RECIPIENT_PARTY',
  'PAYVOL_SCAN_BASE_URL',
] as const;

/** Parse a .env file's text into a map (no interpolation, no export keywords). */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]!] = m[2]!;
  }
  return out;
}

/** Validate that every required variable is present and non-empty. */
export function checkEnv(env: Record<string, string>): string[] {
  return REQUIRED_ENV.filter((k) => !env[k]);
}

/**
 * Read the instrument identity from the Q4 capture fixture (hard rule: never
 * hand-typed). Input is the parsed JSON of
 * `packages/payvol-conformance/fixtures/registry-devnet-scan-cc.json`.
 */
export function instrumentFromFixture(fixture: {
  responses: { info: { adminId: string }; instruments: { instruments: { id: string }[] } };
}): { admin: string; id: string } {
  const admin = fixture.responses.info.adminId;
  const id = fixture.responses.instruments.instruments[0]?.id;
  if (!admin || !id) throw new Error('fixture missing adminId or instrument id');
  return { admin, id };
}

/** Deterministic inputs for building the demo request. */
export interface DemoRequestInput {
  recipient: string;
  instrumentAdmin: string;
  instrumentId: string;
  amount: string;
  /** ISO date (YYYY-MM-DD) used in the reference. */
  date: string;
  /** RFC 3339 expiry timestamp. */
  expiry: string;
}

/**
 * Build the static Payvol request. The v0.1 opaque `instrument` string carries
 * both InstrumentId parts as `<admin>/<id>` (ADR-0011: structured carriage is
 * a v1 change; the demo documents the packing it uses).
 */
export function buildDemoRequest(input: DemoRequestInput): TransferPayvol {
  return {
    version: '0.1',
    type: 'transfer',
    recipient: input.recipient,
    instrument: `${input.instrumentAdmin}/${input.instrumentId}`,
    amount: input.amount,
    reason: `Payvol demo invoice ${reference(input.date)}`,
    reference: reference(input.date),
    expiry: input.expiry,
    label: 'Payvol M0 demo',
    message: 'Static request settled on Canton devnet',
  };
}

/** The demo reference id: PAYVOL-DEMO-<date>. */
export function reference(date: string): string {
  return `PAYVOL-DEMO-${date}`;
}

/**
 * Split the demo's opaque instrument packing back into {admin, id}, with
 * `@payvol/core`'s splitter (first `/`, as `validate()` reads it), refusing an
 * empty part. This used the last `/`.
 */
export function splitInstrument(instrument: string): { admin: string; id: string } {
  const parts = coreSplitInstrument(instrument);
  if (parts === undefined || parts.admin === '' || parts.id === '') {
    throw new Error('instrument is not admin/id packed');
  }
  return { admin: parts.admin, id: parts.id };
}

/**
 * Full artifact round trip (the "shared over any channel" proof):
 * encode -> decode -> re-encode must be the identity, and validate() must pass.
 *
 * `now` is injectable so tests pin the expiry check to a fixed instant instead
 * of the wall clock; the demo passes nothing and gets real time.
 */
export function artifactRoundTrip(request: TransferPayvol, now?: Date): { uri: string } {
  const uri = encode(request);
  const decoded = decode(uri);
  const reEncoded = encode(decoded);
  if (reEncoded !== uri) throw new Error('round trip not stable');
  const result = validate(decoded, now === undefined ? undefined : { now });
  if (!result.valid) throw new Error(`decoded artifact invalid: ${result.code}`);
  return { uri };
}

/**
 * TransferFactory_Transfer choice arguments (Q2-verified record shape).
 * `extraArgs.context` carries the registry's choiceContextData verbatim.
 */
export function buildTransferChoiceArgs(input: {
  instrumentAdmin: string;
  instrumentId: string;
  payer: string;
  recipient: string;
  amount: string;
  requestedAt: string;
  executeBefore: string;
  holdingCids: string[];
  reason: string;
  registryContext?: unknown;
}): Record<string, unknown> {
  return {
    expectedAdmin: input.instrumentAdmin,
    transfer: {
      sender: input.payer,
      receiver: input.recipient,
      amount: input.amount,
      instrumentId: { admin: input.instrumentAdmin, id: input.instrumentId },
      requestedAt: input.requestedAt,
      executeBefore: input.executeBefore,
      inputHoldingCids: input.holdingCids,
      meta: { values: { [REASON_KEY]: input.reason } },
    },
    extraArgs: {
      context: input.registryContext ?? { values: {} },
      meta: { values: {} },
    },
  };
}

/**
 * The external party's key fingerprint: for a single-key external party the
 * party namespace suffix IS the signing-key fingerprint (confirmed in the
 * party-allocation ceremony, where publicKeyFingerprint became the party
 * suffix).
 */
export function fingerprintOfParty(party: string): string {
  const i = party.indexOf('::');
  if (i < 0) throw new Error('not a qualified party id');
  return party.slice(i + 2);
}

/**
 * Find a settled transfer by reference inside reason metadata among update
 * events (private reconciliation: the payee matches against its OWN ledger
 * view). `events` is any array of created-event-like objects.
 */
export function reconcileByReference(
  events: { createArgument?: unknown; templateId?: string }[],
  ref: string,
): { templateId?: string; createArgument?: unknown }[] {
  return events.filter((e) => {
    const s = JSON.stringify(e.createArgument ?? {});
    return s.includes(ref);
  });
}
