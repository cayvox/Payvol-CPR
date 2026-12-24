import { describe, expect, it } from 'vitest';
import { ENDINGS, carried, see, shown } from './observe-run';
import { facts } from './observe-offer';
import run from '../../../../packages/payvol-conformance/fixtures/localnet-2026-09-12/run.json';

describe('an offer for INV-0045, and what ended it', () => {
  it('waiting is not a payment', () => {
    expect(see(facts, null)).toEqual({
      lifecycle: 'offered',
      arrived: '0.00',
      choice: null,
      refusal:
        'offered, not settled; only a transfer shown to have completed is evidence of a payment',
    });
  });

  it('accepted is the only ending that arrives', () => {
    expect(see(facts, 'accept')).toEqual({
      lifecycle: 'settled',
      arrived: '1,250.00',
      choice: 'TransferInstruction_Accept',
      refusal: null,
    });
    const arrived = ENDINGS.filter((e) => see(facts, e).arrived !== '0.00');
    expect(arrived).toEqual(['accept']);
  });

  it.each([
    ['reject', 'rejected', 'TransferInstruction_Reject'],
    ['withdraw', 'withdrawn', 'TransferInstruction_Withdraw'],
  ] as const)('%s keeps the library’s own refusal', (ending, lifecycle, choice) => {
    const seen = see(facts, ending);
    expect(seen).toMatchObject({ lifecycle, choice, arrived: '0.00' });
    expect(seen.refusal).toBe(
      `${lifecycle}, not settled; only a transfer shown to have completed is evidence of a payment`,
    );
  });

  it('leaves nothing of the test transfer’s parties, digest or amount behind', () => {
    for (const which of ['offer', ...ENDINGS] as const) {
      const text = JSON.stringify(carried(which, facts));
      for (const gone of [run.parties.payer, run.parties.payee, run.request.digest, '"1.5000']) {
        expect(text.includes(gone), `${which} still carries ${gone}`).toBe(false);
      }
      expect(text).not.toContain('payvol.digest');
    }
  });

  it('does not write into the captured update', () => {
    const before = JSON.stringify(carried('accept', facts));
    carried('accept', { ...facts, amount: '1.0000000000' }, 'another-contract');
    expect(JSON.stringify(carried('accept', facts))).toBe(before);
  });
});

describe('shown', () => {
  it('groups a ledger decimal and keeps what is not zero', () => {
    expect(shown('1250.0000000000')).toBe('1,250.00');
    expect(shown('0')).toBe('0.00');
    expect(shown('1234567.1250000000')).toBe('1,234,567.125');
  });
});
