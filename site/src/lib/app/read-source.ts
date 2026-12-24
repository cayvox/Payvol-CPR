/**
 * WHERE MATCH READS FROM, AND WHY THAT IS A TRANSPORT RATHER THAN A WALLET.
 *
 * Match reads the **Canton JSON Ledger API**. The route is
 * `POST /v2/updates/update-by-id` with `TRANSACTION_SHAPE_LEDGER_EFFECTS`; the
 * key it looks for is `splice.lfdecentralizedtrust.org/reason`; the event that
 * carries it on the payee's own leg is `EventLog_HoldingsChange`. **Every one of
 * those belongs to Canton or to CIP-0056. None belongs to a wallet.**
 *
 * That is not a design aspiration, it is what the fixtures already show. The
 * 2026-08-01 capture read the validator directly over an SSH tunnel with no
 * wallet involved, and matched on the same key. September's runs added evidence
 * that a wallet can also reach it — not that a wallet is needed.
 *
 * So a read source is a **transport**, and there are two that matter:
 *
 *   WALLET   what a person paying from a browser has. The query goes through the
 *            connected wallet's `ledgerApi`, which proxies it to a participant.
 *   VALIDATOR what a merchant has, and what the first capture used. The query
 *            goes straight to their own participant's JSON Ledger API.
 *
 * NO WALLET IS NAMED IN THIS FILE OR ANYWHERE IN MATCH -- not in the code and
 * not in the prose, which `read-source.test.ts` asserts against this source.
 * A concrete wallet is passed in as a transport, never imported here, and
 * swapping one for another must not change a line of Match. The rule is written
 * out in `docs/WALLET-INDEPENDENCE.md`, which is also where the examples live:
 * naming them here is exactly the drift the assertion exists to catch, and it
 * caught this comment on the first run.
 */

/** The metadata key the Token Standard defines for a human-readable reason. */
export const REASON_KEY = 'splice.lfdecentralizedtrust.org/reason';
/** What kind of step a registry says it took, beside its reason. */
const KIND_KEY = 'splice.lfdecentralizedtrust.org/tx-kind';

/**
 * The one route that returns a tree carrying the reference.
 *
 * `transaction-tree-by-id` is the obvious-looking address and returns 404 on the
 * participant we measured; `update-by-id` with a ledger-effects shape is the one
 * that answers (`docs/WALLET-FINDINGS.md` §25). Another deployment may differ,
 * which is why this is a named constant rather than a string in a call.
 */
export const UPDATE_BY_ID = '/v2/updates/update-by-id';
export const TREE_SHAPE = 'TRANSACTION_SHAPE_LEDGER_EFFECTS';

/**
 * THE TOKEN STANDARD'S HOLDING INTERFACE, ASKED FOR BY NAME.
 *
 * A registry's holding contract is its own template, with its own field names.
 * Read raw, a cBTC holding's amount sat in fields this module could not tie to
 * an instrument, and Match showed "0.19 instrument not named" beside the same
 * payment's named legs (payvol.xyz, 2026-10-19). The Token Standard's answer
 * is the Holding interface view: `owner`, `instrumentId`, `amount`, the same
 * for every registry (CIP-0056, `splice-api-token-holding-v1`). The package
 * reference is by name, as `examples/cbtc` reads it on DevNet.
 */
export const HOLDING_INTERFACE = '#splice-api-token-holding-v1:Splice.Api.Token.HoldingV1:Holding';
const HOLDING_VIEW = /:Splice\.Api\.Token\.HoldingV1:Holding$/;

/** The event format: everything the party sees, plus holding views when asked. */
export function eventFormatFor(party: string, holdingViews: boolean): Record<string, unknown> {
  return {
    filtersByParty: {
      [party]: holdingViews
        ? {
            cumulative: [
              {
                identifierFilter: { WildcardFilter: { value: { includeCreatedEventBlob: false } } },
              },
              {
                identifierFilter: {
                  InterfaceFilter: {
                    value: {
                      interfaceId: HOLDING_INTERFACE,
                      includeInterfaceView: true,
                      includeCreatedEventBlob: false,
                    },
                  },
                },
              },
            ],
          }
        : {},
    },
    verbose: true,
  };
}

