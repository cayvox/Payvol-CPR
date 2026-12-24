/**
 * Which row says what, over the LocalNet run of 2026-09-12: an offer accepted,
 * one rejected, one withdrawn, as the ledger returned them. Those payments
 * carried no invoice number, so a number is written into the captured `reason`
 * where a case needs one; nothing else about them is changed.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ROW_WORDS, bookRows, totals } from './book';
import type { Issued } from './issued';
import { classify, referencesIn, type MatchedPayment } from './read-source';

const RUN = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12',
);
const NOW = new Date('2026-09-13T00:00:00Z');
const PAYEE =
  'payvol-e2e-payee::122033278ba73730cef099d0747b74bc40ccb223bf8e003ea70edf793b56da3b9fd4';
const ASSET = 'DSO::12206147fb0537aef911b36a9fb75a3c469a0fda3d7db4226785b0efad7d9f66c1ec/Amulet';

const captured = (name: string): string =>
  readFileSync(join(RUN, `localnet-${name}-update.json`), 'utf8');
function payment(name: string, number = '', id = name): MatchedPayment {
  const raw: unknown = JSON.parse(
    captured(name).replaceAll('/reason": ""', `/reason": "${number}"`),
  );
  return classify({ updateId: id, reference: null, source: 'wallet', sourceLabel: 'w', raw }, [
    'INV-1',
  ]);
}
const asked = (over: Partial<Issued> = {}): Issued => ({
  digest: 'd1',
  uri: 'canton:x',
  at: '2026-09-12T10:00:00Z',
  recipient: PAYEE,
  instrument: ASSET,
  reference: 'INV-1',
  amount: '1.5',
  expiry: '2026-10-12T23:59:59Z',
  ...over,
});
const one = (request: Issued, ...payments: MatchedPayment[]) => {
  const rows = bookRows([request], payments, PAYEE, NOW);
  expect(rows).toHaveLength(1);
  return rows[0]!;
};

describe('a number the registry wrote is nobody’s invoice number', () => {
  it('the capture does carry one, so this is not vacuous', () => {
    expect(captured('accept')).toContain('holders released lock');
    expect(captured('accept')).toContain('/reason": ""');
  });

  it.each(['accept', 'reject', 'withdraw', 'transfer'])('%s has none', (name) => {
    expect(referencesIn(JSON.parse(captured(name)))).toEqual([]);
    expect(payment(name).state).toBe('no-reference');
  });

  it('and the payer’s own stays', () => {
    expect(new Set(payment('accept', 'INV-1').references)).toEqual(new Set(['INV-1']));
  });
});

describe('what a request’s row says', () => {
  it('waiting, and then late once its date has passed', () => {
    expect(one(asked()).state).toBe('waiting');
    expect(one(asked({ expiry: '2026-09-12T23:59:59Z' })).state).toBe('late');
  });

  it('an offer is not a payment', () => {
    expect(one(asked(), payment('transfer', 'INV-1')).state).toBe('offered');
  });

  it('paid when it was accepted, in one row with its offer', () => {
    const row = one(asked(), payment('transfer', 'INV-1'), payment('accept', 'INV-1'));
    expect(row.state).toBe('paid');
    expect(row.payments).toHaveLength(2);
    expect(row.amounts).toEqual(['1.5']);
  });

  it('a different amount is not called paid, and both amounts can be read', () => {
    const row = one(asked({ amount: '2' }), payment('accept', 'INV-1'));
    expect(row.state).toBe('amount-differs');
    expect(row.amounts).toEqual(['1.5000000000']);
  });

  it('nor is the right amount of another asset', () => {
    const row = one(asked({ instrument: 'X::1220/Other' }), payment('transfer', 'INV-1'));
    expect(row.state).not.toBe('paid');
  });

  it('paid twice is said', () => {
    const row = one(asked(), payment('accept', 'INV-1', 'a'), payment('accept', 'INV-1', 'b'));
    expect(row.state).toBe('paid-twice');
  });

  it('a request to another party is not looked for in this one’s ledger', () => {
    expect(one(asked({ recipient: 'other::1220' })).state).toBe('other-party');
  });
});

describe('what arrived without a request', () => {
  it('is told apart by its number', () => {
    const states = (...p: MatchedPayment[]) => bookRows([], p, PAYEE, NOW).map((r) => r.state);
    expect(states(payment('accept'))).toEqual(['no-number']);
    expect(states(payment('accept', 'PO-9'))).toEqual(['unknown-number']);
    expect(states(payment('accept', 'INV-1'))).toEqual(['known-number']);
  });
});

describe('the figures at the top', () => {
  it('are counts of the rows below them', () => {
    const rows = bookRows(
      [asked(), asked({ digest: 'd2', reference: 'INV-2' })],
      [payment('accept', 'INV-1'), payment('reject')],
      PAYEE,
      NOW,
    );
    expect(totals(rows)).toEqual({ paid: 1, waiting: 1, look: 1 });
  });

  it('and every state has its words', () => {
    for (const words of Object.values(ROW_WORDS)) {
      expect(words.label).not.toBe('');
      expect(words.note).toMatch(/\.$/);
    }
  });
});
