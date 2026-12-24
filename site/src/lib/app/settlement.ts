/**
 * WHAT ACTUALLY HAPPENED WHEN THE PAYER SIGNED, READ RATHER THAN ASSUMED.
 *
 * `TransferFactory_Transfer` returns a `TransferInstructionResult`, and which
 * variant comes back is a property of the RECIPIENT, not of anything the payer
 * sent:
 *
 *   COMPLETED  the receiver holds a `TransferPreapproval`, so the transfer
 *              settles in the same transaction. The result names the holdings
 *              created for the receiver, and there is nothing to accept.
 *   PENDING    the receiver does not, so an `AmuletTransferInstruction` is
 *              created and **nothing has moved**. The recipient must accept it
 *              in their own wallet.
 *
 * Pay showed only the settled state, which is correct exactly half the time and
 * silently wrong the other half: a payer told "Paid" when a payment is sitting
 * unaccepted has been misinformed about their own money.
 *
 * PAYVOL NEVER ACCEPTS ON THE RECIPIENT'S BEHALF. Accepting is the payee
 * agreeing, and an application that does it for them has taken the decision
 * away. The Pending state names the instruction and says who must act.
 *
 * BOTH SHAPES ARE READ FROM CAPTURES, NOT INVENTED. Completed comes from
 * `wallet-memo-devnet.json`, where `exerciseResult.output.tag` is
 * `TransferInstructionResult_Completed` with `receiverHoldingCids`. Pending
 * comes from the 2026-08-01 devnet spike, whose payee-side capture matched an
 * `AmuletTransferInstruction` by reference before it was accepted.
 */

/** The tag the Token Standard uses when a transfer settles outright. */
export const COMPLETED_TAG = 'TransferInstructionResult_Completed';
/** The tag when it lands as an offer. */
export const PENDING_TAG = 'TransferInstructionResult_Pending';
/** The tag when an offer ended without a payment: declined or withdrawn. */
export const FAILED_TAG = 'TransferInstructionResult_Failed';
/** The template a pending offer is created as. */
export const INSTRUCTION_TEMPLATE = 'AmuletTransferInstruction';

export type Settlement =
  | { kind: 'completed'; updateId: string | null; receiverHoldings: string[] }
  | { kind: 'pending'; updateId: string | null; instructionCid: string | null }
  /** An offer that was declined or withdrawn, so the money stayed with the payer. */
  | { kind: 'returned'; updateId: string | null }
  /** The wallet reported neither, which is a third thing and not a failure. */
  | { kind: 'unreported'; updateId: string | null };

/** Every value under `key`, at any depth. */
function collect(node: unknown, key: string): unknown[] {
  const out: unknown[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n === null || typeof n !== 'object') return;
    for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
      if (k === key) out.push(v);
      walk(v);
    }
  };
  walk(node);
  return out;
}

/** The contract id of the first created contract whose template is an instruction. */
function instructionContractId(tree: unknown): string | null {
  let found: string | null = null;
  const walk = (n: unknown): void => {
    if (found !== null) return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n === null || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    const template = typeof o['templateId'] === 'string' ? o['templateId'] : '';
    if (template.includes(INSTRUCTION_TEMPLATE) && typeof o['contractId'] === 'string') {
      found = o['contractId'];
      return;
    }
    Object.values(o).forEach(walk);
  };
  walk(tree);
  return found;
}

/**
 * Classify what the ledger returned.
 *
 * The tag is looked for first because it is the standard's own statement. The
 * instruction template is the fallback, because a wallet may return a tree
 * without surfacing the tag and an offer is still an offer — but a tag saying
 * `Completed` always wins over a template that merely appears somewhere in the
 * tree, since a settled transfer's history contains the instruction too.
 */
export function classifySettlement(tree: unknown, updateId: string | null): Settlement {
  const tags = collect(tree, 'tag').filter((t): t is string => typeof t === 'string');

  if (tags.includes(COMPLETED_TAG)) {
    const holdings = collect(tree, 'receiverHoldingCids')
      .flat()
      .filter((c): c is string => typeof c === 'string');
    return { kind: 'completed', updateId, receiverHoldings: holdings };
  }

  if (tags.includes(PENDING_TAG)) {
    return { kind: 'pending', updateId, instructionCid: instructionContractId(tree) };
  }

  if (tags.includes(FAILED_TAG)) return { kind: 'returned', updateId };

  /* No tag. An instruction contract in the tree still means an offer was made,
     which is the shape the 2026-08-01 capture recorded from the payee's side. */
  const cid = instructionContractId(tree);
  if (cid !== null) return { kind: 'pending', updateId, instructionCid: cid };

  return { kind: 'unreported', updateId };
}

/** What the payer is told, in each case. Written here so the copy is testable. */
export function settlementCopy(settlement: Settlement): { headline: string; detail: string } {
  switch (settlement.kind) {
    case 'completed':
      return {
        headline: 'Paid.',
        detail:
          'The ledger shows it arriving with the payee, who can match it by the invoice number ' +
          'it carries.',
      };
    case 'pending':
      return {
        headline: 'Offered, and nothing has moved yet.',
        detail:
          'This payee accepts payments by hand. Your money stays yours until they accept this ' +
          'one in their own wallet. Payvol cannot accept it for them.',
      };
    case 'returned':
      return {
        headline: 'Not paid. The offer ended.',
        detail:
          'The payment was offered and then declined or withdrawn, so your money stays with you. ' +
          'Ask the payee before you send it again.',
      };
    case 'unreported':
      return {
        headline: 'Submitted, and the wallet did not say which happened.',
        detail:
          'It may have arrived, or it may be waiting for the payee to accept it. Look in your ' +
          'wallet’s history before you send it again.',
      };
  }
}