/**
 * Ask with holding views, and without them if the source refuses.
 *
 * A participant that has never seen the interface package, or a proxy that
 * passes only the shapes it knows, can refuse a filter it would otherwise
 * answer. Match worked without views before this change, so a refusal costs
 * the names and nothing else, and the result says which it was.
 */
async function withHoldingViews(
  transport: LedgerTransport,
  method: 'POST',
  resource: string,
  body: (eventFormat: Record<string, unknown>) => Record<string, unknown>,
  party: string,
): Promise<{ raw: unknown; holdingViews: boolean }> {
  try {
    return {
      raw: await transport.request(method, resource, body(eventFormatFor(party, true))),
      holdingViews: true,
    };
  } catch {
    return {
      raw: await transport.request(method, resource, body(eventFormatFor(party, false))),
      holdingViews: false,
    };
  }
}

/** Which transport a read came through. Shown to the reader, never inferred. */
export type ReadSourceKind = 'wallet' | 'validator';

/**
 * A transport that can put a JSON Ledger API request somewhere that answers.
 *
 * Deliberately the smallest possible surface: a verb, a resource, a body, and a
 * string back. Anything richer would let a wallet's shape leak into Match.
 */
export interface LedgerTransport {
  readonly kind: ReadSourceKind;
  /** What to show the reader, e.g. "your connected wallet" or "validator.example.com". */
  readonly label: string;
  request(
    method: 'GET' | 'POST',
    resource: string,
    body?: Record<string, unknown>,
  ): Promise<unknown>;
}

/** One payment as Match understands it, independent of how it was fetched. */
export interface ObservedPayment {
  updateId: string;
  /** The correlation id it carried, or null when it carried none. */
  reference: string | null;
  /** Where this came from, so the screen can say so. */
  source: ReadSourceKind;
  sourceLabel: string;
  raw: unknown;
  /** Whether the source answered with holding views (see `HOLDING_INTERFACE`). */
  holdingViews?: boolean;
}

/**
 * Every `…/reason` value in an arbitrarily shaped ledger response.
 *
 * A walk rather than a path, because the reference appears in several places at
 * once — the choice argument, the exercise result, and the `transferLegSides` of
 * each `EventLog_HoldingsChange` — and their positions differ between the
 * settled and the offer paths. Matching on a fixed path would work on one and
 * silently fail on the other.
 *
 * THE REGISTRY WRITES IN THE SAME KEY. Accepting or ending an offer first frees
 * the payer's holding, and that step notes `holders released lock` as its reason,
 * under a `tx-kind` that is not `transfer` (`fixtures/localnet-2026-09-12`). It is
 * nobody's invoice number, so a reason such a step carries is left out, and so is
 * an empty one, which is what a payment sent without a number has.
 */
export function referencesIn(node: unknown): string[] {
  const found: string[] = [];
  const notes = new Set<string>(['']);
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n === null || typeof n !== 'object') return;
    const of = n as Record<string, unknown>;
    const kind = of[KIND_KEY];
    const reason = of[REASON_KEY];
    if (typeof kind === 'string' && kind !== 'transfer' && typeof reason === 'string')
      notes.add(reason);
    for (const [key, value] of Object.entries(of)) {
      if (key === REASON_KEY && typeof value === 'string') found.push(value);
      else walk(value);
    }
  };
  walk(node);
  return found.filter((reason) => !notes.has(reason));
}

/**
 * Read one update by id, through whichever transport was supplied.
 *
 * The reference is reported as the FIRST distinct value found, and `null` when
 * there is none. A payment genuinely carrying no reference and a view that
 * cannot show one are different things, and the caller is told which by the
 * `raw` it also receives.
 */
export async function readUpdateById(
  transport: LedgerTransport,
  updateId: string,
  party: string,
): Promise<ObservedPayment> {
  const { raw, holdingViews } = await withHoldingViews(
    transport,
    'POST',
    UPDATE_BY_ID,
    (eventFormat) => ({
      updateId,
      updateFormat: { includeTransactions: { eventFormat, transactionShape: TREE_SHAPE } },
    }),
    party,
  );
  const references = [...new Set(referencesIn(raw))];
  return {
    updateId,
    reference: references[0] ?? null,
    source: transport.kind,
    sourceLabel: transport.label,
    raw,
    holdingViews,
  };
}

