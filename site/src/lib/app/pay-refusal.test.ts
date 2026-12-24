/**
 * Pay decides once whether a request can be paid, and every part of the screen
 * reads that decision.
 *
 * TWO INCONSISTENCIES, found in the October 2026 audit (S2):
 *
 *  - A request that states no amount was published as payable with
 *    `amount: ''`, and an empty amount went to the wallet. The profile leaves
 *    the amount to the payer, so Pay now has a field for it, and nothing is
 *    payable until it is filled in.
 *  - The chip counted errors and warnings, and the control also counted the
 *    deadline, so an expiry-less request showed "valid" over a refusing control.
 */
import { describe, expect, it } from 'vitest';
import type { TransferPayvol } from '@payvol/core';
import { diagnose } from './diagnose';
import { payRefusal } from './pay';
import { payControl, transferArgs } from './wallet';

const PAYABLE: TransferPayvol = {
  version: '0.1',
  type: 'transfer',
  recipient: `alice::1220${'a'.repeat(64)}`,
  instrument: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a/Amulet',
  amount: '1.5',
  expiry: '2027-01-01T00:00:00Z',
};
const CLEAN = { tone: 'pass' as const, warnings: [] };

describe('payRefusal is the one decision', () => {
  it('lets a complete request through', () => {
    expect(payRefusal(PAYABLE, CLEAN)).toBeNull();
  });

  it('does not refuse one that leaves the amount to the payer, but it is not payable yet', () => {
    const { amount: _omitted, ...noAmount } = PAYABLE;
    void _omitted;
    expect(payRefusal(noAmount, CLEAN)).toBeNull();
    const control = payControl({
      connection: { name: 'w', partyId: 'p', declares: ['transfer'] },
      request: { kind: 'needs-amount' },
      phase: 'idle',
    });
    expect(control.state).toBe('needs-amount');
    expect(control.enabled).toBe(false);
  });

  it('refuses a request with no deadline', () => {
    const { expiry: _omitted, ...noExpiry } = PAYABLE;
    void _omitted;
    expect(payRefusal(noExpiry, CLEAN)).toMatch(/no expiry/);
  });

  it('reports the most fundamental reason first', () => {
    const { expiry: _e, amount: _a, ...neither } = PAYABLE;
    void _e;
    void _a;
    expect(payRefusal(neither, CLEAN)).toMatch(/no expiry/);
    const warned = { tone: 'pass' as const, warnings: [{ code: 'W', field: 'f', message: 'w' }] };
    expect(payRefusal(neither, warned)).toBe('w');
    expect(payRefusal(neither, { tone: 'error', warnings: [] })).toMatch(
      /does not pass its checks/,
    );
  });
});

describe('the reason names what is wrong', () => {
  const at = async (over: Partial<TransferPayvol>): Promise<string | null> => {
    const request = { ...PAYABLE, ...over };
    return payRefusal(request, await diagnose(JSON.stringify(request)));
  };

  it('a passed date is said to be one', async () => {
    expect(await at({ expiry: '2026-01-01T00:00:00Z' })).toMatch(/date has passed/);
  });

  it('and any other failed check brings the package’s own reason', async () => {
    expect(await at({ expiry: '2999-01-01T00:00:00Z', amount: '1,5' })).toMatch(/plain decimal/);
  });
});

describe('the wallet boundary refuses an empty amount too', () => {
  it('for anything that calls in other than the Pay screen', () => {
    const built = transferArgs({
      recipient: PAYABLE.recipient,
      instrument: PAYABLE.instrument,
      amount: '',
      expiry: '2027-01-01T00:00:00Z',
      digest: 'x',
    });
    expect(built.ok).toBe(false);
    expect(!built.ok && built.reason).toMatch(/states no amount/);
  });
});
