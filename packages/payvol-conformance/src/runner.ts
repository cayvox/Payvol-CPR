/**
 * The conformance runner (docs/TEST-VECTORS.md §5). Loads every vector, executes
 * it against `@payvol/core`, and reports a pass/fail/skip outcome. Exported so
 * third-party Payvol implementations can self-test against the published vectors.
 *
 * Levels (SPEC.md §12): L1/L2 run the pure Payvol-layer vectors; `unverified` vectors
 * (OPEN Canton wiring, Q2–Q4) are skipped unless level `L3` is requested.
 *
 * @packageDocumentation
 */

import {
  PayvolError,
  decode,
  encode,
  percentDecode,
  sha256,
  toCanonical,
  validate,
} from '@payvol/core';
import {
  payloadDigest,
  reconcile,
  recordFromUpdate,
  resolveOffer,
  signatureInputHex,
  toCanonicalPayload,
  validateArtifact,
} from '@payvol/core/draft02';
import { ndefUriRecord, parseNdefUriRecord } from '@payvol/qr';
import type { Payvol } from '@payvol/core';
import type { EnvelopeContext, PayvolPayload } from '@payvol/core/draft02';

import type { ConformanceVector } from './types';
import { expectsError } from './types';

/** Conformance level (SPEC.md §12). */
export type ConformanceLevel = 'L1' | 'L2' | 'L3';

/** Options for {@link runVector} and for the whole-suite runner. */
export interface RunOptions {
  /** Level to run at; defaults to `L2`. `unverified` vectors run only at `L3`. */
  level?: ConformanceLevel;
}

/** The outcome of running a single vector. */
export interface VectorOutcome {
  id: string;
  category: string;
  status: 'passed' | 'failed' | 'skipped';
  /** The profile this vector pins, so results can be reported per profile. */
  specVersion?: string;
  /** Human-readable reason for a failure or skip. */
  detail?: string;
}

/** Aggregate result of a conformance run. */
export interface RunSummary {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  outcomes: VectorOutcome[];
  /** `true` when nothing failed. */
  ok: boolean;
}

/** Structural JSON equality: objects are key-order-insensitive, arrays order-sensitive. */
function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, index) => jsonEqual(item, b[index]));
  }
  if (typeof a === 'object') {
    const aKeys = Object.keys(a as object);
    const bKeys = Object.keys(b as object);
    if (aKeys.length !== bKeys.length) return false;
    const bRecord = b as Record<string, unknown>;
    return aKeys.every(
      (key) => key in bRecord && jsonEqual((a as Record<string, unknown>)[key], bRecord[key]),
    );
  }
  return false;
}

/** Assert that a decode either matches the expected object or raises the expected reason code. */
function checkDecode(uri: string, vector: ConformanceVector): void {
  if (expectsError(vector.expect)) {
    let decoded: Payvol | undefined;
    try {
      decoded = decode(uri);
    } catch (error) {
      if (error instanceof PayvolError) {
        if (error.code !== vector.expect.error) {
          throw new Error(`expected error ${vector.expect.error}, got ${error.code}`);
        }
        return;
      }
      throw error;
    }
    throw new Error(
      `expected error ${vector.expect.error} but decode succeeded: ${JSON.stringify(decoded)}`,
    );
  }
  const decoded = decode(uri);
  if (!jsonEqual(decoded, vector.expect)) {
    throw new Error(
      `decode mismatch:\n  expected ${JSON.stringify(vector.expect)}\n  actual   ${JSON.stringify(decoded)}`,
    );
  }
}

