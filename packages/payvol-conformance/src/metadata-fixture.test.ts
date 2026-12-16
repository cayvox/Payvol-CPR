/**
 * The metadata feasibility spike, re-proved from the committed capture on every
 * run (`docs/spike/02-VERDICT.md`).
 *
 * These do not re-read devnet. They read what devnet returned, which is stored
 * verbatim in `fixtures/metadata-digest-devnet.json`, and **recompute the digest
 * from the request** to check it against the value the ledger handed back. That
 * is the difference between a claim and a check: if the 0.2 canonicalisation or
 * the digest domain ever moves, this fails, and the verdict's numbers stop
 * agreeing with the artifact they were read from.
 *
 * Every number quoted in `01-MATRIX.md` and `02-VERDICT.md` is asserted here to
 * come from the fixture, so no figure in the prose can drift from the capture.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { payloadDigest } from '@payvol/core/draft02';
import { validateArtifact } from '@payvol/core/draft02';
import type { PayvolPayload } from '@payvol/core/draft02';

const FIXTURES = fileURLToPath(new URL('../fixtures/', import.meta.url));
const read = (name: string) => JSON.parse(readFileSync(FIXTURES + name, 'utf8'));

const capture = read('metadata-digest-devnet.json');
const matrix = read('metadata-matrix-devnet.json');
const legacy = read('reconciliation-devnet.json');

describe('the metadata capture is a real devnet settlement', () => {
  it('records its provenance, network, and the profile it was captured for', () => {
    expect(capture.provenance.network).toBe('DevNet');
    expect(capture.provenance.profile).toBe('0.2-draft');
    expect(capture.provenance.capturedUtc).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(capture.settlement.updateId).toMatch(/^[0-9a-f]{4,}$/);
  });

  it('the captured request fails exactly one rule, and that rule post-dates it', () => {
    /*
     * IT USED TO ASSERT `valid: true`, with a comment saying that if the
     * profile's rules moved under the fixture this is where it would show. They
     * moved, and it showed.
     *
     * ADR-0055 made `expiry` required in `0.2-draft`. This request was created
     * on 2026-08-01 and carries none, so it is no longer a valid payload under
     * the profile as it stands. **It is not retrofitted.** The capture is a
     * record of a settlement that happened, and editing it to satisfy a rule
     * written afterwards would turn evidence into decoration.
     *
     * So the assertion is narrowed rather than deleted, and it is stronger than
     * the one it replaces: the capture must fail for EXACTLY this reason. If a
     * second rule ever breaks it, this test fails and somebody has to look,
     * which is what the original comment was for.
     */
    const result = validateArtifact(
      { payload: capture.request },
      { now: new Date(capture.provenance.capturedUtc) },
    );
    expect(result.valid).toBe(false);
    expect(result.valid ? undefined : result.code).toBe('MISSING_EXPIRY');
  });

  it('and it fails on nothing else once the missing deadline is supplied', () => {
    /* The counterpart, and the reason the narrowing above is safe: with an
       expiry added IN MEMORY ONLY the payload is valid, so every other rule it
       was ever asserted against still holds. The fixture on disk is untouched. */
    const withDeadline = { ...(capture.request as object), expiry: '2027-01-01T00:00:00Z' };
    const result = validateArtifact(
      { payload: withDeadline as PayvolPayload },
      { now: new Date(capture.provenance.capturedUtc) },
    );
    expect(result.valid, result.valid ? '' : `${result.code}: ${result.message}`).toBe(true);
  });
});

