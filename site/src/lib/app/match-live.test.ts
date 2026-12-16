/**
 * The live loop's behaviour, especially where it must NOT do the obvious thing.
 */
import { describe, expect, it } from 'vitest';

import { EMPTY, addById, pollOnce, summarise, watchingLine } from './match-live';
import { REASON_KEY, type LedgerTransport } from './read-source';

const tree = (id: string, reason?: string): unknown => ({
  updateId: id,
  events: [
    reason === undefined
      ? { CreatedEvent: { amount: '1.0' } }
      : { ExercisedEvent: { choiceArgument: { meta: { values: { [REASON_KEY]: reason } } } } },
  ],
});

function stub(
  updates: unknown[],
  end = 500,
  kind: 'wallet' | 'validator' = 'wallet',
): LedgerTransport {
  return {
    kind,
    label: kind === 'wallet' ? 'your Test wallet' : 'validator.example.com',
    request: async (_m, resource) =>
      resource === '/v2/state/ledger-end' ? { offset: end } : updates,
  };
}

describe('polling folds results and reports where it is', () => {
  it('finds payments with no id supplied, in all three states', async () => {
    const state = await pollOnce(
      EMPTY,
      stub([tree('a', 'INV-1'), tree('b', 'OTHER-REF'), tree('c')]),
      'party',
      ['INV-1'],
    );
    expect(summarise(state)).toEqual({
      matched: 1,
      unknownReference: 1,
      noReference: 1,
      total: 3,
    });
  });

  it('says where it is watching from, with both facts a person can check', async () => {
    const state = await pollOnce(EMPTY, stub([], 4242), 'party', []);
    expect(watchingLine(state)).toBe(
      'Watching from offset 4242 via your wallet (your Test wallet).',
    );
  });

  it('names a validator source differently, since the trust statement differs', async () => {
    const state = await pollOnce(EMPTY, stub([], 7, 'validator'), 'party', []);
    expect(watchingLine(state)).toContain('via your validator (validator.example.com)');
  });

  it('does NOT advance the offset when a poll fails', async () => {
    const good = await pollOnce(EMPTY, stub([tree('a', 'INV-1')], 100), 'p', ['INV-1']);
    expect(good.offset).toBe(100);
    const failing: LedgerTransport = {
      kind: 'wallet',
      label: 'w',
      request: async () => {
        throw new Error('403 PERMISSION_DENIED');
      },
    };
    const after = await pollOnce(good, failing, 'p', ['INV-1']);
    /* Advancing past updates we never read would lose them silently, which is
       worse than polling the same range twice. */
    expect(after.offset).toBe(100);
    expect(after.lastError).toContain('PERMISSION_DENIED');
    expect(after.payments).toHaveLength(1);
  });

  it('does not duplicate a payment seen by both polling and by id', async () => {
    const polled = await pollOnce(EMPTY, stub([tree('a', 'INV-1')]), 'p', ['INV-1']);
    const both = await addById(polled, stub([tree('a', 'INV-1')]), 'a', 'p', ['INV-1']);
    expect(both.payments).toHaveLength(1);
  });

  it('accepts an id a person already holds, before polling has caught up', async () => {
    /* A wallet's history page shows update ids; refusing one would be refusing
       information the reader already has. */
    const state = await addById(EMPTY, stub([], 0), 'from-history', 'p', ['INV-1']);
    expect(state.payments.map((p) => p.updateId)).toEqual(['from-history']);
  });

  it('says plainly when there is no source rather than implying it watches', () => {
    expect(watchingLine(EMPTY)).toBe('Not connected to a ledger source.');
  });
});
