/**
 * Looking for a payment whose outcome the wallet never gave.
 *
 * A wallet that stops answering proves nothing: the transfer may still go
 * through. `@partylayer/core` says so in as many words ("check its status, never
 * resend it under a new command id"), so the payer is offered a look at their
 * own ledger rather than a second payment.
 *
 * WHAT COUNTS AS FOUND: an update that carries this request's reference, names
 * the payee, and moved this amount. All three, because a reference is written in
 * the clear and can be on something else.
 */
import { detailsIn, pollUpdates, type LedgerTransport } from './read-source';
import type { PaymentIntent } from './wallet';

export type StatusAnswer =
  | { readonly kind: 'found'; readonly updateId: string; readonly raw: unknown }
  /** The read finished and nothing matched. Not proof that nothing will. */
  | { readonly kind: 'not-seen' }
  /** The request carries nothing to look for. */
  | { readonly kind: 'no-reference' }
  /** No read happened, in the source's own words. */
  | { readonly kind: 'cannot-look'; readonly said: string };

/** `25`, `25.0` and `25.0000000000` are one amount. Strings only, never a float. */
export function sameAmount(a: string, b: string): boolean {
  const plain = (s: string): string => {
    const [whole = '', part = ''] = s.split('.');
    return `${whole.replace(/^0+(?=\d)/, '')}.${part.replace(/0+$/, '')}`;
  };
  return plain(a) === plain(b);
}

export async function checkStatus(
  transport: LedgerTransport,
  party: string,
  intent: PaymentIntent,
): Promise<StatusAnswer> {
  const reference = intent.reference ?? '';
  if (reference === '') return { kind: 'no-reference' };
  try {
    const seen = await pollUpdates(transport, party, [reference], null);
    if (seen.offset === null) {
      return { kind: 'cannot-look', said: 'The ledger did not say how far it has got.' };
    }
    const hit = seen.payments.find((p) => {
      if (!p.references.includes(reference)) return false;
      const d = detailsIn(p.raw);
      return (
        d.parties.includes(intent.recipient) &&
        d.legs.some((l) => sameAmount(l.amount, intent.amount))
      );
    });
    return hit === undefined
      ? { kind: 'not-seen' }
      : { kind: 'found', updateId: hit.updateId, raw: hit.raw };
  } catch (error) {
    return { kind: 'cannot-look', said: error instanceof Error ? error.message : String(error) };
  }
}

/** What the payer is told after a look that did not find it. */
export function statusSentence(
  answer: Exclude<StatusAnswer, { kind: 'found' }>,
  intent: PaymentIntent,
): string {
  switch (answer.kind) {
    case 'not-seen':
      return `Your ledger was read and shows no payment with ${intent.reference} yet. It may still arrive, so look again before you pay again.`;
    case 'no-reference':
      return 'This request carries no invoice number, so there is nothing to look for. Check your wallet’s own history before you pay again.';
    case 'cannot-look':
      return `Your ledger could not be read from here. Check your wallet’s own history before you pay again. It said: ${answer.said}`;
  }
}