/** Run a single vector; returns normally on pass, throws with a detail message on failure. */
function executeVector(vector: ConformanceVector): void {
  switch (vector.category) {
    case 'uri-encode': {
      /* The encoder can REFUSE: a request may be valid JSON and still not fit
         the URI transport (audit F04), and that is a conformance claim. */
      if (expectsError(vector.expect)) {
        try {
          encode(vector.input as Payvol);
        } catch (error) {
          const code = error instanceof PayvolError ? error.code : undefined;
          if (code !== vector.expect.error) {
            throw new Error(`expected error ${vector.expect.error}, got ${String(code)}`);
          }
          return;
        }
        throw new Error(`expected error ${vector.expect.error}, but encoded`);
      }
      const actual = encode(vector.input as Payvol);
      const expected = (vector.expect as { uri: string }).uri;
      if (actual !== expected) {
        throw new Error(`encode mismatch:\n  expected ${expected}\n  actual   ${actual}`);
      }
      return;
    }
    case 'uri-decode': {
      checkDecode((vector.input as { uri: string }).uri, vector);
      return;
    }
    case 'percent-decode': {
      /*
       * Percent-decoding is specified behaviour (SPEC.md §4), so what it does
       * with input the grammar does not produce is a conformance question too.
       * From the September 2026 review (audit F02): a raw astral character was
       * walked one UTF-16 code unit at a time and each surrogate half was UTF-8
       * encoded on its own, so it came back as two replacement characters with
       * no error raised.
       */
      const input = vector.input as { text: string };
      if (expectsError(vector.expect)) {
        try {
          percentDecode(input.text);
        } catch (error) {
          const code = error instanceof PayvolError ? error.code : undefined;
          if (code !== vector.expect.error) {
            throw new Error(`expected error ${vector.expect.error}, got ${String(code)}`);
          }
          return;
        }
        throw new Error(`expected error ${vector.expect.error}, but decoded`);
      }
      const wanted = (vector.expect as { text: string }).text;
      const got = percentDecode(input.text);
      if (got !== wanted) {
        throw new Error(`percent-decode mismatch: expected ${wanted}, got ${got}`);
      }
      return;
    }
    case 'json-canonical': {
      /* A canonicalizer that must REFUSE some inputs needs a way to say so
         (RFC 8785 §3.2.2.2, audit F05), so this category now carries error
         vectors alongside the byte-equality ones. */
      if (expectsError(vector.expect)) {
        try {
          toCanonical((vector.input as { json: Payvol }).json);
        } catch (error) {
          const code = error instanceof PayvolError ? error.code : undefined;
          if (code !== vector.expect.error) {
            throw new Error(`expected error ${vector.expect.error}, got ${String(code)}`);
          }
          return;
        }
        throw new Error(`expected error ${vector.expect.error}, but canonicalized`);
      }
      const expected = vector.expect as { canonical: string; sha256: string };
      const canonical = toCanonical((vector.input as { json: Payvol }).json);
      if (canonical !== expected.canonical) {
        throw new Error(
          `canonical mismatch:\n  expected ${expected.canonical}\n  actual   ${canonical}`,
        );
      }
      const digest = sha256(canonical);
      if (digest !== expected.sha256) {
        throw new Error(`sha256 mismatch:\n  expected ${expected.sha256}\n  actual   ${digest}`);
      }
      return;
    }
    case 'ndef-uri': {
      /* The READ direction. A vector giving `hex` exercises the parser rather
         than the writer, which is where the robustness findings live (F06). */
      const asRead = vector.input as { hex?: string };
      if (asRead.hex !== undefined) {
        const raw = Uint8Array.from(
          asRead.hex.match(/.{2}/g)?.map((byte) => parseInt(byte, 16)) ?? [],
        );
        if (expectsError(vector.expect)) {
          try {
            parseNdefUriRecord(raw);
          } catch (error) {
            const code = error instanceof PayvolError ? error.code : undefined;
            if (code !== vector.expect.error) {
              throw new Error(`expected error ${vector.expect.error}, got ${String(code)}`);
            }
            return;
          }
          throw new Error(`expected error ${vector.expect.error}, but parsed`);
        }
        const wanted = (vector.expect as { uri: string }).uri;
        const got = parseNdefUriRecord(raw);
        if (got !== wanted) throw new Error(`ndef parse mismatch: expected ${wanted}, got ${got}`);
        return;
      }
      /* The WRITE direction. A refusal is a result here too (A09): the encoder
         must not write a record its own parser rejects, so "this URI produces
         no record" is as much a pinned behaviour as "this URI produces these
         bytes". */
      const toWrite = (vector.input as { uri: string }).uri;
      if (expectsError(vector.expect)) {
        try {
          ndefUriRecord(toWrite);
        } catch (error) {
          const code = error instanceof PayvolError ? error.code : undefined;
          if (code !== vector.expect.error) {
            throw new Error(`expected error ${vector.expect.error}, got ${String(code)}`);
          }
          return;
        }
        throw new Error(`expected error ${vector.expect.error}, but encoded`);
      }
      const bytes = ndefUriRecord(toWrite);
      const actual = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const expected = (vector.expect as { hex: string }).hex;
      if (actual !== expected) {
        throw new Error(`ndef mismatch:\n  expected ${expected}\n  actual   ${actual}`);
      }
      return;
    }
    case 'validate': {
      const input = vector.input as { json?: unknown; uri?: string; now?: string };
      const options = input.now === undefined ? undefined : { now: new Date(input.now) };
      const subject = input.uri === undefined ? input.json : input.uri;
      const result = validate(subject, options);
      if (expectsError(vector.expect)) {
        if (result.valid) throw new Error(`expected error ${vector.expect.error}, but valid`);
        if (result.code !== vector.expect.error) {
          throw new Error(`expected error ${vector.expect.error}, got ${result.code}`);
        }
        return;
      }
      if (!result.valid) {
        throw new Error(`expected valid, got ${result.code}: ${result.message}`);
      }
      return;
    }
    // --- profile 0.2-draft (ADR-0037) -----------------------------------
    case 'draft02-canonical': {
      const expected = vector.expect as { canonical: string; digest: string };
      const payload = (vector.input as { payload: PayvolPayload }).payload;
      const canonical = toCanonicalPayload(payload);
      if (canonical !== expected.canonical) {
        throw new Error(
          `canonical mismatch:\n  expected ${expected.canonical}\n  actual   ${canonical}`,
        );
      }
      const digest = payloadDigest(payload);
      if (digest !== expected.digest) {
        throw new Error(`digest mismatch:\n  expected ${expected.digest}\n  actual   ${digest}`);
      }
      return;
    }
    case 'draft02-digest': {
      // Pins the property the payload/envelope split exists for: attaching an
      // envelope must not move the payload digest (ADR-0038).
      const input = vector.input as { payload: PayvolPayload };
      const expected = vector.expect as { digest: string };
      const digest = payloadDigest(input.payload);
      if (digest !== expected.digest) {
        throw new Error(`digest mismatch:\n  expected ${expected.digest}\n  actual   ${digest}`);
      }
      return;
    }
    case 'draft02-signature-input': {
      const input = vector.input as { context: EnvelopeContext; digest: string };
      const expected = vector.expect as { hex: string };
      const actual = signatureInputHex(input.context, input.digest);
      if (actual !== expected.hex) {
        throw new Error(
          `signature input mismatch:\n  expected ${expected.hex}\n  actual   ${actual}`,
        );
      }
      return;
    }
    case 'draft02-validate': {
      const input = vector.input as { artifact: unknown; now?: string };
      const options = input.now === undefined ? undefined : { now: new Date(input.now) };
      const result = validateArtifact(input.artifact, options);
      if (expectsError(vector.expect)) {
        if (result.valid) throw new Error(`expected error ${vector.expect.error}, but valid`);
        if (result.code !== vector.expect.error) {
          throw new Error(`expected error ${vector.expect.error}, got ${result.code}`);
        }
        return;
      }
      if (!result.valid) {
        throw new Error(`expected valid, got ${result.code}: ${result.message}`);
      }
      return;
    }
    case 'draft02-observe': {
      /* Pins `recordFromUpdate` over raw ledger responses, including malformed
         ones: the function's contract is {ok:false, missing} rather than a
         throw (second review, N05). */
      const input = vector.input as {
        rawResponse: unknown;
        recordInput: Parameters<typeof recordFromUpdate>[1];
      };
      const expect = vector.expect as {
        ok: boolean;
        missingIncludes?: string[];
        lifecycle?: string;
      };
      const outcome = recordFromUpdate(input.rawResponse, input.recordInput);
      if (outcome.ok !== expect.ok) {
        throw new Error(
          `expected ok=${String(expect.ok)}, got ok=${String(outcome.ok)}` +
            (outcome.ok ? '' : ` (${outcome.missing.join(', ')})`),
        );
      }
      /* What a record PROVES is part of the contract, not a detail (A01). */
      if (expect.lifecycle !== undefined) {
        const got = outcome.ok ? outcome.record.lifecycle : undefined;
        if (got !== expect.lifecycle) {
          throw new Error(`expected lifecycle ${expect.lifecycle}, got ${String(got)}`);
        }
      }
      for (const needle of expect.missingIncludes ?? []) {
        const list = outcome.ok ? [] : outcome.missing;
        if (!list.some((entry) => entry.includes(needle))) {
          throw new Error(`expected missing to include "${needle}", got [${list.join(', ')}]`);
        }
      }
      return;
    }
    case 'draft02-resolve': {
      /* An offer, the update that ended it, and what the record then proves
         (R02, R03). The offer half goes through `recordFromUpdate` so a vector
         cannot smuggle in a record the adapter would not have produced. */
      const input = vector.input as {
        offerUpdate: unknown;
        resolvingUpdate: unknown;
        recordInput: Parameters<typeof recordFromUpdate>[1];
      };
      const expect = vector.expect as {
        ok: boolean;
        lifecycle?: string;
        amount?: string;
        missingIncludes?: string[];
        resolution?: Record<string, string>;
      };
      const offer = recordFromUpdate(input.offerUpdate, input.recordInput);
      if (!offer.ok) {
        throw new Error(`the offer update did not parse: ${offer.missing.join(', ')}`);
      }
      const outcome = resolveOffer(offer.record, input.resolvingUpdate, input.recordInput);
      if (outcome.ok !== expect.ok) {
        throw new Error(
          `expected ok=${String(expect.ok)}, got ok=${String(outcome.ok)}` +
            (outcome.ok ? ` (${outcome.record.lifecycle})` : ` (${outcome.missing.join(', ')})`),
        );
      }
      for (const needle of expect.missingIncludes ?? []) {
        const list = outcome.ok ? [] : outcome.missing;
        if (!list.some((entry) => entry.includes(needle))) {
          throw new Error(`expected missing to include "${needle}", got [${list.join(', ')}]`);
        }
      }
      if (outcome.ok) {
        if (expect.lifecycle !== undefined && outcome.record.lifecycle !== expect.lifecycle) {
          throw new Error(
            `expected lifecycle ${expect.lifecycle}, got ${outcome.record.lifecycle}`,
          );
        }
        if (expect.amount !== undefined && outcome.record.amount !== expect.amount) {
          throw new Error(`expected amount ${expect.amount}, got ${outcome.record.amount}`);
        }
        for (const [field, want] of Object.entries(expect.resolution ?? {})) {
          const got = (
            outcome.record.resolution as unknown as Record<string, string> | undefined
          )?.[field];
          if (got !== want) throw new Error(`expected resolution.${field} ${want}, got ${got}`);
        }
      }
      return;
    }
    case 'draft02-reconcile': {
      /*
       * Pins what `reconcile()` may certify. These vectors come from the
       * September 2026 independent review (tools/audit-2026-09): each one is a
       * case where the reconciler reported `eligible-for-closure` for evidence
       * it had not actually checked, so they fail on the audited commit and
       * pass only once the axis degrades honestly.
       */
      const input = vector.input as {
        payload: unknown;
        requestDigest: string;
        observations: readonly unknown[];
        policy: unknown;
      };
      const expect = vector.expect as {
        closureReadiness?: string;
        status?: Record<string, string>;
        flags?: string[];
        aggregateTotal?: string | null;
      };
      const record = reconcile(
        input.payload as never,
        input.requestDigest,
        input.observations as never,
        input.policy as never,
      );
      if (
        expect.closureReadiness !== undefined &&
        record.closureReadiness !== expect.closureReadiness
      ) {
        throw new Error(
          `expected closureReadiness ${expect.closureReadiness}, got ${record.closureReadiness}`,
        );
      }
      for (const [axis, want] of Object.entries(expect.status ?? {})) {
        const got = (record.status as unknown as Record<string, string>)[axis];
        if (got !== want) throw new Error(`expected ${axis} ${want}, got ${got}`);
      }
      for (const flag of expect.flags ?? []) {
        if (!record.flags.includes(flag as never)) {
          throw new Error(`expected flag ${flag}, got [${record.flags.join(', ')}]`);
        }
      }
      if (expect.aggregateTotal !== undefined) {
        const got = record.aggregate === null ? null : record.aggregate.total;
        if (got !== expect.aggregateTotal) {
          throw new Error(`expected aggregate total ${expect.aggregateTotal}, got ${got}`);
        }
      }
      return;
    }
    case 'cross-profile': {
      // One artifact, two readers: each must refuse the other's profile with a
      // named reason rather than half-understanding it (ADR-0037).
      const input = vector.input as {
        reader: '0.1' | '0.2-draft';
        artifact: unknown;
        now?: string;
      };
      const options = input.now === undefined ? undefined : { now: new Date(input.now) };
      const result =
        input.reader === '0.1'
          ? validate(input.artifact, options)
          : validateArtifact(input.artifact, options);
      if (expectsError(vector.expect)) {
        if (result.valid) throw new Error(`expected error ${vector.expect.error}, but valid`);
        if (result.code !== vector.expect.error) {
          throw new Error(`expected error ${vector.expect.error}, got ${result.code}`);
        }
        return;
      }
      if (!result.valid) throw new Error(`expected valid, got ${result.code}`);
      return;
    }
    default:
      throw new Error(`no runner implemented for category "${vector.category}"`);
  }
}