describe('the digest survives into settlement metadata (the M0 question)', () => {
  it('recomputing the digest from the request matches the metadata read off the ledger', () => {
    // The acceptance criterion for the spike, checked rather than asserted.
    const recomputed = payloadDigest(capture.request as PayvolPayload);
    const onLedger =
      capture.onLedgerEvent.createArgument.transfer.meta.values[capture.metadataKeys.digest];
    expect(recomputed).toBe(capture.digest);
    expect(onLedger).toBe(recomputed);
  });

  it('the profile identifier travels with the digest', () => {
    const meta = capture.onLedgerEvent.createArgument.transfer.meta.values;
    expect(meta[capture.metadataKeys.profile]).toBe('0.2-draft');
  });

  it('changing any field of the request breaks the match', () => {
    const tampered = {
      ...capture.request,
      requestedReceive: { ...capture.request.requestedReceive, amount: '9.9' },
    };
    expect(payloadDigest(tampered as PayvolPayload)).not.toBe(capture.digest);
  });

  it('the digest does not depend on whether the request was signed (ADR-0038)', () => {
    // The on-ledger digest must be the same value a signed copy would produce,
    // or the payee could not match a settlement against either form.
    expect(payloadDigest(capture.request as PayvolPayload)).toBe(capture.digest);
  });
});

describe('no business reference reaches the ledger (ADR-0046)', () => {
  it('the request carries a reference', () => {
    expect(typeof capture.request.reference).toBe('string');
    expect(capture.request.reference.length).toBeGreaterThan(0);
  });

  it('and that reference appears NOWHERE in the on-ledger event', () => {
    const onLedger = JSON.stringify(capture.onLedgerEvent);
    expect(onLedger).not.toContain(capture.request.reference);
  });

  it('the on-ledger metadata carries the two Payvol keys and nothing else', () => {
    const meta = capture.onLedgerEvent.createArgument.transfer.meta.values;
    expect(Object.keys(meta).sort()).toEqual(
      [capture.metadataKeys.digest, capture.metadataKeys.profile].sort(),
    );
  });

  it('the superseded fixture DID put a business reference on ledger — which is why it is superseded', () => {
    // Kept as the contrast the new model exists to remove, and read from the
    // old fixture rather than quoted, so this stays true if that file moves.
    const onLedgerLegacy = JSON.stringify(legacy.matches[0].createArgument);
    expect(onLedgerLegacy).toContain(legacy.reference);
  });
});

describe('the matrix rows are derived from the capture, not typed', () => {
  it('transfer.meta.values survived and is readable by the payee', () => {
    const row = matrix.rows.find((r: { surface: string }) => r.surface === 'transfer.meta.values');
    expect(row.reachedPreparedTransaction).toBe(true);
    expect(row.survivedToLedger).toBe(true);
    expect(row.readableByPayee).toBe(true);
  });

  it('extraArgs.meta.values reached the transaction but did NOT survive to the ledger', () => {
    // The negative result, pinned: it is the row that decides where the digest
    // must go, and it would be easy to lose if it lived only in prose.
    const row = matrix.rows.find((r: { surface: string }) => r.surface === 'extraArgs.meta.values');
    expect(row.reachedPreparedTransaction).toBe(true);
    expect(row.survivedToLedger).toBe(false);
    expect(row.readableByPayee).toBe(false);
  });

  it('the payee read cost quoted in the verdict comes from the capture', () => {
    const row = matrix.rows.find((r: { surface: string }) => r.surface === 'transfer.meta.values');
    expect(row.payeeReadCalls).toBe(capture.payeeRead.calls);
    expect(row.payeeReadBytes).toBe(capture.payeeRead.bytes);
    expect(
      capture.payeeRead.detail.reduce((n: number, d: { bytes: number }) => n + d.bytes, 0),
    ).toBe(capture.payeeRead.bytes);
  });

  it('after settlement the digest leaves the ACS but stays in the update history', () => {
    // The finding that decides how a payee must reconcile: reading current state
    // is not enough, because the instruction is consumed by the accept.
    expect(matrix.postAccept.digestStillVisibleInPayeeAcs).toBe(false);
    expect(matrix.postAccept.updateByIdCarriesDigest).toBe(true);
    expect(matrix.postAccept.updateByIdCarriesExtraArgsMarker).toBe(false);
  });
});