/**
 * Whether this transport can LIST updates for a party, not merely fetch one.
 *
 * Match's discovery half. It is asked of each transport separately and never
 * assumed from the other: a validator may permit a range query that a wallet
 * proxy declines, and the answer decides whether Match polls or reconciles what
 * it is handed. A refusal is a complete answer, so this resolves rather than
 * throws.
 */
export interface DiscoveryVerdict {
  canList: boolean;
  source: ReadSourceKind;
  sourceLabel: string;
  /** What was tried and what each said, kept so a refusal names itself. */
  attempts: { resource: string; ok: boolean; detail?: unknown }[];
}

export async function probeDiscovery(
  transport: LedgerTransport,
  party: string,
): Promise<DiscoveryVerdict> {
  const attempts: DiscoveryVerdict['attempts'] = [];
  let end: number | null = null;
  try {
    const ledgerEnd = (await transport.request('GET', '/v2/state/ledger-end')) as {
      offset?: number;
    };
    end = typeof ledgerEnd?.offset === 'number' ? ledgerEnd.offset : null;
  } catch (error) {
    attempts.push({ resource: '/v2/state/ledger-end', ok: false, detail: String(error) });
  }
  const eventFormat = { filtersByParty: { [party]: {} }, verbose: true };
  const range = { beginExclusive: end === null ? 0 : Math.max(0, end - 20_000), endInclusive: end };

  for (const [resource, shape] of [
    ['/v2/updates/trees', TREE_SHAPE],
    ['/v2/updates/flats', 'TRANSACTION_SHAPE_ACS_DELTA'],
  ] as const) {
    try {
      const raw = await transport.request('POST', resource, {
        ...range,
        updateFormat: { includeTransactions: { eventFormat, transactionShape: shape } },
      });
      attempts.push({ resource, ok: true, detail: Array.isArray(raw) ? raw.length : 'answered' });
    } catch (error) {
      attempts.push({ resource, ok: false, detail: String(error) });
    }
  }
  return {
    canList: attempts.some((a) => a.ok && a.resource.startsWith('/v2/updates/')),
    source: transport.kind,
    sourceLabel: transport.label,
    attempts,
  };
}

/**
 * WHAT A RECONCILER SEES, AND WHY THERE ARE THREE OUTCOMES RATHER THAN TWO.
 *
 * A payment arriving on your party is one of three things, and collapsing them
 * into matched/unmatched misreports two of them as problems:
 *
 *   MATCHED   it carries a reference you are expecting. The good case.
 *   UNKNOWN   it carries a reference you do not recognise. NOT an error: it is
 *             somebody paying you against a request you did not issue, or one
 *             issued from another device, or a reference from a system that is
 *             not Payvol at all. A reconciler on a real ledger sees these.
 *   BARE      it carries no reference. Also NOT an error, and the committed
 *             fixtures already contain one: a merge-split carries no memo
 *             because nobody sent it as a payment. Rendering it as a failure
 *             would teach a reader to distrust a correct ledger.
 *
 * Only the first is a match. None of the three is a fault, and the screen has to
 * say so, because "unmatched" reads as "went wrong" and two thirds of these are
 * simply what a party's own view contains.
 */
export type MatchState = 'matched' | 'unknown-reference' | 'no-reference';

export interface MatchedPayment extends ObservedPayment {
  state: MatchState;
  /** Every reference the tree carried, not only the first. */
  references: readonly string[];
  offset: number | null;
}

/** One movement of value the update carried, as the ledger spelled it. */
export interface ObservedLeg {
  amount: string;
  /** `admin/id`, or just the id when the tree carried no admin; '' when none. */
  instrument: string;
  /**
   * `holding`: a holding the update created, read from its Token Standard view,
   * so `owner` is known. `record`: an amount found elsewhere in the update, such
   * as the transfer's own arguments.
   */
  from: 'holding' | 'record';
  /** The holding's owner, from its view. Only for `holding`. */
  owner?: string;
}

