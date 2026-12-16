/**
 * What an observation adapter produces, run over the committed captures.
 *
 * THE FINDING THIS SCREEN EXISTS FOR. The M0 spike measured that after the payee
 * accepts, the digest LEAVES the active contract set and survives only in the
 * update history. An adapter that polls active contracts sees nothing and
 * reports every settled request as unpaid. So the adapter reads the update
 * stream, and this module runs the real `recordFromUpdate` from
 * `@payvol/core/draft02` over the raw responses devnet actually returned.
 *
 * BOTH MODES PRODUCE THE SAME RECORD SHAPE. In fixture mode the input is a
 * committed response; in direct mode it would be a response from the endpoint
 * the reader supplied (ADR-0050). `recordFromUpdate` does not know or care which
 * it was handed, which is the property that makes the fixture honest rather than
 * a mock: the screen is not simulating the adapter, it is running it.
 *
 * A REFUSAL IS A RESULT. `recordFromUpdate` returns `{ok:false, missing}` rather
 * than a partial record, because a record missing any required field cannot
 * survive pruning usefully. The unavailable case here is a real
 * `UPDATE_NOT_FOUND` response, which is the same shape a pruned update produces.
 */
import { recordFromUpdate, windowCovers } from '@payvol/core/draft02';
import type { TransferTrustPolicy } from '@payvol/core/draft02';
import type { ObservationRecord } from '@payvol/core/draft02';
import adapter from '../../../../packages/payvol-conformance/fixtures/observation-adapter-cases.json';
import matrix from '../../../../packages/payvol-conformance/fixtures/metadata-matrix-devnet.json';
import capture from '../../../../packages/payvol-conformance/fixtures/metadata-digest-devnet.json';

interface RawCase {
  name: string;
  why: string;
  windowCoversDeadline: boolean;
  rawResponse: unknown;
}

const RAW = adapter as unknown as {
  provenance: { capturedUtc: string; note: string; method: string };
  metadataKeys: { digest: string; profile: string };
  /** The identities that network had deployed, recorded beside its responses. */
  trust: TransferTrustPolicy;
  expectedDigest: string;
  cases: RawCase[];
};

/** One adapter run: what it was handed, and what it produced or refused. */
export interface ObservationOutcome {
  name: string;
  why: string;
  /** True when the adapter's window could have covered the deadline. */
  windowCovers: boolean;
  ok: boolean;
  record?: ObservationRecord;
  /** Every field the refusal named, when it refused. */
  missing?: readonly string[];
  /**
   * What a reconciliation record would carry for this case. A window that could
   * not cover the deadline yields missing evidence, NOT an unmatched payment:
   * one says nobody looked, the other says nothing arrived.
   */
  verdict: 'observed' | 'missing-evidence';
}

/** Run the adapter over every committed case. */
export const OBSERVATIONS: readonly ObservationOutcome[] = RAW.cases.map((c) => {
  const result = recordFromUpdate(c.rawResponse, {
    observationId: `obs-${c.name}`,
    observedAt: RAW.provenance.capturedUtc,
    metadataKeys: RAW.metadataKeys,
    /*
     * The identities THAT network had deployed, read from the fixture rather
     * than written here (A03). `@payvol/core` ships no default policy: which
     * packages a network runs is an external fact, it differs between networks,
     * and an update cannot be asked to vouch for itself.
     */
    trust: RAW.trust,
  });
  return {
    name: c.name,
    why: c.why,
    windowCovers: c.windowCoversDeadline,
    ok: result.ok,
    ...(result.ok ? { record: result.record } : { missing: result.missing }),
    verdict: result.ok ? 'observed' : 'missing-evidence',
  };
});

/** The environment and date every number on the screen is scoped to. */
export const SCOPE = {
  network: String(capture.provenance.network),
  captured: String(capture.provenance.capturedUtc).slice(0, 10),
  path: 'direct transfer instruction',
  profile: String(capture.provenance.profile),
};

/** The payee read cost, read off the capture rather than typed. */
export const READ_COST = {
  calls: Number(capture.payeeRead.calls),
  bytes: Number(capture.payeeRead.bytes),
};

/**
 * The finding that decides where an adapter reads, taken as data.
 *
 * These two booleans are the technical spine. If a future capture changes
 * either, the screen changes with it rather than a stale sentence standing.
 */
export const AFTER_SETTLEMENT = {
  inActiveContracts: Boolean(matrix.postAccept.digestStillVisibleInPayeeAcs),
  inUpdateHistory: Boolean(matrix.postAccept.updateByIdCarriesDigest),
};

/** The fields a record must carry to remain useful after the update is pruned. */
export const REQUIRED_FIELDS: readonly string[] =
  OBSERVATIONS.find((o) => o.record)?.record === undefined
    ? []
    : Object.keys(OBSERVATIONS.find((o) => o.record)!.record!);

/*
 * A verification that cannot fail is worse than none. The screen's whole
 * argument is that one case produces a record and one refuses; if both did the
 * same thing the page would be showing a distinction that is not there.
 */
if (OBSERVATIONS.length === 0) {
  throw new Error('observation: no committed adapter cases resolved.');
}
if (!OBSERVATIONS.some((o) => o.ok) || !OBSERVATIONS.some((o) => !o.ok)) {
  throw new Error(
    'observation: the committed cases no longer cover both an available and an unavailable ' +
      'update, so the screen cannot show the difference it describes.',
  );
}
if (AFTER_SETTLEMENT.inActiveContracts) {
  throw new Error(
    'observation: the capture now says the digest IS in the active contract set after ' +
      'settlement. That is the opposite of what this screen explains, so it will not render.',
  );
}

/** Re-exported so a page can state the rule without importing the package. */
export { windowCovers };
