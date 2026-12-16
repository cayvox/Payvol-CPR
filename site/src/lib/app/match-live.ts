/**
 * MATCH'S LIVE STATE, kept out of the component so it can be tested.
 *
 * Two ways in, and both matter:
 *
 *   POLLING     ask the transport for updates since the last offset. This is
 *               the reconciler's loop and it needs no ids from anyone.
 *   BY ID       read one update whose id a person already holds. A wallet's own
 *               history page shows update ids, so someone may have one in hand
 *               before a poll has caught up, and refusing it would be refusing
 *               information the reader already has.
 *
 * The offset is held HERE and shown on screen, because "watching from offset N
 * via <source>" is a claim a person can check against their own wallet and
 * "watching" alone is not.
 */
import {
  classify,
  pollUpdates,
  readUpdateById,
  type LedgerTransport,
  type MatchedPayment,
} from './read-source';

export interface LiveMatchState {
  payments: MatchedPayment[];
  offset: number | null;
  sourceLabel: string | null;
  sourceKind: 'wallet' | 'validator' | null;
  lastError: string | null;
}

export const EMPTY: LiveMatchState = {
  payments: [],
  offset: null,
  sourceLabel: null,
  sourceKind: null,
  lastError: null,
};

/** Newest first, and one entry per update id however many times it is seen. */
function merge(existing: MatchedPayment[], incoming: MatchedPayment[]): MatchedPayment[] {
  const byId = new Map(existing.map((p) => [p.updateId, p]));
  for (const payment of incoming) byId.set(payment.updateId, payment);
  return [...byId.values()].sort((a, b) => (b.offset ?? 0) - (a.offset ?? 0));
}

/** One poll, folded into the state. A failure is recorded, never thrown at the screen. */
export async function pollOnce(
  state: LiveMatchState,
  transport: LedgerTransport,
  party: string,
  references: readonly string[],
): Promise<LiveMatchState> {
  try {
    const result = await pollUpdates(transport, party, references, state.offset);
    return {
      payments: merge(state.payments, result.payments),
      offset: result.offset,
      sourceLabel: result.sourceLabel,
      sourceKind: result.source,
      lastError: null,
    };
  } catch (error) {
    /* The offset is NOT advanced on failure: resuming past updates we never
       read would lose them silently, which is worse than polling twice. */
    return {
      ...state,
      sourceLabel: transport.label,
      sourceKind: transport.kind,
      lastError: error instanceof Error ? error.message : String(error),
    };
  }
}

/** Read one update the reader already has an id for, and fold it in the same way. */
export async function addById(
  state: LiveMatchState,
  transport: LedgerTransport,
  updateId: string,
  party: string,
  references: readonly string[],
): Promise<LiveMatchState> {
  try {
    const observed = await readUpdateById(transport, updateId, party);
    return {
      ...state,
      payments: merge(state.payments, [classify(observed, references, state.offset)]),
      sourceLabel: transport.label,
      sourceKind: transport.kind,
      lastError: null,
    };
  } catch (error) {
    return {
      ...state,
      lastError: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * What the screen says about where it is reading from.
 *
 * Deliberately one sentence with two checkable facts in it. "Watching" on its
 * own is a claim nobody can verify; a source and an offset can both be checked
 * against the reader's own wallet.
 */
/**
 * Whether the failure is "this wallet cannot do ledger reads at all".
 *
 * A wallet that proxies no ledger route says so in its own words -- Loop's is
 * `Wallet "loop" does not support capability "ledgerApi"` -- and that is a
 * permanent property of the wallet, not a transient error. Showing the raw
 * sentence beside a "reading..." spinner and an "add it" button tells a reader
 * that something is in progress and might yet work. Nothing is, and it will not.
 */
export function cannotReadLedger(state: LiveMatchState): boolean {
  const said = state.lastError ?? '';
  return /does not support capability|CapabilityNotSupported|not supported by/i.test(said);
}

export function watchingLine(state: LiveMatchState): string {
  if (state.sourceLabel === null) return 'Not connected to a ledger source.';
  const where = state.sourceKind === 'validator' ? 'your validator' : 'your wallet';
  if (state.offset === null) {
    return `Connected to ${where} (${state.sourceLabel}). No offset read yet.`;
  }
  return `Watching from offset ${state.offset} via ${where} (${state.sourceLabel}).`;
}

/** Counts by state, so the screen never has to compute them twice. */
export function summarise(state: LiveMatchState): Record<string, number> {
  return {
    matched: state.payments.filter((p) => p.state === 'matched').length,
    unknownReference: state.payments.filter((p) => p.state === 'unknown-reference').length,
    noReference: state.payments.filter((p) => p.state === 'no-reference').length,
    total: state.payments.length,
  };
}