/** What an update says about itself, beyond the reference it carried. */
export interface PaymentDetail {
  /** Every amount the tree moved, with its instrument. Both legs, not netted. */
  legs: readonly ObservedLeg[];
  /** Parties the tree names, deduplicated, in the order first seen. */
  parties: readonly string[];
  /** The ledger's own time for it, where the response carries one. */
  recordedAt: string | null;
  /** Every `…/reason` value, which is what Match matched on. */
  references: readonly string[];
}

/**
 * What an update carried, read by walking rather than by path.
 *
 * THE SAME DOCTRINE AS `referencesIn`, AND FOR THE SAME REASON. An amount sits
 * in a different place on the settled path than on the offer path, and a fixed
 * path would work against one capture and silently return nothing for the other
 * -- which reads as "this payment moved nothing" rather than as "we looked in
 * the wrong place". So this collects every `amount` it can see, each with the
 * `instrumentId` nearest to it, and every party-shaped string.
 *
 * BOTH LEGS, NOT NETTED. A Token Standard transfer writes a holdings change on
 * each side, so the same value appears twice. Summing them would produce a
 * number that is not any amount anybody sent; presenting them as legs is what
 * the ledger actually said.
 *
 * EVERYTHING IS OPTIONAL AND ABSENCE IS NOT AN ERROR. A response that carries no
 * record time returns `null` for it, and the screen says the response did not
 * carry one rather than inventing a time.
 */
export function detailsIn(node: unknown): PaymentDetail {
  const legs: ObservedLeg[] = [];
  const parties: string[] = [];
  let recordedAt: string | null = null;

  /* `name::fingerprint`, the shape a Canton party id has. Deliberately loose on
     the fingerprint: this is for display, and a stricter pattern would silently
     drop a party whose id is spelled in a way we have not seen. */
  const PARTY = /^[^:\s]+::[0-9a-f]{8,}$/i;

  const instrumentOf = (inst: unknown): string => {
    if (inst === null || typeof inst !== 'object') return '';
    const i = inst as Record<string, unknown>;
    const admin = typeof i.admin === 'string' ? i.admin : '';
    const id = typeof i.id === 'string' ? i.id : '';
    return admin === '' ? id : `${admin}/${id}`;
  };

  /* `amounts` is false inside a holding's own arguments once its view has
     been read: the two say the same thing, and the arguments say it in the
     registry's own words, which is where the unnamed duplicates came from.
     Parties are still collected there. */
  const walk = (n: unknown, amounts = true): void => {
    if (Array.isArray(n)) {
      for (const item of n) walk(item, amounts);
      return;
    }
    if (n === null || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;

    const views = Array.isArray(o.interfaceViews) ? (o.interfaceViews as unknown[]) : [];
    const holding = views
      .map((v) => v as { interfaceId?: unknown; viewValue?: Record<string, unknown> })
      .find((v) => HOLDING_VIEW.test(String(v?.interfaceId)))?.viewValue;
    const viewed = holding !== undefined && typeof holding.amount === 'string';

    if (viewed) {
      legs.push({
        amount: holding.amount as string,
        instrument: instrumentOf(holding.instrumentId),
        from: 'holding',
        ...(typeof holding.owner === 'string' ? { owner: holding.owner } : {}),
      });
    } else if (amounts && typeof o.amount === 'string' && o.amount !== '') {
      legs.push({ amount: o.amount, instrument: instrumentOf(o.instrumentId), from: 'record' });
    }

    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') {
        if (recordedAt === null && (k === 'recordTime' || k === 'effectiveAt')) recordedAt = v;
        if (PARTY.test(v) && !parties.includes(v)) parties.push(v);
      }
      if (viewed && k === 'interfaceViews') continue;
      walk(v, amounts && !(viewed && k === 'createArgument'));
    }
  };
  walk(node);

  return { legs, parties, recordedAt, references: [...new Set(referencesIn(node))] };
}

/** Classify one observed payment against the references the reader is expecting. */
export function classify(
  payment: ObservedPayment,
  references: readonly string[],
  offset: number | null = null,
): MatchedPayment {
  const found = [...new Set(referencesIn(payment.raw))];
  const known = new Set(references);
  const state: MatchState =
    found.length === 0
      ? 'no-reference'
      : found.some((r) => known.has(r))
        ? 'matched'
        : 'unknown-reference';
  return { ...payment, references: found, state, offset };
}

