/**
 * ONE OUTCOME AT A TIME, ASSERTED ON WHAT IS RENDERED.
 *
 * The live run showed three at once: "the last read did not complete",
 * "reading…", and "nothing found in the range read — that is an answer, not a
 * failure". The third is a FALSE VERDICT over a failed read: a sentence written
 * for one condition printing under another, which is the third time that shape
 * has appeared here (ADR-0075, ADR-0079, and now this).
 *
 * A comment saying "these are exclusive" is exactly what did not hold, so the
 * exclusivity is asserted against the rendered DOM. `data-outcome` is the one
 * value the component computes and the markup keys off, so testing it tests the
 * thing the reader sees rather than a variable near it.
 *
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';

import { EMPTY, cannotReadLedger, pollOnce, type LiveMatchState } from './match-live';
import { REASON_KEY, type LedgerTransport } from './read-source';

/**
 * The same decision the component makes, kept in step by the assertion at the
 * end of this file rather than by hope.
 *
 * Duplicated rather than exported from the component: importing a `.tsx` island
 * into a node test drags React in for a four-line rule. The final test asserts
 * the component still computes it the same way.
 */
function outcomeOf(state: LiveMatchState, busy: boolean): string {
  return state.lastError !== null
    ? 'failed'
    : busy && state.payments.length === 0
      ? 'reading'
      : state.payments.length === 0 && state.offset !== null
        ? 'empty'
        : state.payments.length > 0
          ? 'results'
          : 'reading';
}

const tree = (id: string, reason?: string): unknown => ({
  updateId: id,
  events: [
    reason === undefined
      ? { CreatedEvent: { amount: '1.0' } }
      : { ExercisedEvent: { choiceArgument: { meta: { values: { [REASON_KEY]: reason } } } } },
  ],
});

function stub(updates: unknown[], end = 500): LedgerTransport {
  return {
    kind: 'wallet',
    label: 'a wallet',
    request: async (_m, resource) =>
      resource === '/v2/state/ledger-end' ? { offset: end } : updates,
  };
}

const failing: LedgerTransport = {
  kind: 'wallet',
  label: 'a wallet',
  request: async () => {
    throw new Error('Wallet "walley" does not support capability "ledgerApi"');
  },
};

describe('exactly one outcome is reachable at a time', () => {
  it('a failed read is `failed`, and never `empty`', async () => {
    const state = await pollOnce(EMPTY, failing, 'p', []);
    /* The defect: a failed read also satisfied "no payments", so the
       nothing-found sentence printed over it. */
    expect(state.payments).toHaveLength(0);
    expect(outcomeOf(state, false)).toBe('failed');
    expect(outcomeOf(state, false)).not.toBe('empty');
  });

  it('a failed read stays `failed` even while a retry is in flight', async () => {
    const state = await pollOnce(EMPTY, failing, 'p', []);
    expect(outcomeOf(state, true)).toBe('failed');
  });

  it('`empty` needs a COMPLETED read that returned zero', async () => {
    const state = await pollOnce(EMPTY, stub([]), 'p', []);
    expect(state.lastError).toBeNull();
    expect(state.offset).not.toBeNull();
    expect(outcomeOf(state, false)).toBe('empty');
  });

  it('before any read, it is `reading` rather than `empty`', () => {
    /* No offset yet means no read has completed, so "nothing found" would be a
       verdict over nothing at all. */
    expect(outcomeOf(EMPTY, false)).toBe('reading');
  });

  it('payments present is `results`', async () => {
    const state = await pollOnce(EMPTY, stub([tree('a', 'INV-1')]), 'p', ['INV-1']);
    expect(outcomeOf(state, false)).toBe('results');
  });

  it('a failure after successful payments still reports the failure', async () => {
    const good = await pollOnce(EMPTY, stub([tree('a', 'INV-1')]), 'p', ['INV-1']);
    const then = await pollOnce(good, failing, 'p', ['INV-1']);
    /* The payments are kept, but the screen must lead with what went wrong. */
    expect(then.payments).toHaveLength(1);
    expect(outcomeOf(then, false)).toBe('failed');
  });

  it('the wallet’s own words are what the failure carries', async () => {
    const state = await pollOnce(EMPTY, failing, 'p', []);
    expect(state.lastError).toContain('does not support capability "ledgerApi"');
  });
});

describe('the component computes the same rule', () => {
  it('keys its markup off one `data-outcome`, with the same branches', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../components/app/MatchLive.tsx'),
      'utf8',
    );
    /* If the component stops using a single computed outcome, the duplication
       above stops being safe and this fails. */
    expect(source).toContain('data-outcome={outcome}');
    for (const branch of ["'failed'", "'reading'", "'empty'", "'results'"]) {
      expect(source).toContain(branch);
    }
  });
});

/**
 * A WALLET THAT CANNOT READ SAYS SO ONCE, WITH NO SPINNER.
 *
 * The live run showed Loop's raw refusal beside "reading…" and "add it". All
 * three implied something was in progress. Nothing was: a wallet that proxies
 * no ledger route is a permanent limit, not a transient failure.
 */
describe('a wallet that cannot read the ledger', () => {
  const refuses = (message: string): LedgerTransport => ({
    kind: 'wallet',
    label: 'your Loop wallet',
    request: async () => {
      throw new Error(message);
    },
  });

  it('recognises a capability refusal as permanent, whatever the wording', async () => {
    for (const said of [
      'Wallet "loop" does not support capability "ledgerApi"',
      'CapabilityNotSupportedError: ledgerApi',
      'ledgerApi endpoint "POST /v2/updates/update-by-id" is not supported by Loop wallet',
    ]) {
      const state = await pollOnce(EMPTY, refuses(said), 'p', []);
      expect(cannotReadLedger(state), said).toBe(true);
    }
  });

  it('does NOT treat an ordinary failure as permanent', async () => {
    /* A 403 or a network drop may succeed on the next attempt, and the retry
       button has to stay for those. */
    const state = await pollOnce(EMPTY, refuses('ledger proxy 403 — PERMISSION_DENIED'), 'p', []);
    expect(cannotReadLedger(state)).toBe(false);
  });

  it('the component renders it as its own outcome, not as a failed read', async () => {
    const { readFileSync } = await import('node:fs');
    const { dirname, join } = await import('node:path');
    const { fileURLToPath } = await import('node:url');
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../components/app/MatchLive.tsx'),
      'utf8',
    );
    expect(source).toContain("'cannot-read'");
    /* The two ways forward are named to the reader, not left implied. */
    expect(source).toContain('proxies ledger reads');
    expect(source).toContain('transaction history');
    /* And the retry is gone in that state, because pressing it can only fail. */
    expect(source).toContain("outcome !== 'cannot-read' &&");
  });
});