/** Run one vector at the given level, returning its {@link VectorOutcome} (never throws). */
export function runVector(
  vector: ConformanceVector,
  level: ConformanceLevel = 'L2',
): VectorOutcome {
  const base = { id: vector.id, category: vector.category, specVersion: vector.specVersion };
  if (vector.unverified && level !== 'L3') {
    return {
      ...base,
      status: 'skipped',
      detail: 'unverified — depends on OPEN Canton wiring (L3)',
    };
  }
  try {
    executeVector(vector);
    return { ...base, status: 'passed' };
  } catch (error) {
    return {
      ...base,
      status: 'failed',
      detail: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Render a {@link RunSummary} as human-readable text (used by the CLI). */
export function formatSummary(summary: RunSummary): string {
  const lines: string[] = [];
  for (const outcome of summary.outcomes) {
    if (outcome.status === 'failed') {
      lines.push(`FAIL ${outcome.id} — ${outcome.detail ?? 'unknown'}`);
    } else if (outcome.status === 'skipped') {
      lines.push(`SKIP ${outcome.id} — ${outcome.detail ?? ''}`);
    }
  }
  // Per-profile breakdown, counted from the outcomes rather than typed, so the
  // numbers cannot drift from the suite (ADR-0037).
  const byProfile = new Map<string, { passed: number; failed: number; skipped: number }>();
  for (const outcome of summary.outcomes) {
    const key = outcome.specVersion ?? 'unversioned';
    const row = byProfile.get(key) ?? { passed: 0, failed: 0, skipped: 0 };
    row[outcome.status] += 1;
    byProfile.set(key, row);
  }
  for (const profile of [...byProfile.keys()].sort()) {
    const row = byProfile.get(profile)!;
    const total = row.passed + row.failed + row.skipped;
    lines.push(
      `  profile ${profile}: ${row.passed} passed, ${row.failed} failed, ` +
        `${row.skipped} skipped (${total})`,
    );
  }
  lines.push(
    `${summary.ok ? 'PASS' : 'FAIL'}: ${summary.passed} passed, ${summary.failed} failed, ` +
      `${summary.skipped} skipped (${summary.total} total)`,
  );
  return lines.join('\n');
}