/**
 * Poll a range of updates and classify every one that concerns this party.
 *
 * `beginExclusive` is the offset the caller last read, so a reconciler resumes
 * rather than re-reading history. The offset reached is returned rather than
 * stored here: where it is kept is the caller's business, and a module that
 * silently owned it would make "watching from offset N" unverifiable.
 */
export interface PollResult {
  payments: MatchedPayment[];
  /** The offset actually reached, to resume from. Null when nothing answered. */
  offset: number | null;
  source: ReadSourceKind;
  sourceLabel: string;
}

export async function pollUpdates(
  transport: LedgerTransport,
  party: string,
  references: readonly string[],
  beginExclusive: number | null,
): Promise<PollResult> {
  const ledgerEnd = (await transport.request('GET', '/v2/state/ledger-end')) as { offset?: number };
  const end = typeof ledgerEnd?.offset === 'number' ? ledgerEnd.offset : null;
  if (end === null) {
    return {
      payments: [],
      offset: beginExclusive,
      source: transport.kind,
      sourceLabel: transport.label,
    };
  }
  const begin = beginExclusive ?? Math.max(0, end - 20_000);

  /* The TREE range, because it carries the reference. A flat range would find
     the payments and require a second call each to learn what they carried. */
  const { raw, holdingViews } = await withHoldingViews(
    transport,
    'POST',
    '/v2/updates/trees',
    (eventFormat) => ({
      beginExclusive: begin,
      endInclusive: end,
      updateFormat: { includeTransactions: { eventFormat, transactionShape: TREE_SHAPE } },
    }),
    party,
  );

  /*
   * ONE PAYMENT PER UPDATE, NOT PER ENTRY.
   *
   * A live run reported "5 matched, 6 carrying no reference" over a table of 8
   * rows. The headline and the list were counting different things: a transfer
   * emits an `EventLog_HoldingsChange` on EACH leg, so one update can arrive as
   * several entries, and mapping entry-to-payment produced one row per leg
   * before a later dedupe collapsed them.
   *
   * A screen where the summary and the list disagree is worse than either
   * alone: a reader cannot tell which is wrong, and on a reconciliation screen
   * both are claims about money. So the grouping happens HERE, at the read, and
   * everything downstream sees one payment per update id.
   *
   * The entries for one update are kept together rather than the first winning,
   * because the reference can be on any leg and taking one leg would drop it.
   */
  /* Anything but a list is a refusal wearing an answer's clothes: some sources
     return the error as the body. Read as an empty list it became "no payments",
     which is a claim about the reader's ledger that nobody made. */
  if (!Array.isArray(raw)) {
    throw new Error(
      `The ledger did not answer with a list of updates: ${JSON.stringify(raw)?.slice(0, 300) ?? 'nothing'}`,
    );
  }
  const entries: unknown[] = raw;
  const byUpdate = new Map<string, unknown[]>();
  for (const entry of entries) {
    const updateId = findUpdateId(entry);
    if (updateId === null) continue;
    byUpdate.set(updateId, [...(byUpdate.get(updateId) ?? []), entry]);
  }

  const payments = [...byUpdate.entries()].map(([updateId, parts]) =>
    classify(
      {
        updateId,
        reference: null,
        source: transport.kind,
        sourceLabel: transport.label,
        /* Every entry for this update, so `referencesIn` walks all its legs. */
        raw: parts,
        holdingViews,
      },
      references,
      end,
    ),
  );

  return { payments, offset: end, source: transport.kind, sourceLabel: transport.label };
}

/** The update id anywhere in one entry, since its depth differs by shape. */
function findUpdateId(node: unknown): string | null {
  let found: string | null = null;
  const walk = (n: unknown): void => {
    if (found !== null || n === null || typeof n !== 'object') return;
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    for (const [key, value] of Object.entries(n as Record<string, unknown>)) {
      if (found !== null) return;
      if (key === 'updateId' && typeof value === 'string') {
        found = value;
        return;
      }
      walk(value);
    }
  };
  walk(node);
  return found;
}
