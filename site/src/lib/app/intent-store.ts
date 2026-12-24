/**
 * The current request on the Pay screen, published one way.
 *
 * WHY A STORE AND WHY ONE WAY. The Pay screen decodes and describes a request
 * in plain TypeScript; the connection and the signing live in a React island,
 * because that is where PartyLayer's own hooks are. Those are two runtimes on
 * one page, and the rule that keeps them from disagreeing is that the traffic
 * only ever goes one direction:
 *
 *   the decoder  ->  this store  ->  the React control
 *
 * The decoder never reads the connection, and the control never writes the
 * request. So there is exactly one source for each fact, which is the property
 * that broke last time: the top bar and the Pay control each held their own
 * idea of whether a wallet was attached, and disagreed on a real run.
 */
import type { PaymentIntent } from './wallet';

/**
 * What the decoder knows about the request currently in the box.
 *
 * NAMED CASES, BECAUSE TWO OF THEM WERE ONE (ADR-0057). This used to be
 * `{ intent: PaymentIntent | null, refusal?: string }`, and a null intent meant
 * two entirely different things: nothing has been pasted, and what was pasted
 * failed its checks. The control could not tell them apart, so an empty box
 * rendered "Cannot be paid. This request did not pass its checks." over a check
 * that had never run.
 *
 * An empty box is not a verdict. With nothing pasted there is nothing to judge,
 * and the type now says so, which means the compiler requires the control to
 * handle it rather than a reader having to remember to.
 */
export type PayableRequest =
  /** Nothing is pasted. There is nothing to judge, and no verdict applies. */
  | { readonly kind: 'empty' }
  /** Something was pasted and it cannot be paid. The reason is rendered as given. */
  | { readonly kind: 'refused'; readonly reason: string }
  /** It can be paid once the payer has said how much: the request leaves that to them. */
  | { readonly kind: 'needs-amount' }
  /** Something was pasted and it can be paid. */
  | {
      readonly kind: 'payable';
      readonly intent: PaymentIntent;
      /** Who is asking, from the request's own label. */
      readonly asking?: string;
    };

let value: PayableRequest = { kind: 'empty' };
const listeners = new Set<() => void>();

export function currentRequest(): PayableRequest {
  return value;
}

export function publishRequest(next: PayableRequest): void {
  value = next;
  for (const l of listeners) l();
}

/** Subscribe. The signature `useSyncExternalStore` wants, so React can read it. */
export function subscribeRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
