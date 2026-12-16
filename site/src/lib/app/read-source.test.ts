/**
 * MATCH READS THE LEDGER API, AND NO WALLET IS NAMED IN DOING IT.
 *
 * Two kinds of assertion here, and the second is the one that matters most.
 *
 * ONE, the query and the walk. The reference appears in several positions at
 * once and their layout differs between the settled and the offer paths, so the
 * extraction is a walk rather than a path. It is exercised against a SYNTHETIC
 * read-back built only from the public Token Standard interfaces
 * (`app-payment-readback-synthetic.json`). The real wallet capture it replaced
 * was moved out of the repository on 2026-10-18 (ROADMAP Q18) and is kept
 * privately; the synthetic tree keeps the events as `ExercisedEvent` and
 * `CreatedEvent`, the shape the JSON Ledger API returns.
 *
 * TWO, THE INDEPENDENCE ITSELF. `docs/WALLET-INDEPENDENCE.md` claims every key
 * and route Payvol relies on is Canton's or CIP-0056's, and that Match names no
 * wallet. A claim like that decays the moment someone imports a convenient
 * helper, so it is asserted against the source rather than trusted.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  REASON_KEY,
  classify,
  pollUpdates,
  TREE_SHAPE,
  UPDATE_BY_ID,
  probeDiscovery,
  readUpdateById,
  referencesIn,
  type LedgerTransport,
} from './read-source';

const HERE = dirname(fileURLToPath(import.meta.url));
const CAPTURE = JSON.parse(
  readFileSync(
    join(
      HERE,
      '../../../../packages/payvol-conformance/fixtures/app-payment-readback-synthetic.json',
    ),
    'utf8',
  ),
) as {
  memoAsked: string;
  readBack: Record<string, { payload?: { attempts?: { raw?: unknown }[] } }>;
};

/** The synthetic tree, in the JSON Ledger API's update-by-id shape. */
const LIVE_TREE = CAPTURE.readBack['synthetic/ledger-api']?.payload?.attempts?.find(
  (a) => a.raw !== undefined && JSON.stringify(a.raw).includes(REASON_KEY),
)?.raw;

/** A transport that answers with the live tree, standing in for either kind. */
function stub(kind: 'wallet' | 'validator', label: string, answer: unknown): LedgerTransport {
  return { kind, label, request: async () => answer };
}

describe('reading an update through any transport', () => {
  it('has a tree to test against, so nothing passes vacuously', () => {
    expect(LIVE_TREE).toBeDefined();
    expect(JSON.stringify(LIVE_TREE)).toContain(CAPTURE.memoAsked);
  });

  it('finds the reference in the tree, wherever the standard put it', () => {
    const found = referencesIn(LIVE_TREE);
    /* Two positions: the transfer's meta in the choice argument, and the
       result's meta. */
    expect(found.length).toBe(2);
    expect(new Set(found)).toEqual(new Set([CAPTURE.memoAsked]));
  });

  it('ignores the wallet’s and the standard’s neighbouring keys', () => {
    /* `/tx-kind` and `/sender` share the namespace; `cantonloop.*` is a wallet's
       own. None is a reference (WALLET-FINDINGS 8, 13). */
    expect(referencesIn(LIVE_TREE)).not.toContain('transfer');
    expect(referencesIn(LIVE_TREE)).not.toContain('user');
  });

  it('returns the same payment through a wallet or a validator, differing only in the label', async () => {
    const viaWallet = await readUpdateById(stub('wallet', 'your wallet', LIVE_TREE), 'u1', 'p');
    const viaValidator = await readUpdateById(
      stub('validator', 'validator.example.com', LIVE_TREE),
      'u1',
      'p',
    );
    expect(viaWallet.reference).toBe(CAPTURE.memoAsked);
    /* The whole point of the abstraction: identical result, different transport. */
    expect(viaValidator.reference).toBe(viaWallet.reference);
    expect(viaWallet.source).toBe('wallet');
    expect(viaValidator.source).toBe('validator');
    expect(viaValidator.sourceLabel).toBe('validator.example.com');
  });

  it('reports no reference as null rather than as an empty string', async () => {
    const flat = { transaction: { events: [{ CreatedEvent: { amount: '0.01' } }] } };
    expect((await readUpdateById(stub('wallet', 'w', flat), 'u1', 'p')).reference).toBeNull();
  });
});

