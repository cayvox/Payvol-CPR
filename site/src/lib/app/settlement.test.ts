/**
 * Both settlement paths, each read from a capture rather than a made-up shape.
 *
 * COMPLETED comes from `wallet-memo-devnet.json`, the September run whose
 * `exerciseResult.output.tag` is `TransferInstructionResult_Completed`.
 * PENDING comes from the 2026-08-01 devnet spike, whose payee-side capture
 * matched an `AmuletTransferInstruction` by reference **before it was
 * accepted** — which is the offer path, recorded from the side that has to act
 * on it.
 *
 * Neither is staged. `walley-anil`'s preapproval expires 2026-09-11, so the
 * first real Pending arrives on its own within days and this can be checked
 * against it rather than against our reconstruction.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { classifySettlement, settlementCopy } from './settlement';

const FIXTURES = join(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../packages/payvol-conformance/fixtures',
);
const read = (name: string): unknown =>
  JSON.parse(readFileSync(join(FIXTURES, name), 'utf8')) as unknown;

const SETTLED = read('wallet-memo-devnet.json');
const OFFERED = read('reconciliation-devnet.json');

describe('the settled path, from the September capture', () => {
  it('has a Completed tag to find, so the test is not vacuous', () => {
    expect(JSON.stringify(SETTLED)).toContain('TransferInstructionResult_Completed');
  });

  it('reads Completed and names the holdings created for the receiver', () => {
    const result = classifySettlement(SETTLED, 'update-1');
    expect(result.kind).toBe('completed');
    if (result.kind !== 'completed') return;
    expect(result.receiverHoldings.length).toBeGreaterThan(0);
    expect(result.updateId).toBe('update-1');
  });

  it('tells the payer it is paid, and who says so', () => {
    const copy = settlementCopy(classifySettlement(SETTLED, 'u'));
    expect(copy.headline).toBe('Paid.');
    expect(copy.detail).toContain('The ledger shows it arriving');
  });
});

describe('the offer path, from the 2026-08-01 devnet spike', () => {
  it('has a real instruction contract to find', () => {
    expect(JSON.stringify(OFFERED)).toContain('AmuletTransferInstruction');
  });

  it('reads Pending and names the instruction the recipient must accept', () => {
    const result = classifySettlement(OFFERED, 'update-2');
    expect(result.kind).toBe('pending');
    if (result.kind !== 'pending') return;
    /* The real contract id from the capture, not a placeholder. */
    expect(result.instructionCid).toMatch(/^00[0-9a-f]{20,}/);
  });

  it('says nothing has moved, and that Payvol will not accept for them', () => {
    const copy = settlementCopy(classifySettlement(OFFERED, 'u'));
    expect(copy.headline).toContain('nothing has moved');
    expect(copy.detail).toContain('stays yours until');
    /* The boundary, stated to the payer rather than only in a comment. */
    expect(copy.detail).toContain('cannot accept it for them');
  });
});

describe('an offer that ended, from the LocalNet run of 2026-09-12', () => {
  it.each(['reject', 'withdraw'])('%s is not paid, and is not a waiting offer either', (how) => {
    const raw = read(`localnet-2026-09-12/localnet-${how}-update.json`);
    expect(JSON.stringify(raw)).toContain('TransferInstructionResult_Failed');
    const result = classifySettlement(raw, 'u');
    expect(result.kind).toBe('returned');
    const copy = settlementCopy(result);
    expect(copy.headline).toContain('Not paid');
    expect(copy.detail).toContain('your money stays with you');
  });
});

describe('the cases neither capture covers', () => {
  it('prefers an explicit Completed tag over an instruction seen in the tree', () => {
    /* A settled transfer's own history contains the instruction, so a template
       match must never outrank the standard's own statement. */
    const both = {
      events: [
        {
          CreatedEvent: {
            templateId: 'x:Splice.AmuletTransferInstruction:AmuletTransferInstruction',
            contractId: '00abc',
          },
        },
        {
          ExercisedEvent: {
            exerciseResult: {
              output: {
                tag: 'TransferInstructionResult_Completed',
                value: { receiverHoldingCids: ['00def'] },
              },
            },
          },
        },
      ],
    };
    expect(classifySettlement(both, 'u').kind).toBe('completed');
  });

  it('reports unreported rather than guessing when the wallet says neither', () => {
    const result = classifySettlement({ events: [{ CreatedEvent: { amount: '1' } }] }, 'u');
    expect(result.kind).toBe('unreported');
    /* Not phrased as a failure: the transfer went through either way. */
    expect(settlementCopy(result).headline).toContain('did not say which');
  });
});
