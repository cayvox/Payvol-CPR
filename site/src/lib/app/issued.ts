/**
 * The requests this browser has handed over.
 *
 * A request is stateless: nothing records it anywhere, so nobody could tell a
 * payee what they are still waiting for. This list is that record, and it is
 * kept in `localStorage`, on this device only, where the person can clear it. It
 * is what lets Match say "waiting" and "paid" instead of only "arrived".
 *
 * WRITTEN AT THE HAND-OVER, never on a keystroke: a request becomes one somebody
 * may pay when it is copied, saved or shared, and not before.
 */
const STORE_KEY = 'payvol:app:issued';
/** What earlier versions kept: the invoice numbers alone. */
const OLD_KEY = 'payvol:app:issued-references';

export interface Issued {
  readonly digest: string;
  readonly uri: string;
  /** When it was first handed over, ISO 8601. */
  readonly at: string;
  readonly recipient: string;
  readonly instrument: string;
  readonly reference: string;
  /** '' when the payer enters the amount. */
  readonly amount: string;
  readonly expiry: string;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** `localStorage`, or nothing where the browser refuses it. */
function here(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function list(store: Store | null, key: string): unknown[] {
  try {
    const held: unknown = JSON.parse(store?.getItem(key) ?? '[]');
    return Array.isArray(held) ? held : [];
  } catch {
    return [];
  }
}

const FIELDS = [
  'digest',
  'uri',
  'at',
  'recipient',
  'instrument',
  'reference',
  'amount',
  'expiry',
] as const;

const isIssued = (v: unknown): v is Issued =>
  v !== null &&
  typeof v === 'object' &&
  FIELDS.every((f) => typeof (v as Record<string, unknown>)[f] === 'string');

/** Newest last. */
export const issuedRequests = (store: Store | null = here()): readonly Issued[] =>
  list(store, STORE_KEY).filter(isIssued);

/** Every invoice number this browser has asked for a payment under. */
export function knownReferences(store: Store | null = here()): readonly string[] {
  const old = list(store, OLD_KEY).filter((r): r is string => typeof r === 'string');
  const own = issuedRequests(store).map((r) => r.reference);
  return [...new Set([...old, ...own])].filter((r) => r !== '');
}

/** `false` when the browser would not keep it, so the screen does not say it did. */
export function rememberRequest(request: Issued, store: Store | null = here()): boolean {
  const held = issuedRequests(store);
  if (held.some((r) => r.digest === request.digest)) return true;
  if (store === null) return false;
  try {
    store.setItem(STORE_KEY, JSON.stringify([...held, request].slice(-200)));
    return true;
  } catch {
    return false;
  }
}

export function forgetRequests(store: Store | null = here()): void {
  try {
    store?.removeItem(STORE_KEY);
    store?.removeItem(OLD_KEY);
  } catch {
    /* Blocked storage holds nothing to forget. */
  }
}
