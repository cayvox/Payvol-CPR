import { describe, expect, it } from 'vitest';
import { reconcile, recordFromUpdate } from '@payvol/core/draft02';
import { capture, covered, texts } from './observe-capture';
import { terms, termsDigest } from './route-request';
import { LOCALNET_TRUST } from '../../../../examples/localnet-e2e/trust.mjs';
import oneStep from '../../../../packages/payvol-conformance/fixtures/app-payment-readback-synthetic.json';

describe('the LocalNet strip', () => {
  it('is three offers, one of which arrived', () => {
    expect(capture.offers.map((o) => [o.amount, o.outcome])).toEqual([
      ['1.50', 'settled'],
      ['1.25', 'rejected'],
      ['0.75', 'withdrawn'],
    ]);
  });

  it('climbs to 3.50 offered while arrived changes exactly once', () => {
    expect(capture.steps).toHaveLength(6);
    expect(capture.steps.map((s) => s.offered)).toEqual([
      '1.50',
      '1.50',
      '2.75',
      '2.75',
      '3.50',
      '3.50',
    ]);
    expect(capture.steps.map((s) => s.arrived)).toEqual([
      '0.00',
      '1.50',
      '1.50',
      '1.50',
      '1.50',
      '1.50',
    ]);
  });

  it('keeps the ledger’s own times, in order, over 7.19 seconds', () => {
    const at = capture.steps.map((s) => s.at);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at[0]).toBe(0);
    expect(capture.seconds.toFixed(2)).toBe('7.19');
  });
});

describe('the two texts', () => {
  it('the offer names the request and the credited holding does not', () => {
    expect(Object.values(texts.offer.meta)).toContain(texts.digest);
    expect(Object.values(texts.holding.meta)).not.toContain(texts.digest);
    expect(texts.holding.amount).toBe(texts.offer.amount);
  });
});

describe('an empty result', () => {
  it('means nothing arrived only when the history reaches the due date', () => {
    expect(covered(terms, '2026-08-18')).toBe(true);
    expect(covered(terms, '2026-09-02')).toBe(false);
  });

  it('is told apart by the history alone, because the record is the same either way', () => {
    const [full, late] = ['2026-08-18', '2026-09-02'].map((from) =>
      reconcile(terms, termsDigest, [], {
        allowPartial: false,
        evidenceWindow: { from: `${from}T00:00:00Z` },
      }),
    );
    expect(full).toEqual(late);
    expect(full!.flags).toEqual(['missing-evidence']);
  });
});

describe('the limit the page states', () => {
  it('a transfer that settles in one step creates no offer, so it makes no record', () => {
    const { raw } = Object.values(oneStep.readBack)[0]!.payload.attempts[0]!;
    const created = raw.update.Transaction.value.events.flatMap((e) =>
      'CreatedEvent' in e && e.CreatedEvent ? [e.CreatedEvent.templateId] : [],
    );
    expect(created.length).toBeGreaterThan(0);
    expect(created.filter((id) => id.endsWith('TransferInstruction'))).toEqual([]);
    const result = recordFromUpdate(raw, {
      observationId: 'one-step',
      observedAt: '2026-10-18T00:00:00Z',
      metadataKeys: { digest: 'payvol.digest', profile: 'payvol.profile' },
      trust: LOCALNET_TRUST,
    });
    expect(result.ok).toBe(false);
  });
});