describe('discovery is asked of each transport separately', () => {
  it('reports canList false when the transport refuses, without throwing', async () => {
    const refuses: LedgerTransport = {
      kind: 'wallet',
      label: 'a proxy that declines range queries',
      request: async (_m, resource) => {
        if (resource === '/v2/state/ledger-end') return { offset: 100 };
        throw new Error('403 PERMISSION_DENIED');
      },
    };
    const verdict = await probeDiscovery(refuses, 'p');
    expect(verdict.canList).toBe(false);
    /* A refusal must name itself, so the design decision has evidence. */
    expect(verdict.attempts.filter((a) => !a.ok).length).toBeGreaterThan(0);
    expect(JSON.stringify(verdict.attempts)).toContain('PERMISSION_DENIED');
  });

  it('reports canList true when a range query answers', async () => {
    const answers = stub('validator', 'validator.example.com', []);
    const verdict = await probeDiscovery(answers, 'p');
    expect(verdict.canList).toBe(true);
    expect(verdict.source).toBe('validator');
  });
});

describe('the independence claim holds in the source', () => {
  const source = readFileSync(join(HERE, 'read-source.ts'), 'utf8');

  it('names no wallet anywhere', () => {
    for (const wallet of ['walley', 'Walley', 'loop', 'Loop', 'console', 'nightly', 'partylayer']) {
      /* Case-sensitive on purpose: prose may say "a wallet", never a brand. */
      expect(source.includes(wallet)).toBe(false);
    }
  });

  it('uses the route and key that belong to Canton and CIP-0056', () => {
    expect(UPDATE_BY_ID).toBe('/v2/updates/update-by-id');
    expect(TREE_SHAPE).toBe('TRANSACTION_SHAPE_LEDGER_EFFECTS');
    expect(REASON_KEY).toBe('splice.lfdecentralizedtrust.org/reason');
  });
});

/**
 * THE THREE STATES, AND WHY TWO OF THEM ARE NOT FAILURES.
 *
 * A reconciler on a real ledger sees payments it did not expect and payments
 * carrying nothing at all. Reporting either as an error teaches the reader to
 * distrust a correct ledger, so the classification is asserted rather than left
 * to a rendering decision.
 */
describe('three outcomes, not two', () => {
  const withReason = (value: string): unknown => ({
    events: [{ ExercisedEvent: { choiceArgument: { meta: { values: { [REASON_KEY]: value } } } } }],
  });

  const observed = (raw: unknown) => ({
    updateId: 'u1',
    reference: null,
    source: 'wallet' as const,
    sourceLabel: 'a wallet',
    raw,
  });

  it('matches a reference the reader is expecting', () => {
    expect(classify(observed(withReason('INV-1')), ['INV-1']).state).toBe('matched');
  });

  it('calls an unrecognised reference unknown, not unmatched-as-failure', () => {
    const result = classify(observed(withReason('SOMEONE-ELSES')), ['INV-1']);
    expect(result.state).toBe('unknown-reference');
    /* The reference is still reported: a reconciler needs to see what it was. */
    expect(result.references).toEqual(['SOMEONE-ELSES']);
  });

  it('calls a payment with no reference bare, which the fixtures already contain', () => {
    /* A merge-split carries no memo because nobody sent it as a payment. */
    const result = classify(observed({ events: [{ CreatedEvent: { amount: '1.0' } }] }), ['INV-1']);
    expect(result.state).toBe('no-reference');
    expect(result.references).toEqual([]);
  });

  it('reports every reference a tree carried, not only the first', () => {
    const twoLegs = {
      events: [
        { ExercisedEvent: { choiceArgument: { meta: { values: { [REASON_KEY]: 'INV-1' } } } } },
        { ExercisedEvent: { exerciseResult: { meta: { values: { [REASON_KEY]: 'INV-1' } } } } },
      ],
    };
    /* Deduplicated: the same reference in four positions is one reference. */
    expect(classify(observed(twoLegs), ['INV-1']).references).toEqual(['INV-1']);
  });
});

