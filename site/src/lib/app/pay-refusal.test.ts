/**
 * Pay decides once whether a request can be paid, and every part of the screen
 * reads that decision.
 *
 * TWO INCONSISTENCIES, found in the October 2026 audit (S2):
 *
 *  - A request that states no amount was published as payable with
 *    `amount: ''`. The profile allows an amount-less request and leaves the
 *    amount to the payer, but Pay has no field to enter one, so an empty amount
 *    went to the wallet. The rows said "any amount" and "the amount you enter".
 *  - The chip counted errors and warnings, and the control also counted the
 *    deadline, so an expiry-less request showed "valid" over a refusing control.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { TransferPayvol } from '@payvol/core';
import { payRefusal } from './pay';
import { transferArgs } from './wallet';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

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

  it('refuses a request that states no amount, and says what to do', () => {
    const { amount: _omitted, ...noAmount } = PAYABLE;
    void _omitted;
    expect(payRefusal(noAmount, CLEAN)).toMatch(/states no amount/);
    expect(payRefusal({ ...PAYABLE, amount: '' }, CLEAN)).toMatch(/states no amount/);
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
    expect(payRefusal(neither, { tone: 'error', warnings: [] })).toMatch(/checks against v0\.1/);
  });
});

describe('the screen says nothing about a field it does not have', () => {
  it('no row promises an amount the payer enters', () => {
    const pay = readFileSync(join(SRC, 'lib', 'app', 'pay.ts'), 'utf8');
    expect(pay).not.toContain("'the amount you enter'");
    expect(pay).not.toContain("'any amount'");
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
