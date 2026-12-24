/**
 * What happened to each request this tab tried to pay.
 *
 * ONE ANSWER PER REQUEST. The control used to hold a single "where are we", so
 * after one payment settled the next request pasted into the box was shown as
 * "Paid." with the first one's update id, and "Try again" stayed live over a
 * request nobody had tried. The state now belongs to the request: another one
 * starts at the beginning, and coming back to the first finds it as it was left.
 *
 * KEPT FOR THE TAB, in `sessionStorage`, so a reload does not offer to pay a
 * second time. A payment that was waiting for the wallet when the page went
 * away comes back as `unknown`: nothing here saw how it ended.
 */
import type { Settlement } from './settlement';

export type AttemptPhase = 'idle' | 'awaiting' | 'settled' | 'failed' | 'unknown';

export interface Attempt {
  readonly phase: AttemptPhase;
  /** For `failed` and `unknown`: the sentence shown to the payer. */
  readonly reason?: string;
  /** The ledger's own id, once a wallet has given one. */
  readonly updateId?: string;
  /** Which of the two endings it was, once the ledger has been read. */
  readonly settlement?: Settlement;
}

export const IDLE: Attempt = { phase: 'idle' };

export const LEFT_WAITING =
  'This page was closed while your wallet was open, so it did not see how this ended. It may have been sent. Check before you pay again.';

/** The key for one payment: the request, and the amount when the payer chose it. */
export const attemptKey = (digest: string, amount: string): string => `${digest}|${amount}`;

const STORE_KEY = 'payvol:app:attempts';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export interface Attempts {
  get(key: string | null): Attempt;
  set(key: string, next: Attempt): void;
  subscribe(listener: () => void): () => void;
}

export function createAttempts(store: Store | null): Attempts {
  const held = new Map<string, Attempt>();
  const listeners = new Set<() => void>();
  try {
    const saved: unknown = JSON.parse(store?.getItem(STORE_KEY) ?? '[]');
    for (const entry of Array.isArray(saved) ? (saved as unknown[]) : []) {
      if (!Array.isArray(entry)) continue;
      const [key, attempt] = entry as [unknown, Attempt | undefined];
      if (typeof key !== 'string' || typeof attempt?.phase !== 'string') continue;
      held.set(
        key,
        attempt.phase === 'awaiting' ? { phase: 'unknown', reason: LEFT_WAITING } : attempt,
      );
    }
  } catch {
    /* Unreadable, or storage is blocked: nothing is known, which is where every
       request starts anyway. */
  }
  return {
    get: (key) => (key === null ? IDLE : (held.get(key) ?? IDLE)),
    set(key, next) {
      held.set(key, next);
      try {
        store?.setItem(STORE_KEY, JSON.stringify([...held].slice(-50)));
      } catch {
        /* Still held for as long as the page is open. */
      }
      for (const l of listeners) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