describe('polling resumes from an offset and reports the one it reached', () => {
  function pollingStub(updates: unknown[], end = 900): LedgerTransport {
    return {
      kind: 'validator',
      label: 'validator.example.com',
      request: async (_m, resource) =>
        resource === '/v2/state/ledger-end' ? { offset: end } : updates,
    };
  }

  it('finds payments without any id being supplied', async () => {
    const result = await pollUpdates(
      pollingStub([
        {
          updateId: 'a',
          events: [
            { ExercisedEvent: { choiceArgument: { meta: { values: { [REASON_KEY]: 'INV-1' } } } } },
          ],
        },
        { updateId: 'b', events: [{ CreatedEvent: {} }] },
      ]),
      'party',
      ['INV-1'],
      100,
    );
    expect(result.payments.map((p) => p.updateId)).toEqual(['a', 'b']);
    expect(result.payments.map((p) => p.state)).toEqual(['matched', 'no-reference']);
  });

  it('returns the offset it reached, so "watching from N" is checkable', async () => {
    const result = await pollUpdates(pollingStub([], 1234), 'party', [], 100);
    expect(result.offset).toBe(1234);
    /* And it names its transport, because the claim on screen is about both. */
    expect(result.sourceLabel).toBe('validator.example.com');
  });

  it('keeps the caller’s offset when the ledger end cannot be read', async () => {
    const noEnd: LedgerTransport = { kind: 'wallet', label: 'w', request: async () => ({}) };
    expect((await pollUpdates(noEnd, 'p', [], 55)).offset).toBe(55);
  });
});

/**
 * THE HEADLINE AND THE TABLE READ ONE LIST.
 *
 * A live run reported "5 matched, 6 carrying no reference" over 8 rows. One
 * update arrives as several entries — a transfer emits an
 * `EventLog_HoldingsChange` on each leg — and counting entries while listing
 * updates makes the two disagree. On a reconciliation screen both numbers are
 * claims about money, and a reader cannot tell which one is wrong.
 */
describe('one update is one payment, however many legs it arrives on', () => {
  const leg = (updateId: string, reason?: string): unknown => ({
    updateId,
    events: [
      reason === undefined
        ? { ExercisedEvent: { choice: 'EventLog_HoldingsChange' } }
        : {
            ExercisedEvent: {
              choice: 'EventLog_HoldingsChange',
              choiceArgument: { meta: { values: { [REASON_KEY]: reason } } },
            },
          },
    ],
  });

  /** Two legs per update, which is what the ledger actually returned. */
  const twoLegged: LedgerTransport = {
    kind: 'wallet',
    label: 'a wallet',
    request: async (_m, resource) =>
      resource === '/v2/state/ledger-end'
        ? { offset: 900 }
        : [leg('u1', 'INV-1'), leg('u1'), leg('u2'), leg('u2'), leg('u3', 'OTHER'), leg('u3')],
  };

  it('collapses each update to one payment', async () => {
    const result = await pollUpdates(twoLegged, 'p', ['INV-1'], 0);
    expect(result.payments.map((p) => p.updateId)).toEqual(['u1', 'u2', 'u3']);
  });

  it('the three state counts sum to the number of rows', async () => {
    const result = await pollUpdates(twoLegged, 'p', ['INV-1'], 0);
    const counts = {
      matched: result.payments.filter((p) => p.state === 'matched').length,
      unknown: result.payments.filter((p) => p.state === 'unknown-reference').length,
      none: result.payments.filter((p) => p.state === 'no-reference').length,
    };
    /* The defect in one line: 5 + 6 = 11 over 8 rows. */
    expect(counts.matched + counts.unknown + counts.none).toBe(result.payments.length);
    expect(counts).toEqual({ matched: 1, unknown: 1, none: 1 });
  });

  it('finds a reference on ANY leg, not only the first', async () => {
    /* Taking one leg and discarding the rest would drop the reference whenever
       it happened to be on the second. */
    const referenceOnSecondLeg: LedgerTransport = {
      kind: 'wallet',
      label: 'a wallet',
      request: async (_m, resource) =>
        resource === '/v2/state/ledger-end' ? { offset: 9 } : [leg('u9'), leg('u9', 'INV-1')],
    };
    const result = await pollUpdates(referenceOnSecondLeg, 'p', ['INV-1'], 0);
    expect(result.payments).toHaveLength(1);
    expect(result.payments[0]?.state).toBe('matched');
  });
});
