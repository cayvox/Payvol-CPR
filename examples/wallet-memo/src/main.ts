/**
 * ONE EXPERIMENT: what does a wallet do with a memo?
 *
 * Payvol puts its reference in the transfer's metadata map, under the standard
 * `splice.lfdecentralizedtrust.org/reason` key, and reads it back from there to
 * reconcile. Every wallet that implements `requestTransfer` carries instead a
 * SINGLE UNKEYED STRING called `memo`, and each refuses a map with any other
 * key rather than dropping it silently, which their contract requires of them.
 *
 * Reading the published packages cannot settle where that string lands: all
 * three forward it to a backend or an extension, and none of the three client
 * SDKs contains `metadata`, `reason` or `splice.lfdecentralizedtrust` at all.
 * So it is not knowable from source. It is knowable from one transfer.
 *
 * THIS PAGE DID NOT CHANGE WHAT PAYVOL SENDS IN ORDER TO PASS. It is a separate
 * example with its own client, and the Pay flow was left alone for as long as
 * the question was open: it sent `meta: { reference }`, which every wallet
 * correctly refused. The experiment then answered, and Pay follows the evidence
 * rather than the other way round -- it now sends `meta: { memo: reference }`
 * (ADR-0076, SPEC 8.1a), because a live transfer showed that string landing on
 * `splice.lfdecentralizedtrust.org/reason`.
 *
 * ONE PRESS, ONE TYPED FIELD. The memo, the amount and the instrument are fixed
 * below; the RECIPIENT is pasted and has no default, because a self-transfer
 * proves the mechanism and not the payment (ADR-0077). The wallet is detected
 * rather than chosen, so the page opens
 * with a single thing to press. What is deliberately NOT automated is the
 * approval inside the wallet: that is the wallet's whole purpose, and driving
 * it would defeat the experiment.
 */
import { createPartyLayer, getBuiltinAdapters } from '@partylayer/sdk';
import { toWalletId } from '@partylayer/core';
import { ConsoleAdapter } from '@partylayer/adapter-console';
import { WalleyAdapter } from '@k2flabs/walley-dapp-sdk';
import {
  describe,
  setRunWallet,
  recordFetch,
  recordPostMessage,
  recordXhr,
  httpWire,
  messageWire,
  serverAnswer,
  wireSummary,
} from './raw.js';

/* Installed BEFORE the client is built, so nothing the SDK does escapes them.
   Both wallets refused with a message that carried no reason; these keep what
   the transports actually said (ADR-0066). */
recordFetch();
/* axios in a browser uses XMLHttpRequest, not fetch, which is why watching only
   fetch captured no HTTP at all for either wallet (ADR-0068). */
recordXhr();
recordPostMessage();
/* Loop's `update_data` arrives once, on the completion push, and is never
   queryable afterwards — so the listener is attached before any socket is
   opened, not consulted after the transfer resolves (ADR-0074). */
watchLoopSocket();

/*
 * IT PAYS THE WALLET'S OWN PARTY, READ FROM THE SESSION (ADR-0067).
 *
 * The recipient used to be `payvol-demo-recipient::...`, taken from a fixture
 * OUR script captured on 2026-08-01 against OUR validator. The wallets connect
 * to their own participant, not ours, so that party is very likely unknown to
 * whatever participant Console and Loop talk to. Two prepare-time failures with
 * no reason is exactly what that looks like, and it matched the stub whose real
 * cause sat two levels down: "party ... is not known to this participant".
 *
 * We cannot check it, because the `.env` that reaches our validator does not
 * exist on either machine. So the variable is removed rather than investigated:
 * a transfer to yourself is a complete round trip, needs no second party to
 * exist anywhere, and isolates the only question being asked, which is where a
 * wallet puts a memo.
 */

/**
 * Canton Coin on devnet, with the admin party COMPLETE.
 *
 * It used to carry a fingerprint of `1220be58c29e65de40` -- the first 18 hex
 * characters of 68. `1220` is a multihash prefix meaning sha2-256
 * over 32 bytes, so a fingerprint that starts with it and is not 68 characters
 * long is self-contradictory. Every one of the 82 party ids captured live in
 * this repository is 68.
 *
 * WHAT IT COST, and it is the reason `party-ids.test.ts` now exists. Loop
 * refused the transfer with "insufficient balance" while the party held 30 CC.
 * The message was true about what the server found and false about why: it
 * searched for holdings of an instrument that does not exist, found none, and
 * reported zero as a balance problem. **A message that names a plausible cause
 * is harder to distrust than one that names none**, which is why this survived
 * three runs of looking somewhere else.
 *
 * The value is the one the Q4 capture recorded and the one Loop's own holdings
 * reported back in the same panel that carried the refusal.
 */
const INSTRUMENT = {
  admin: 'DSO::1220be58c29e65de40bf273be1dc2b266d43a9a002ea5b18955aeef7aac881bb471a',
  id: 'Amulet',
};

/**
 * Distinctive enough to find in a ledger update by eye, and stamped with the
 * minute so a second run is never confused with the first.
 */
const MEMO = `PAYVOL-TEST-${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 12)}`;

/** Small. This spends real devnet CC from the connected wallet's party. */
const AMOUNT = '0.1000000000';

/**
 * WHICH WALLETS CAN ANSWER THE SECOND HALF.
 *
 * Read from the published adapters, not assumed. Loop's `ledgerApi` carries a
 * fixed route list -- `/v2/state/acs`, `/v2/state/acs/active-contracts` and the
 * two submit routes -- with **no updates endpoint at all**, and its refusal
 * names Console and Nightly as the wallets to use instead. Console and Nightly
 * forward any resource to the extension, so whether a given build answers is
 * empirical rather than known, which is why this says `can be asked` rather
 * than `can`.
 *
 * It matters because a transfer that succeeds while the update cannot be read
 * leaves the memo's destination on the wallet's word alone.
 */
const CAN_BE_ASKED_FOR_UPDATES: Record<string, boolean> = {
  console: true,
  nightly: true,
  loop: false,
};

/** The wallets that implement `requestTransfer`, in the order we would try them. */
const CANDIDATES = ['console', 'nightly', 'loop'] as const;

const el = (id: string): HTMLElement => document.getElementById(id) as HTMLElement;
const out = el('out') as HTMLPreElement;
const go = el('go') as HTMLButtonElement;
/** What the panel last showed. Kept so a reload restores the VIEW, not just the data. */
let lastPanel: unknown = 'not started';

const say = (o: unknown): void => {
  lastPanel = o;
  out.textContent = typeof o === 'string' ? o : JSON.stringify(o, null, 2);
  /*
   * SAVED HERE, so the stored panel is always the LATEST thing shown.
   *
   * The first version saved only inside `recordReadBack`, which runs BEFORE the
   * `say()` that renders its result — so a reload restored the fixture intact
   * and a panel from one step earlier. The view and the capture would drift
   * apart by exactly one render, which is the sort of gap that gets noticed
   * only when someone trusts the wrong one.
   */
  persistCurrent();
};

el('v-memo').textContent = MEMO;
el('v-amount').textContent = `${AMOUNT} ${INSTRUMENT.id}`;
el('v-instrument').textContent = `${INSTRUMENT.admin}/${INSTRUMENT.id}`;

/** Named once. The registry lookup and the client must not disagree about it. */
const NETWORK_ASKED = 'devnet';

const client = createPartyLayer({
  app: { name: 'Payvol memo experiment', origin: window.location.origin },
  network: NETWORK_ASKED,
  adapters: [...getBuiltinAdapters(), new ConsoleAdapter()],
});

/**
 * Connect, then send, in one press.
 *
 * The two are one action because splitting them asks the reader to make a
 * decision they have no basis for. A refusal at either step is a RESULT and is
 * printed verbatim, not retried and not smoothed over: the whole question is
 * what a wallet does with this intent.
 */
/**
 * What the connected wallet says its own party holds, or why it could not say.
 *
 * Module-level because it is captured before the transfer and reported after
 * it: a refusal panel that omits the live instrument would leave the reader
 * comparing our value against nothing.
 */
let liveHoldings: unknown = 'not asked yet';

/**
 * THE FILTERS TO TRY, IN ORDER, AND WHY EACH ONE IS HERE.
 *
 * Loop's adapter refuses an unfiltered query with its own hint: "Loop wallet may
 * not support unfiltered ACS queries -- try providing a templateId or
 * interfaceId", and separately that it "expects fully-qualified Daml template
 * IDs that include the package name prefix (e.g. '#splice-amulet:Splice.Amulet:Amulet'),
 * not the short Canton Ledger API format". Both sentences are the adapter's own,
 * so the first candidate is copied from it rather than invented.
 *
 * The second is the template id our spike actually saw on devnet on 2026-08-01,
 * package hash and all. The two forms disagree, and which one a wallet wants is
 * exactly the sort of thing that is not knowable from reading, so both are
 * tried and each attempt's outcome is kept.
 */
const ACS_FILTERS: readonly { label: string; templateId?: string }[] = [
  {
    label: "package-name form, as Loop's own error hint documents it",
    templateId: '#splice-amulet:Splice.Amulet:Amulet',
  },
  {
    label: 'the exact template id our spike captured on devnet 2026-08-01',
    templateId:
      '23f47481dab6b1ec01339d6e14494d85bb2844c25f45b26fc5c9ef4cd4942d1f:Splice.Amulet:Amulet',
  },
  { label: 'unfiltered, which Loop warns it may refuse' },
];

/**
 * Ask the connected wallet what its own party holds.
 *
 * ONE CALL, NOT TWO, AND NO OFFSET. The first version asked
 * `GET /v2/state/ledger-end` for an `activeAtOffset` first, because that is what
 * `docs/spike/probe/00-environment.mjs` does. **Loop refused it**, and named
 * exactly what it does support: `POST /v2/state/acs`,
 * `GET /v2/state/acs/active-contracts` and the two submit routes. The spike was
 * written against a validator's whole API; a wallet exposes a subset, and the
 * refusal killed the probe before the query that would have worked ever ran.
 *
 * The offset is not needed and cannot be fetched. Loop's `handleAcsQuery` reads
 * only `filter.filtersByParty[*].inclusive.templateFilters[0]` and the top-level
 * `templateId` / `interfaceId`, then calls the wallet's own
 * `getActiveContracts({ templateId, interfaceId })`. **It never looks at
 * `activeAtOffset` at all**, so sending one is neither required nor useful, and
 * its absence is not what any refusal will be about.
 *
 * `POST /v2/state/acs` is used rather than `/v2/state/active-contracts` even
 * though Loop treats them as aliases, because it is the name Loop states first
 * in its own supported list.
 */
async function askWhatItHolds(party: string): Promise<unknown> {
  const attempts: unknown[] = [];

  for (const filter of ACS_FILTERS) {
    const body: Record<string, unknown> = filter.templateId
      ? {
          filter: {
            filtersByParty: {
              [party]: { inclusive: { templateFilters: [{ templateId: filter.templateId }] } },
            },
          },
          verbose: true,
        }
      : { filter: { filtersByParty: { [party]: {} } }, verbose: true };

    try {
      const result = await client.ledgerApi({
        requestMethod: 'POST',
        resource: '/v2/state/acs',
        body,
      });
      let parsed: unknown = result.response;
      try {
        parsed = JSON.parse(result.response);
      } catch {
        /* Not JSON. The text IS the evidence, so it is kept rather than dropped. */
      }
      const instruments = instrumentsIn(parsed);
      const parties = partiesIn(parsed);
      attempts.push({ ...filter, asked: true, instruments, parties, raw: parsed });
      /* First answer that names anything wins; the rest stay recorded. */
      if (instruments.length > 0 || parties.length > 0) {
        return { instruments, parties, answeredBy: filter.label, attempts };
      }
    } catch (error) {
      attempts.push({
        ...filter,
        asked: false,
        serverAnswer: serverAnswer(error),
        rawError: describe(error),
      });
    }
  }
  return { instruments: undefined, parties: undefined, answeredBy: null, attempts };
}

/** Put the comparison on the page, not only in the dump, since it is the point. */
function renderHoldings(): void {
  const h = liveHoldings as { instruments?: string[]; parties?: string[] } | undefined;
  if (!h?.instruments && !h?.parties) {
    el('v-holds').textContent = 'no wallet answered the read \u2014 see the attempts in the panel';
    return;
  }
  const seen = [...(h.instruments ?? []), ...(h.parties ?? [])];
  el('v-holds').textContent =
    seen.length === 0
      ? 'the wallet answered, and reported nothing on this party'
      : seen.join('  |  ');
}

/**
 * TWO READ-BACK PATHS, BECAUSE ONE WALLET CANNOT DO IT AND THE OTHER IS NOT IN THE BRIDGE.
 *
 * The question left open is the ledger's own account of what it recorded for an
 * updateId. Neither obvious route works:
 *
 *   Loop has no read-an-update route AT ALL. Confirmed twice: nothing matching
 *   `updates/` or `update-by-id` exists anywhere in `@fivenorth/loop-sdk@0.13.4`,
 *   and docs.fivenorth.io/loop-sdk's own server guide lists pending transfers by
 *   querying `getActiveContracts` with the TransferInstruction template rather
 *   than by any id lookup. But Loop VOLUNTEERS the answer: its
 *   `TRANSACTION_COMPLETED` push carries `update_data`, which its release notes
 *   for v0.8.0 and its API reference both define as **the ledger transaction
 *   tree**. PartyLayer's adapter logs that payload at debug and drops it.
 *
 *   Walley CAN forward the read -- `handleLedgerApi` sends any resource to
 *   `${apiBaseUrl}/v1/proxy${resource}` with the session bearer -- but
 *   `GenericDiscoveryAdapter.getCapabilities()` returns a hard-coded four that
 *   does not include it, so nothing reaches it through `client.ledgerApi`.
 *
 * So each wallet is asked on the channel it actually has, and each writes under
 * its own key naming the wallet AND the channel, because "the ledger said" and
 * "Loop's socket said" are different claims and a reader must not have to guess
 * which one they are holding.
 */
interface ReadBackEntry {
  wallet: string;
  channel: string;
  what: string;
  askedAt: string;
  /**
   * THE READ SUCCEEDED. Not "the reference was found" -- those are two facts.
   *
   * This meant "the memo is in it" until 2026-09-05, and that rule was right for
   * the case that produced it: Loop's fee push had a payload, no metadata, and
   * was being recorded as a find (ADR-0075). It was the WRONG rule for the case
   * that came next. Walley's proxy returned a real Transaction for our updateId
   * -- the first independent ledger read this repository has had -- and it was
   * marked failed, because the FLAT view carries created and archived events and
   * no `ExercisedTreeEvent`, so no `choiceArgument` and no `/reason`.
   *
   * A successful read of a view that does not contain metadata is not a failed
   * read. What protected us from the fee push was CORRELATION, not emptiness, so
   * that is what `ok` keys on now, and `carriesReference` answers the other
   * question on its own.
   */
  ok: boolean;
  /** Whether the reference is actually present in what came back. */
  carriesReference?: boolean;
  /** Which view answered: a flat event list, a tree, holdings, or a wallet push. */
  view?: 'flat' | 'tree' | 'holdings' | 'push';
  /** Which field tied this answer to our transfer, when one did. */
  correlatedOn?: string;
  metadataFound?: Record<string, string>;
  payload?: unknown;
  /** Pushes that arrived on the same channel and were not ours. */
  otherPushesSeen?: unknown;
  failure?: unknown;
}

/** Every read-back attempt, keyed by wallet and channel. Never overwritten. */
const readBacks: Record<string, ReadBackEntry> = {};

function recordReadBack(key: string, entry: ReadBackEntry): void {
  readBacks[key] = entry;
  /* Re-saved on every read-back, so a Walley answer obtained AFTER a reload is
     kept too. `say()` saves as well; both, because a read-back that records
     without rendering must still survive. */
  persistCurrent();
  if (fixture && typeof fixture === 'object') {
    (fixture as Record<string, unknown>)['readBack'] = readBacks;
    /*
     * WHAT IT TAKES TO CLAIM BOTH HALVES, after this claim was made falsely.
     *
     * The previous rule was `r.ok && channel !== 'wallet-ui'`, and `ok` then
     * meant only that a payload existed. Loop's fee transaction satisfied both
     * and the fixture certified a fee as our evidence. A ledger half now
     * requires a channel that correlated to OUR transfer AND actually carries
     * the memo -- the two things that were missing.
     */
    const anyLedger = Object.values(readBacks).some(
      (r) =>
        r.ok &&
        r.channel !== 'wallet-ui' &&
        Object.keys(r.metadataFound ?? {}).length > 0 &&
        (r.correlatedOn !== undefined || r.channel.includes('update-by-id')),
    );
    ((fixture as Record<string, unknown>)['provenance'] as Record<string, unknown>)['isNot'] =
      anyLedger
        ? 'Both halves present: the command observed before submission (see `sent`), AND the ' +
          'ledger transaction tree for the same updateId (see `readBack`). Each read-back names ' +
          'the wallet and the channel it came through.'
        : 'NOT a ledger read-back. This is the command the wallet built, observed before ' +
          'submission, plus the updateId it returned. Every read-back attempt and its failure ' +
          'is recorded under `readBack`.';
  }
}

/**
 * LOOP'S WEBSOCKET PUSHES, BUFFERED AND THEN CORRELATED.
 *
 * WHAT THE FIRST VERSION GOT WRONG, and it is worth stating plainly because the
 * fixture asserted it: it took the FIRST `transaction_completed` push and
 * declared victory. That push was **Loop's own fee transaction** -- command_id
 * `cantonloop_fee:...:fee`, its own `update_id`, two Amulets archived and one
 * created -- and not our transfer at all. `metadataFound` was empty because a
 * fee carries no memo, and the capture went on to certify it as evidence for
 * where a memo lands. A first-push rule is not a correlation rule.
 *
 * SO IT BUFFERS AND CORRELATES, which is what `ConsoleTransferWaiter` in
 * `@partylayer/adapter-console` already does for the same reason: it buffers
 * every event, resolves the command id, and only then scans for the terminal
 * event whose `commandId` matches. Buffering has to come first because a push
 * can arrive before the send resolves and tells us which id to look for.
 *
 * A push matches when its `update_id` equals the updateId the transfer
 * returned, or its `command_id` equals the returned commandId. Anything else is
 * kept as an observation -- the fee is real and worth recording -- but never
 * answers the question.
 */
interface LoopPush {
  at: string;
  updateId?: string;
  commandId?: string;
  payload: Record<string, unknown>;
}

/** Every completion push seen, in order. Buffered before we know what to match. */
const loopPushes: LoopPush[] = [];

/** Set once a socket closes, so "still waiting" and "will never arrive" differ. */
let loopSocketClosed = false;

/**
 * Whether a Loop pair socket was ever opened in this run.
 *
 * The correlation is gated on THIS rather than on the wallet's name. A name
 * check would have to be kept in step with whatever ids the registry uses, and
 * it answers the wrong question: what matters is whether a channel that could
 * carry the push exists, not what the wallet is called. It also means a wallet
 * that is not Loop but speaks the same protocol is handled without a change
 * here, and a run with no such socket never waits for one.
 */
let loopSocketSeen = false;

/** Resolved by `correlateLoopPush` when the matching push arrives. */
let awaitingLoopPush: ((push: LoopPush) => void) | null = null;

/** Called when the socket closes, so the wait ends on the fact rather than the clock. */
let awaitingLoopClose: (() => void) | null = null;

function loopPushMatches(push: LoopPush, updateId: string, commandId: string | null): boolean {
  if (push.updateId !== undefined && push.updateId === updateId) return true;
  return commandId !== null && push.commandId !== undefined && push.commandId === commandId;
}

function watchLoopSocket(): void {
  const Original = window.WebSocket;
  const Patched = function PatchedWebSocket(url: string | URL, protocols?: string | string[]) {
    const socket = new Original(url as string, protocols);
    const href = typeof url === 'string' ? url : url.href;
    if (/\/\.connect\/pair\/ws\//.test(href)) {
      loopSocketSeen = true;
      socket.addEventListener('close', () => {
        loopSocketClosed = true;
        /* Ending the wait, not merely noting it. A closed socket cannot deliver
           the push, so continuing to the deadline would report "no push before
           the deadline" when the truth is "the channel went away" — two
           different facts, and only one of them is about timing. */
        awaitingLoopClose?.();
      });
      socket.addEventListener('message', (event: MessageEvent) => {
        let data: unknown = event.data;
        try {
          data = JSON.parse(String(event.data));
        } catch {
          /* not JSON: kept as text, because the text is the evidence */
        }
        const message = data as { type?: string; payload?: Record<string, unknown> };
        if (message?.type !== 'transaction_completed') return;
        const payload = message.payload ?? {};
        const push: LoopPush = {
          at: new Date().toISOString(),
          updateId: typeof payload['update_id'] === 'string' ? payload['update_id'] : undefined,
          commandId: typeof payload['command_id'] === 'string' ? payload['command_id'] : undefined,
          payload,
        };
        loopPushes.push(push);
        awaitingLoopPush?.(push);
      });
    }
    return socket;
  } as unknown as typeof WebSocket;
  Patched.prototype = Original.prototype;
  Object.assign(Patched, Original);
  window.WebSocket = Patched;
}

/**
 * Wait for the push that belongs to OUR transfer, then record it.
 *
 * Scans what was already buffered first, because the push routinely arrives
 * before `requestTransfer` resolves. Then keeps listening. It stops on three
 * things and says which: the match, the socket closing without one, or a
 * deadline -- and a socket that closes is a different fact from one that stays
 * open and silent.
 */
async function correlateLoopPush(updateId: string, commandId: string | null): Promise<void> {
  const askedAt = new Date().toISOString();
  const base = {
    wallet: 'loop',
    channel: 'websocket TRANSACTION_COMPLETED push, correlated by update_id/command_id',
    what:
      'Loop\u2019s own push at completion. `update_data` is documented by Loop as the ledger ' +
      'transaction tree, so this is ledger-derived, but it reaches us through the wallet rather ' +
      'than from a ledger read we made.',
    askedAt,
  };

  const found =
    loopPushes.find((p) => loopPushMatches(p, updateId, commandId)) ??
    (await new Promise<LoopPush | null>((resolve) => {
      const finish = (push: LoopPush | null): void => {
        clearTimeout(deadline);
        awaitingLoopPush = null;
        awaitingLoopClose = null;
        resolve(push);
      };
      const deadline = setTimeout(() => finish(null), LOOP_PUSH_DEADLINE_MS);
      awaitingLoopPush = (push) => {
        if (!loopPushMatches(push, updateId, commandId)) return;
        finish(push);
      };
      awaitingLoopClose = () => finish(null);
      /* Said out loud, because otherwise the panel is silent for up to a
         minute and a half after a send that already succeeded. */
      say({
        SENT: true,
        updateId,
        commandId,
        waitingFor:
          'Loop\u2019s completion push for THIS updateId. Its fee transaction pushes first and ' +
          'is not ours; the panel updates when the matching one arrives, the socket closes, or ' +
          `${LOOP_PUSH_DEADLINE_MS / 1000}s pass.`,
        pushesSoFar: loopPushes.map((p) => ({ updateId: p.updateId, commandId: p.commandId })),
      });
    }));

  /* Every push that was NOT ours, kept verbatim. Loop's fee transaction lives
     here, and it is the reason this function exists. */
  const others = loopPushes
    .filter((p) => !loopPushMatches(p, updateId, commandId))
    .map((p) => ({ at: p.at, updateId: p.updateId, commandId: p.commandId, payload: p.payload }));

  if (!found) {
    recordReadBack('loop/websocket', {
      ...base,
      ok: false,
      failure: {
        reason: loopSocketClosed
          ? 'the socket closed before a push carrying our updateId arrived'
          : 'no push carrying our updateId arrived before the deadline',
        lookedFor: { updateId, commandId },
        pushesSeenButNotOurs: others,
      },
    });
    return;
  }

  const metadataFound = metadataEntries(found.payload['update_data']);
  /*
   * WHAT PROTECTED US FROM THE FEE PUSH WAS CORRELATION, NOT EMPTINESS.
   *
   * The first rule made `ok` require non-empty metadata. That caught the fee
   * push and then misreported Walley's real ledger read as failed, because a
   * flat view legitimately carries none. The two facts are separated now.
   */
  recordReadBack('loop/websocket', {
    ...base,
    /* Reaching this line means the push was OURS -- correlation is what the fee
       push failed, and correlation is what `ok` keys on. */
    ok: true,
    carriesReference: Object.keys(metadataFound).length > 0,
    view: 'push',
    correlatedOn: found.updateId === updateId ? 'update_id' : 'command_id',
    metadataFound,
    payload: found.payload,
    ...(others.length > 0 ? { otherPushesSeen: others } : {}),
  });
}

/**
 * WALLEY'S LEDGER PROXY, CALLED DIRECTLY BECAUSE THE BRIDGE WILL NOT CARRY IT.
 *
 * `WalleyAdapter` is used on its own here rather than through PartyLayer: the
 * kit's `GenericDiscoveryAdapter` declares four capabilities and `ledgerApi` is
 * not among them, so the method exists in Walley's SDK and is unreachable from
 * `client.ledgerApi`. This is not a workaround for a Walley limitation; it is
 * reaching past a bridge that drops a published method.
 *
 * It sends the update-by-id read. Walley's docs describe the proxy as read-only
 * and name `/v2/state/active-contracts` as the example, and their Python SDK's
 * passthrough example is `/v2/updates/flats` -- so the `/v2/updates/*` family is
 * documented as forwardable, while THIS EXACT PATH is not named anywhere. That
 * uncertainty is the reason to ask rather than to assume, and a refusal is
 * recorded as an answer.
 */
/**
 * The host Walley should be reached on for the network we are actually using.
 *
 * WHY THIS IS NOT A CONSTANT. Calling `new WalleyAdapter({})` takes the SDK's
 * built-in default of `https://walley.cc`, which is MAINNET. The run that
 * exposed this connected a devnet experiment to the mainnet wallet, and it did
 * so silently, because a wrong host is still a working host.
 *
 * The normal path never had that problem: `GenericDiscoveryAdapter.resolveOfficial`
 * reads `networkHosts[network]` from the registry entry and throws, naming the
 * network, when there is none. Bypassing the bridge to reach `ledgerApi` also
 * bypassed that, so the lookup is done here the same way and fails the same
 * way. The registry currently answers `https://dev.walley.cc` for devnet, but
 * that value is READ, never written down here, so it follows the registry when
 * Walley moves.
 */
async function walleyHostFor(network: string): Promise<string> {
  const url = `https://registry.partylayer.xyz/v1/stable/registry.json`;
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`registry ${response.status} ${response.statusText} from ${url}`);
  }
  const registry = (await response.json()) as {
    wallets?: { id?: string; adapter?: { networkHosts?: Record<string, string> } }[];
  };
  const entry = registry.wallets?.find((w) => w.id === 'walley');
  const host = entry?.adapter?.networkHosts?.[network];
  if (host === undefined) {
    /* The discovery adapter's own failure mode, copied deliberately: name the
       network rather than fall back to a host that works and is wrong. */
    throw new Error(
      `Walley has no host for network "${network}" in the registry entry's adapter.networkHosts. ` +
        `Known: ${Object.keys(entry?.adapter?.networkHosts ?? {}).join(', ') || 'none'}`,
    );
  }
  return host;
}

async function readBackThroughWalley(
  updateId: string,
  party: string,
  reference: string,
): Promise<void> {
  const askedAt = new Date().toISOString();
  /*
   * HOISTED SO THE FAILURE PATH CAN REPORT THEM TOO.
   *
   * These lived inside the `try`, so any throw before or during the reads --
   * a registry fetch, a connect, a popup dismissal -- produced an entry with
   * `failure` and nothing else. "Which spelling answered" was then unrecorded
   * precisely when it mattered most. The keep-every-attempt design has to
   * survive the catch or it is not a design, it is a happy path.
   */
  interface Attempt {
    label: string;
    resource: string;
    ok: boolean;
    raw?: unknown;
    failure?: unknown;
  }
  const attempts: Attempt[] = [];
  const base = {
    wallet: 'walley',
    channel: 'provider.ledgerApi → /v1/proxy, update by id',
    what:
      'The ledger’s own account, fetched by us through Walley’s authenticated ' +
      'read-only proxy. This is the strongest form of the answer.',
    askedAt,
  };
  try {
    const host = await walleyHostFor(NETWORK_ASKED);
    const provider = new WalleyAdapter({ host }).provider();
    const session = (await provider.request({ method: 'connect' })) as { partyId?: string };
    const asParty = String(session?.partyId ?? party);

    const call = async (resource: string, body: Record<string, unknown>): Promise<unknown> => {
      const result = (await provider.request({
        method: 'ledgerApi',
        params: { requestMethod: 'POST', resource, body: JSON.stringify(body) },
      } as never)) as { response?: string };
      try {
        return JSON.parse(String(result?.response));
      } catch {
        return result?.response;
      }
    };

    /*
     * TWO VIEWS, AND THE SECOND IS THE ONE MATCH NEEDS.
     *
     * The flat view answered and carried a real Transaction -- recordTime, the
     * created Amulet -- which is the first independent ledger read this
     * repository has had. But a flat view carries CREATED and ARCHIVED events
     * only. The `/reason` we are looking for lives in an `ExercisedTreeEvent`'s
     * `choiceArgument`, and in the `EventLog_HoldingsChange` the payee observes.
     * Neither is in a flat view, so the tree is asked for as well.
     *
     * TWO SPELLINGS, because which one exists depends on the Ledger API version
     * this deployment runs and that is not knowable from here. Each answer is
     * kept, so a refusal names which spelling was refused rather than leaving
     * "the tree is unavailable" unqualified.
     */
    const tryOne = async (
      label: string,
      resource: string,
      body: Record<string, unknown>,
    ): Promise<unknown> => {
      try {
        const raw = await call(resource, body);
        attempts.push({ label, resource, ok: true, raw });
        return raw;
      } catch (error) {
        attempts.push({
          label,
          resource,
          ok: false,
          failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
        });
        return null;
      }
    };

    const eventFormat = { filtersByParty: { [asParty]: {} }, verbose: true };

    const flat = await tryOne(
      'flat view (ACS_DELTA) — created and archived events',
      '/v2/updates/update-by-id',
      {
        updateId,
        updateFormat: {
          includeTransactions: { eventFormat, transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA' },
        },
      },
    );
    const treeA = await tryOne(
      'tree by its own route, if this Ledger API version exposes it',
      '/v2/updates/transaction-tree-by-id',
      { updateId, requestingParties: [asParty], verbose: true },
    );
    const treeB = await tryOne(
      'tree via update-by-id with LEDGER_EFFECTS, the other spelling',
      '/v2/updates/update-by-id',
      {
        updateId,
        updateFormat: {
          includeTransactions: {
            eventFormat,
            transactionShape: 'TRANSACTION_SHAPE_LEDGER_EFFECTS',
          },
        },
      },
    );

    const tree = treeA ?? treeB;
    const answered = tree ?? flat;
    const metadataFound = metadataEntries(answered);
    /*
     * COMPARED AGAINST THE RUN'S OWN REFERENCE, AND WHAT WAS FOUND IS REPORTED.
     *
     * A bare `false` cannot distinguish "the tree has no reference" from "the
     * tree has a different one", and those are opposite findings. So the
     * `/reason` values actually present are listed beside the verdict.
     */
    const reasonsFound = referencesIn(metadataFound);
    const carriesReference = reasonsFound.includes(reference);
    const anyAnswered = attempts.some((a) => a.ok);

    recordReadBack('walley/ledger-proxy', {
      ...base,
      channel: `${base.channel} @ ${host}`,
      /*
       * THE READ SUCCEEDED IF THE LEDGER ANSWERED. Whether the memo is in the
       * view it returned is `carriesReference`, and a flat view legitimately
       * carries none -- marking that a failure is exactly what this replaces.
       */
      ok: anyAnswered,
      carriesReference,
      view: tree !== null ? 'tree' : 'flat',
      ...(anyAnswered ? { correlatedOn: 'updateId, asked of the ledger' } : {}),
      metadataFound,
      payload: {
        askedAsParty: asParty,
        referenceLookedFor: reference,
        reasonsFoundInTree: reasonsFound,
        /* Which spelling answered decides what Match will call. */
        answeredBy:
          treeA !== null
            ? 'GET/POST /v2/updates/transaction-tree-by-id'
            : treeB !== null
              ? 'POST /v2/updates/update-by-id with TRANSACTION_SHAPE_LEDGER_EFFECTS'
              : flat !== null
                ? 'flat only — POST /v2/updates/update-by-id with ACS_DELTA'
                : 'nothing answered',
        note:
          tree === null && flat !== null
            ? 'The ledger answered with the FLAT view only. That IS a successful read: it carries ' +
              'recordTime and the created contracts. It does not carry /reason, which lives in an ' +
              'ExercisedTreeEvent’s choiceArgument and in the payee’s ' +
              'EventLog_HoldingsChange, both tree-only. Neither tree spelling answered; the ' +
              'attempts below say which was refused and why.'
            : tree !== null
              ? 'The TREE answered, which is the view Match needs.'
              : 'Nothing answered; every attempt and its refusal is below.',
        attempts,
      },
    });
  } catch (error) {
    recordReadBack('walley/ledger-proxy', {
      ...base,
      ok: false,
      /* Whatever was tried before the throw, kept. */
      payload: { attemptsBeforeFailure: attempts, referenceLookedFor: reference },
      failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
    });
  }
}

/**
 * How long to keep listening for OUR push before calling it absent.
 *
 * Loop pushes its fee transaction first and the transfer's own completion
 * after, so the interesting message is never the first one and may be seconds
 * behind it. Generous, because the cost of waiting is a slower panel and the
 * cost of giving up early is recording the wrong transaction as the answer,
 * which is the defect this replaces.
 */
const LOOP_PUSH_DEADLINE_MS = 90_000;

/**
 * THE REFERENCE OF THE RUN BEING READ, WHICH IS NOT ALWAYS THIS PAGE'S MEMO.
 *
 * `MEMO` is minted at page load from the current minute. Comparing a read-back
 * against it works for exactly one case -- a fresh send, read in the same page
 * load -- and silently fails for every other: a restored run, or a read of the
 * app's own payment, whose reference is whatever was typed on the Request
 * screen. The tree carried `splice.lfdecentralizedtrust.org/reason` in three
 * positions and `carriesReference` was false, because the value it carried was
 * the app's reference and the page was holding a memo minted seconds earlier.
 *
 * So the reference travels with the run rather than being read off the module.
 */
let lastReference: string = MEMO;

/** The transfer to ask about, set once one exists. Walley reads for a transfer it did not send. */
let lastUpdateId: string | null = null;
let lastParty: string | null = null;

/**
 * THE LAST COMPLETED RUN SURVIVES A RELOAD.
 *
 * WHAT WENT WRONG: a successful run's result was lost on refresh. The copy
 * button and both read-back buttons only exist after a transfer completes, and
 * a fresh page knew nothing about the last one -- so a reload silently discarded
 * the fixture, which is the entire deliverable. A page that forgets the thing it
 * exists to produce has a defect, not a limitation.
 *
 * `localStorage`, not `sessionStorage`: a capture is worth keeping across a
 * browser restart, and the failure that prompted this was a refresh rather than
 * a tab close. Every access is wrapped, because storage throws rather than
 * returning null in a private window or with site data blocked, and a page that
 * cannot remember must still work.
 *
 * A RESTORED RUN MUST NEVER READ AS A FRESH ONE. The banner names the memo and
 * the time, and the panel is re-rendered from the stored fixture rather than
 * from anything live, so what is on screen is exactly what was captured.
 */
const STORE_KEY = 'payvol:wallet-memo:last-run';

interface StoredRun {
  savedAt: string;
  memo: string;
  wallet: string;
  updateId: string | null;
  recipient: string | null;
  /** The whole fixture, verbatim. This is the thing being protected. */
  fixture: unknown;
  /** What the panel showed, so a reload restores the view and not just the data. */
  panel: unknown;
}

function saveRun(run: StoredRun): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(run));
  } catch {
    /* Private window, blocked site data, quota. The run is still on screen; it
       just will not survive a reload, and saying so beats pretending. */
  }
}

function loadRun(): StoredRun | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as StoredRun;
    /* A shape check, because a stored value from an older build is not a run.
       Restoring a half-shaped one would put a broken panel on screen and call
       it evidence. */
    if (typeof parsed?.memo !== 'string' || parsed.fixture === undefined) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Write whatever the page currently holds, if it holds a completed run. */
function persistCurrent(): void {
  if (fixture === null) return;
  const f = fixture as Record<string, unknown>;
  const sent = (f['sent'] ?? {}) as Record<string, unknown>;
  const returned = (f['returned'] ?? {}) as Record<string, unknown>;
  const provenance = (f['provenance'] ?? {}) as Record<string, unknown>;
  saveRun({
    savedAt: new Date().toISOString(),
    memo: String(f['memoAsked'] ?? MEMO),
    wallet: String(provenance['wallet'] ?? 'unknown'),
    updateId: typeof returned['updateId'] === 'string' ? returned['updateId'] : null,
    recipient: typeof sent['recipient'] === 'string' ? sent['recipient'] : null,
    fixture,
    panel: lastPanel,
  });
}

/** Put a stored run back on screen, buttons and all, clearly marked as restored. */
function restoreRun(run: StoredRun, source: 'stored' | 'seeded' = 'stored'): void {
  fixture = run.fixture;
  lastUpdateId = run.updateId;
  lastParty = run.recipient;
  /* The restored run's OWN reference, not this page load's memo. */
  lastReference = run.memo;

  /* The seeded run now carries a real skeleton, so the controls are offered:
     what they hand out is an artifact whose provenance states exactly which
     parts this page observed and which it did not. */
  const hasFixture = run.fixture !== null && run.fixture !== undefined;
  el('copy').hidden = !hasFixture;
  el('download').hidden = !hasFixture;
  el('recv').hidden = run.recipient === null;
  el('discover').hidden = run.recipient === null;
  el('walley').hidden = run.updateId === null;

  const banner = el('restored');
  banner.hidden = false;
  banner.textContent =
    (source === 'seeded'
      ? 'Showing a SEEDED run \u2014 the app\u2019s own payment, which this page did not make. '
      : 'Showing a RESTORED run, not a fresh one. ') +
    `Reference ${run.memo}, sent with ${run.wallet} ` +
    `at ${new Date(run.savedAt).toLocaleString()}. ` +
    /* "Intact" claimed a complete capture, which a seeded run is not: it has a
       skeleton with read-backs to fill, and the transfer itself was never
       observed here. Each case now says what it actually has. */
    (source === 'seeded'
      ? 'Its record carries the update id and the read-backs this page makes of it, not the ' +
        'transfer itself. '
      : hasFixture
        ? 'Its capture is complete and the buttons below act on it. '
        : 'It carries no capture \u2014 the read-back buttons still act on its update id. ') +
    'Press Send to start a new run.';

  /* Re-rendered from what was stored, so the panel is the capture rather than a
     reconstruction of it. */
  say(run.panel);
  /*
   * THE ROWS DESCRIBE THE NEXT SEND, NOT THE RESTORED RUN.
   *
   * `v-memo` was being overwritten with the restored run's reference while
   * `v-amount` and `v-instrument` kept showing what pressing Send would use --
   * so the panel read INV-ANIL-001 at 0.1 Amulet, which is neither run. The
   * restored run's own details are in the banner and the panel below it, which
   * is where they belong; these rows answer "what happens if I press Send".
   */
  if (run.recipient !== null) {
    el('v-to').textContent = run.recipient;
    (el('to') as HTMLInputElement).value = run.recipient;
  }
}

/** The assembled capture, ready to copy. Null until a transfer actually goes through. */
let fixture: unknown = null;

/**
 * WHAT THIS FIXTURE IS, AND WHAT IT IS NOT.
 *
 * IS: the transfer command the wallet BUILT, observed on the wire before
 * submission, together with the `updateId` the wallet returned and both
 * corroborating sightings of the memo.
 *
 * IS NOT: the ledger's own account of what it recorded. Nothing here has been
 * read back from `/v2/updates/update-by-id`. The distinction is the whole
 * difference between "the wallet said it would write it there" and "it is
 * there", and it is stated in the fixture itself rather than left to whoever
 * reads it later -- every other capture in this repository was produced by our
 * own script against our own validator, so a reader has no reason to expect
 * this one to be different in kind unless it says so.
 *
 * The second half closes it: Loop cannot read an update back and names Console
 * and Nightly as the wallets that can.
 */
function buildFixture(
  walletId: string,
  party: string,
  intent: Record<string, unknown>,
  result: { updateId?: string; commandId?: string | null },
): Record<string, unknown> {
  return {
    provenance: {
      what: 'Where a wallet puts a single unkeyed memo string in a Canton Token Standard transfer.',
      capturedUtc: new Date().toISOString(),
      network: 'devnet',
      wallet: walletId,
      capturedBy: 'examples/wallet-memo, in a browser, against the wallet the operator connected',
      approvedBy: 'a human, in the wallet, manually — the approval is never automated',
      /* Said in the artifact, not only in the commit that adds it. */
      isNot:
        'NOT a ledger read-back. This is the command the wallet built, observed before ' +
        'submission, plus the updateId it returned. The ledger has not been asked what it ' +
        'actually recorded; see readBack below.',
      is:
        'The first evidence in this repository of a wallet’s own handling of a memo. Every ' +
        'other capture here was produced by our own script against our own validator.',
    },
    question: 'Does a wallet’s single `memo` string reach the key Payvol reads?',
    memoAsked: MEMO,
    keyPayvolReads: 'splice.lfdecentralizedtrust.org/reason',
    sent: { intent, instrument: INSTRUMENT, payerParty: party, recipient: intent['receiver'] },
    returned: { updateId: result.updateId ?? null, commandId: result.commandId ?? null },
    /* Verbatim, unfiltered, and separated the way the panel separates them. */
    observed: { http: httpWire(), messages: messageWire(200) },
    liveHoldings,
    readBack: null,
  };
}

async function run(walletId: string): Promise<void> {
  go.disabled = true;
  try {
    /* Before connecting, so the very first message is filed correctly. */
    setRunWallet(walletId);
    say(`connecting to ${walletId}...`);
    const session = await client.connect({ walletId: toWalletId(walletId) });
    const party = String(session.partyId);
    el('v-wallet').textContent = `${walletId}, party ${party}`;
    /* Shown before anything is sent, so the payee is visible rather than assumed. */
    /* Whoever was pasted. It may be the connected party, and that is a choice
       rather than the design — so the row says which case this is instead of
       asserting one. */
    el('v-to').textContent =
      recipientOrNull() === party
        ? `${party}  (this is your own party — a round trip)`
        : `${recipientOrNull() ?? 'not set'}  (a different party — a real payment)`;

    /*
     * WHAT NETWORK THE WALLET IS ACTUALLY ON, FROM THE SESSION.
     *
     * We ask for devnet. Console's adapter calls the wallet's own
     * `getActiveNetwork()` and PREFERS what the wallet reports over what we
     * asked, so `session.network` is wallet-reported for Console; Nightly's
     * adapter says in its own comment that its provider does not report one and
     * echoes ours back. So this line is evidence for Console and merely an echo
     * for Nightly, and it is labelled that way rather than presented as fact.
     */
    const reportedNetwork = String((session as { network?: unknown }).network ?? 'not reported');
    el('v-wallet').textContent =
      `${walletId}, party ${party} — network asked devnet, session says ${reportedNetwork}`;

    /*
     * WHAT THE PARTY ACTUALLY HOLDS, ASKED OF THE WALLET (ADR-0069).
     *
     * Our instrument admin comes from a fixture our own script captured on
     * 2026-08-01 through the Ledger API directly, and it is 50 hex characters
     * shorter than the one that fixture records. No wallet has ever accepted
     * it. Rather than edit it and hope, ask the connected wallet what its own
     * party holds and print the admin it reports beside ours.
     *
     * TWO CALLS, because that is what the endpoint needs: the active-contracts
     * query takes an `activeAtOffset`, which comes from ledger-end. That is the
     * shape docs/spike/probe/00-environment.mjs used against this same API, so
     * it is copied rather than guessed. `/v2/state/*` is on the route list
     * Loop's own SDK publishes.
     *
     * Failure here is PRINTED, NOT THROWN. It is a probe, not a precondition,
     * and a wallet that refuses to proxy a read is itself a finding.
     */
    liveHoldings = await askWhatItHolds(party);
    renderHoldings();

    say({ step: 'before sending', wallet: walletId, party, reportedNetwork, liveHoldings });

    const recipient = recipientOrNull();
    if (recipient === null) {
      /* Unreachable through the button, which stays disabled — but a guard that
         only exists in the UI is a guard one refactor from being gone. */
      say({
        refused: 'the recipient is not a complete party id',
        typed: (el('to') as HTMLInputElement).value,
      });
      go.disabled = false;
      return;
    }

    const intent = {
      receiver: recipient,
      amount: AMOUNT,
      instrumentId: INSTRUMENT,
      /* The ONLY map shape all three accept. Anything else is refused by
         contract, which is why this experiment exists. */
      meta: { memo: MEMO },
      executeBefore: new Date(Date.now() + 3600_000).toISOString(),
    };
    el('v-settle').textContent = SETTLEMENT_PATHS;
    say({
      approveInYourWallet: true,
      wallet: walletId,
      party,
      sending: intent,
      expect: SETTLEMENT_PATHS,
    });

    const result = await client.requestTransfer(intent);

    /*
     * THE FIXTURE IS ASSEMBLED HERE, NOT RETYPED LATER.
     *
     * The last defect in this file was a party id retyped by eye with five
     * characters dropped out of the middle, which nothing caught for eleven
     * days (ADR-0071). This capture is the first evidence in the repository of
     * where a wallet puts a memo, and it is not going to be transcribed by a
     * human or by me. The page emits the whole fixture, provenance included,
     * and the button below copies it.
     */
    fixture = buildFixture(walletId, party, intent, result);
    el('copy').hidden = false;
    el('download').hidden = false;
    el('v-settle').textContent = describeSettlement(result as unknown as Record<string, unknown>);
    el('recv').hidden = false;
    el('discover').hidden = false;

    say({
      SENT: true,
      wallet: walletId,
      memoAsked: MEMO,
      updateId: result.updateId,
      commandId: result.commandId ?? null,
      payerParty: party,
      recipient: intent.receiver,
      fixtureReady: 'press "copy fixture JSON" and paste it into the file named in the panel',
      readBack: 'attempting through the wallet, below...',
    });
    /* Saved the moment there is something to lose, BEFORE the read-backs run.
       A read-back that hangs must not be able to cost us the capture. */
    persistCurrent();
    /*
     * EVERY PATH THAT COULD ANSWER, ASKED IN TURN.
     *
     * The wallet that sent it gets asked first, on its own ledgerApi. Loop will
     * refuse -- it proxies no updates route -- and its socket push has already
     * been captured by then, so the refusal costs nothing and is recorded as
     * the evidence that the route is absent rather than untried.
     *
     * Then Walley, which is a SEPARATE wallet doing a read for a transfer it
     * did not send. That is legitimate and is the point: an updateId is a
     * ledger fact, and any party to it can ask. It needs its own connect, so it
     * is offered as a button rather than run unasked -- a second popup nobody
     * pressed for would be the selection-is-authorisation defect again.
     */
    /* Correlated against what the transfer actually returned, so a fee push
       cannot be mistaken for ours (ADR-0075). Gated on a socket having existed,
       not on the wallet's name, so a run without one never waits for a push
       that cannot come. */
    if (loopSocketSeen) {
      await correlateLoopPush(result.updateId, result.commandId ?? null);
    }
    await readBackThroughWallet(walletId, result.updateId, party, MEMO);
    lastUpdateId = result.updateId;
    lastParty = party;
    lastReference = MEMO;
    el('walley').hidden = false;
  } catch (error) {
    /*
     * A REFUSAL IS THE RESULT, NOT A FAILED RUN, AND THE MESSAGE IS NOT ENOUGH.
     *
     * `error.message` gave "Unknown error in requestTransfer" for Console and
     * "Failed to prepare transfer" for Loop: an adapter fallback and an API
     * summary, neither of which is what the wallet said. So the whole error is
     * serialised, cause chain and own properties included, and every HTTP call
     * and postMessage of the attempt is printed beside it. Nothing is
     * interpreted here; the panel shows what was there.
     */
    say({
      SENT: false,
      wallet: walletId,
      memoAsked: MEMO,
      messageOnly: error instanceof Error ? error.message : String(error),
      liveHoldings,
      serverAnswer: serverAnswer(error),
      rawError: describe(error),
      transportCounts: wireSummary(),
      /* HTTP FIRST AND ON ITS OWN. The run that produced the 422 printed three
         HTTP calls underneath 75 postMessages from unrelated extensions, which
         is the same outcome as losing them. */
      transportHttp: httpWire(),
      transportMessages: messageWire(),
      note:
        'Copy this whole panel. serverAnswer is the server\u2019s own objection and comes first; ' +
        'transportHttp is every HTTP call and is short. transportMessages is only the connected ' +
        'wallet\u2019s own channel \u2014 transportCounts says how much was somebody else\u2019s extension.',
    });
    go.disabled = false;
  }
}

/**
 * READ THE UPDATE BACK THROUGH THE WALLET, BECAUSE OUR VALIDATOR IS NOT REACHABLE.
 *
 * The read-back was going to use `examples/static-devnet/.env`, which exists on
 * neither machine, so that path is closed. The wallet's own `ledgerApi` proxy is
 * the remaining route, and whether it works is NOT knowable from the packages:
 *
 *  - Console and Nightly forward ANY resource, but only if the extension
 *    actually exposes `ledgerApi` or `request`. Whether a given build does is an
 *    empirical question, which is what this call asks.
 *  - Loop cannot. Its `ledgerApi` carries a fixed route list of `/v2/state/acs`,
 *    `/v2/state/active-contracts` and `/v2/commands/submit*`, with no updates
 *    endpoint at all, so it will refuse and say so.
 *
 * IF THIS REFUSES, THAT IS A WORSE ANSWER THAN A REFUSED TRANSFER, and it is
 * printed rather than swallowed: it means we can watch a transfer succeed and
 * still not see where the memo landed.
 *
 * `update-by-id` and not the active contract set, for the reason `observe.ts`
 * records: accepting consumes the `TransferInstruction`, and what the payee is
 * left holding carries no metadata.
 */
async function readBackThroughWallet(
  walletId: string,
  updateId: string,
  party: string,
  memo: string,
): Promise<void> {
  const base = {
    SENT: true,
    wallet: walletId,
    memoAsked: memo,
    updateId,
    party,
  };
  try {
    const result = await client.ledgerApi({
      requestMethod: 'POST',
      resource: '/v2/updates/update-by-id',
      body: {
        updateId,
        updateFormat: {
          includeTransactions: {
            eventFormat: { filtersByParty: { [party]: {} }, verbose: true },
            transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA',
          },
        },
      },
    });
    let parsed: unknown = result.response;
    try {
      parsed = JSON.parse(result.response);
    } catch {
      /* not JSON: the text is the evidence */
    }
    const metadataFound = metadataEntries(parsed);
    recordReadBack(`${walletId}/ledger-api`, {
      wallet: walletId,
      channel: 'PartyLayer client.ledgerApi \u2192 /v2/updates/update-by-id',
      what: 'The ledger\u2019s own account, asked of the wallet that sent the transfer.',
      askedAt: new Date().toISOString(),
      ok: true,
      metadataFound,
      payload: parsed,
    });
    /* THE FIXTURE STOPS BEING AN INTENT AND BECOMES A RECORD. Only here can it
       claim the ledger's own account, so only here is `readBack` filled in. */
    if (fixture && typeof fixture === 'object') {
      (fixture as Record<string, unknown>)['readBack'] = {
        askedOf: walletId,
        resource: '/v2/updates/update-by-id',
        updateId,
        metadataFound,
        update: parsed,
      };
      ((fixture as Record<string, unknown>)['provenance'] as Record<string, unknown>)['isNot'] =
        'The command was observed before submission AND read back from the ledger by update id; ' +
        'both are recorded, in `sent` and `readBack` respectively.';
    }
    say({
      ...base,
      READ_BACK: true,
      metadataFound,
      update: parsed,
      note: 'Copy this whole panel, then press "copy fixture JSON" — it now carries the read-back too.',
    });
  } catch (error) {
    /* Loop lands here by construction: no updates route exists in its SDK at
       all. Recorded as an answer, not a gap. */
    recordReadBack(`${walletId}/ledger-api`, {
      wallet: walletId,
      channel: 'PartyLayer client.ledgerApi \u2192 /v2/updates/update-by-id',
      what: 'Asked of the sending wallet. A refusal here means the wallet proxies no such route.',
      askedAt: new Date().toISOString(),
      ok: false,
      failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
    });
    say({
      ...base,
      READ_BACK: false,
      messageOnly: error instanceof Error ? error.message : String(error),
      liveHoldings,
      serverAnswer: serverAnswer(error),
      rawError: describe(error),
      transportCounts: wireSummary(),
      /* HTTP FIRST AND ON ITS OWN. The run that produced the 422 printed three
         HTTP calls underneath 75 postMessages from unrelated extensions, which
         is the same outcome as losing them. */
      transportHttp: httpWire(),
      transportMessages: messageWire(),
      note:
        'The transfer went through and we cannot see where the memo landed. That is a worse ' +
        'answer than a refusal, not a smaller one: report it as it stands. If this was Loop, ' +
        'it is expected — Loop proxies no updates route — and the run should be repeated on ' +
        'Console or Nightly, which Loop itself names as the wallets that can.',
    });
  }
}

/**
 * Every Canton party id the wallet's own view reports, with its length.
 *
 * An Amulet contract does not carry an `instrument` object at all -- it carries
 * `dso`, `owner` and `amount` -- so an instrument-shaped walker alone can come
 * back empty from a perfectly good answer. The DSO party on a holding IS the
 * admin we are comparing against, so every `name::hex` string is collected and
 * its length printed beside it, since length is the whole question.
 */
function partiesIn(node: unknown): string[] {
  const found = new Set<string>();
  const walk = (n: unknown): void => {
    if (typeof n === 'string') {
      if (/^[A-Za-z0-9_-]+::[0-9a-f]{8,}$/.test(n)) {
        found.add(`${n}  (${n.split('::')[1]?.length ?? 0} hex)`);
      }
      return;
    }
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n && typeof n === 'object') Object.values(n as Record<string, unknown>).forEach(walk);
  };
  walk(node);
  return [...found];
}

/**
 * Every instrument admin and id the wallet's own view reports, verbatim.
 *
 * This is what settled it. Loop reported the DSO party at its full 68-character
 * fingerprint in the very panel that carried the refusal, so the comparison the
 * probe exists to make was answered in one press: ours was a prefix of theirs.
 * Nothing here interprets; it prints what the wallet says.
 */
function instrumentsIn(node: unknown): string[] {
  const found = new Set<string>();
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) {
      n.forEach(walk);
      return;
    }
    if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      const admin = o['admin'] ?? o['instrument_admin'];
      const id = o['id'] ?? o['instrument_id'];
      if (typeof admin === 'string' && typeof id === 'string') found.add(`${admin}/${id}`);
      for (const v of Object.values(o)) walk(v);
    }
  };
  walk(node);
  return [...found];
}

/**
 * The `/reason` values in an extracted metadata map, and whether ours is among them.
 *
 * SEPARATED OUT SO IT CAN BE PINNED. This comparison was wrong on its first real
 * tree: it tested against the module's `MEMO`, minted at page load, while the
 * tree carried the reference of the payment being read. The tree had
 * `splice.lfdecentralizedtrust.org/reason` in three positions and the verdict
 * was `false`.
 *
 * It returns the values as well as the verdict, because a bare `false` cannot
 * distinguish "no reference in this view" from "a different reference", and
 * those are opposite findings.
 */
export function referencesIn(metadataFound: Record<string, string>): string[] {
  return Object.entries(metadataFound)
    .filter(([key]) => key.endsWith('splice.lfdecentralizedtrust.org/reason'))
    .map(([, value]) => value);
}

/** Every string under any key that looks like a metadata map. Nothing is interpreted. */
function metadataEntries(node: unknown, path: string[] = []): Record<string, string> {
  const found: Record<string, string> = {};
  const walk = (n: unknown, p: string[]): void => {
    if (Array.isArray(n)) {
      n.forEach((v, i) => walk(v, [...p, String(i)]));
      return;
    }
    if (n && typeof n === 'object') {
      for (const [k, v] of Object.entries(n as Record<string, unknown>)) {
        if ((k === 'values' || k === 'meta' || k === 'metadata') && v && typeof v === 'object') {
          for (const [mk, mv] of Object.entries(v as Record<string, unknown>)) {
            if (typeof mv === 'string') found[[...p, k, mk].join('.')] = mv;
          }
        }
        walk(v, [...p, k]);
      }
    }
  };
  walk(node, path);
  return found;
}

/**
 * THE RECEIVING SIDE'S READ -- WHICH IS THE MATCH SCREEN'S ACTUAL JOB.
 *
 * Everything so far has looked at the transfer from the payer's side. The
 * question a payee actually asks is different and is the one Payvol exists to
 * answer: **did money arrive, and does it carry the reference I am waiting
 * for?** Running it here tests Match's premise against a real transfer rather
 * than a fixture.
 *
 * It goes through Walley's proxy because that is what is reachable.
 * `/v2/updates/update-by-id` is refused there with 403 PERMISSION_DENIED --
 * policy, not breakage -- but **`/v2/state/active-contracts` is permitted**, and
 * it is the endpoint Walley's own documentation uses as its example. So the
 * payee-side read is a holdings read, which is exactly what an observer without
 * update-history access is left with.
 *
 * WHAT IT CAN AND CANNOT SHOW, said plainly because the difference is the whole
 * finding. A holding proves value arrived. Whether the reference is on it
 * depends on the settlement path:
 *
 *   - Settled immediately: the payee holds an `Amulet`, and an Amulet carries
 *     `dso`, `owner` and `amount`. **It does not carry the memo.** The reference
 *     lives in the update history and in the standard's event log, neither of
 *     which this route reaches.
 *   - Landed as an offer: the payee holds an `AmuletTransferInstruction`, whose
 *     `meta.values` DOES carry the reference -- our own 2026-08-01 capture read
 *     it off exactly that contract before accepting.
 *
 * So a null result here is not a failure; it is the shape of what a
 * holdings-only observer can see, and saying so is more useful than an empty
 * panel.
 */
/**
 * THE DIRECT LEDGER READ, PER CIP-0103, BYPASSING THE PROXY.
 *
 * WHY THIS IS NOT THE SAME REQUEST AS THE ONE THAT WAS REFUSED. The 403
 * PERMISSION_DENIED we recorded was Walley's own `/v1/proxy` answering for
 * `/v2/updates/update-by-id` -- a wallet deciding what it will forward. CIP-0103
 * describes a different arrangement: a dApp holding a server-side provider's
 * endpoint and token reads **directly against the Ledger API**, not through the
 * wallet. Walley's `ConnectResult` carries exactly the two things that needs --
 * `apiBaseUrl` and a short-lived `accessToken` -- and its own type comments call
 * the token a "Bearer token for `ledgerApi` calls".
 *
 * So this asks the ledger endpoint itself with that bearer, rather than asking
 * Walley to ask it. If it answers, it is **the independent ledger read this
 * repository has never had**: every ledger-side value we hold today came
 * through a wallet's own account of it. If it refuses, that is equally worth
 * recording, and it narrows the question from "can anyone read this" to "the
 * proxy and the endpoint both decline".
 *
 * THE TOKEN IS SENT TO THE HOST THE WALLET NAMED, AND NOWHERE ELSE. `apiBaseUrl`
 * comes from the wallet's connect response; it is not constructed here and not
 * defaulted. Walley's SDK applies an origin policy to this same value before it
 * attaches a bearer, and this keeps that property by using the value verbatim.
 */
async function readDirectPerCip0103(updateId: string, party: string): Promise<void> {
  const askedAt = new Date().toISOString();
  const base = {
    wallet: 'walley',
    channel: 'DIRECT to the Ledger API per CIP-0103 \u2014 apiBaseUrl + accessToken, no /v1/proxy',
    what:
      'The independent ledger read. Not the wallet\u2019s account of the update, but the ledger ' +
      'answering for it, using the endpoint and token the provider supplied.',
    askedAt,
  };
  try {
    const host = await walleyHostFor(NETWORK_ASKED);
    const provider = new WalleyAdapter({ host }).provider();
    const session = (await provider.request({ method: 'connect' })) as {
      apiBaseUrl?: string;
      accessToken?: string;
      partyId?: string;
    };

    if (!session?.apiBaseUrl || !session?.accessToken) {
      /* Said as a finding, not thrown: a provider that does not supply both is
         one CIP-0103's direct path does not apply to, which is itself the
         answer to whether this route is available. */
      recordReadBack('walley/direct-ledger', {
        ...base,
        ok: false,
        failure: {
          reason:
            'the connect response carried no apiBaseUrl and/or no accessToken, so CIP-0103\u2019s ' +
            'direct path has nothing to address or nothing to authenticate with',
          sawApiBaseUrl: session?.apiBaseUrl ?? null,
          sawAccessToken: session?.accessToken === undefined ? null : 'present, not logged',
        },
      });
      return;
    }

    const url = `${session.apiBaseUrl.replace(/\/+$/, '')}/v2/updates/update-by-id`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        /* The wallet's own short-lived token, to the host the wallet named. */
        Authorization: `Bearer ${session.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        updateId,
        updateFormat: {
          includeTransactions: {
            eventFormat: {
              filtersByParty: { [String(session.partyId ?? party)]: {} },
              verbose: true,
            },
            transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA',
          },
        },
      }),
    });

    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      /* not JSON: the text is the evidence */
    }

    if (!response.ok) {
      recordReadBack('walley/direct-ledger', {
        ...base,
        ok: false,
        failure: {
          url,
          status: response.status,
          statusText: response.statusText,
          responseBody: parsed,
          reason:
            response.status === 403
              ? 'the ledger endpoint refuses this read too, not only the proxy \u2014 so the ' +
                'boundary is the deployment\u2019s, not the wallet\u2019s alone'
              : 'the direct read did not succeed; the body is the endpoint\u2019s own words',
        },
      });
      return;
    }

    const metadataFound = metadataEntries(parsed);
    recordReadBack('walley/direct-ledger', {
      ...base,
      /* The endpoint answered. Whether this view carries the memo is separate. */
      ok: true,
      carriesReference: Object.values(metadataFound).includes(MEMO),
      correlatedOn: 'updateId, asked of the ledger directly',
      metadataFound,
      payload: { url, status: response.status, update: parsed },
    });
  } catch (error) {
    recordReadBack('walley/direct-ledger', {
      ...base,
      ok: false,
      failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
    });
  }
}

/**
 * CAN MATCH DISCOVER PAYMENTS IT DOES NOT ALREADY KNOW ABOUT?
 *
 * The read half is settled: given an updateId, the payee reads the tree through
 * its own wallet's proxy and the reference is in it (ADR-0086). That is Match's
 * data source. What is NOT settled is how Match would find an updateId it was
 * never told, which is the difference between a screen that reconciles what you
 * paste and a screen that watches your party.
 *
 * THE THREE CANDIDATES, and why each is here rather than one being assumed:
 *
 *   `/v2/updates/flats`  -- named in Walley's OWN Python passthrough example
 *     (`w.ledger.post("/v2/updates/flats", …)`), so it is the one their docs
 *     imply is carried. Flat, so it would find payments without carrying the
 *     reference; Match would still need the tree call per hit.
 *   `/v2/updates/trees`  -- the same range query in the shape that DOES carry
 *     `/reason`. If this is permitted, Match discovers and reads in one call.
 *   `/v2/state/active-contracts` at two offsets -- the fallback that needs no
 *     updates route at all: what changed between then and now. Already known
 *     to be permitted (ADR-0086), so this is the floor.
 *
 * Our own participant probe recorded what these want: "Either filter/verbose or
 * update_format is required", and a range. That shape is copied rather than
 * guessed (`docs/spike/raw/00-participant-probe.txt`).
 *
 * NOTHING IS WIRED ON THE STRENGTH OF THIS. It records what each answers and
 * that decides whether Match polls or says plainly that it does not watch.
 */
async function probeDiscovery(recipient: string): Promise<void> {
  const askedAt = new Date().toISOString();
  interface Probe {
    label: string;
    resource: string;
    body: Record<string, unknown>;
    status: 'answered' | 'refused';
    updatesReturned?: number | null;
    raw?: unknown;
    failure?: unknown;
  }
  const probes: Probe[] = [];

  try {
    const host = await walleyHostFor(NETWORK_ASKED);
    const provider = new WalleyAdapter({ host }).provider();
    const session = (await provider.request({ method: 'connect' })) as { partyId?: string };
    const asParty = String(session?.partyId ?? recipient);

    const call = async (
      requestMethod: 'GET' | 'POST',
      resource: string,
      body?: Record<string, unknown>,
    ): Promise<unknown> => {
      const result = (await provider.request({
        method: 'ledgerApi',
        params: { requestMethod, resource, ...(body ? { body: JSON.stringify(body) } : {}) },
      } as never)) as { response?: string };
      try {
        return JSON.parse(String(result?.response));
      } catch {
        return result?.response;
      }
    };

    /* The range has to end somewhere real, so it comes from the ledger. */
    let end: number | null = null;
    try {
      const le = (await call('GET', '/v2/state/ledger-end')) as { offset?: number };
      end = typeof le?.offset === 'number' ? le.offset : null;
    } catch {
      /* recorded by its absence below */
    }
    /* A window rather than the whole history: a reconciler polls a recent range,
       and asking for everything would test a different thing. */
    const begin = end === null ? 0 : Math.max(0, end - 20_000);

    const eventFormat = { filtersByParty: { [asParty]: {} }, verbose: true };
    const candidates: { label: string; resource: string; body: Record<string, unknown> }[] = [
      {
        label: 'updates/flats over a recent offset range — the route Walley’s own docs use',
        resource: '/v2/updates/flats',
        body: {
          beginExclusive: begin,
          endInclusive: end,
          updateFormat: {
            includeTransactions: { eventFormat, transactionShape: 'TRANSACTION_SHAPE_ACS_DELTA' },
          },
        },
      },
      {
        label: 'updates/trees over the same range — would discover AND carry the reference',
        resource: '/v2/updates/trees',
        body: {
          beginExclusive: begin,
          endInclusive: end,
          updateFormat: {
            includeTransactions: {
              eventFormat,
              transactionShape: 'TRANSACTION_SHAPE_LEDGER_EFFECTS',
            },
          },
        },
      },
      {
        label: 'updates/flats with the backwards-compatible filter/verbose arguments',
        resource: '/v2/updates/flats',
        body: {
          beginExclusive: begin,
          endInclusive: end,
          filter: { filtersByParty: { [asParty]: {} } },
          verbose: true,
        },
      },
    ];

    for (const candidate of candidates) {
      try {
        const raw = await call('POST', candidate.resource, candidate.body);
        probes.push({
          ...candidate,
          status: 'answered',
          updatesReturned: Array.isArray(raw) ? raw.length : null,
          raw,
        });
      } catch (error) {
        probes.push({
          ...candidate,
          status: 'refused',
          failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
        });
      }
    }

    const answered = probes.filter((p) => p.status === 'answered');
    const canPoll = answered.length > 0;
    const treeWorks = answered.some((p) => p.resource === '/v2/updates/trees');

    recordReadBack('walley/discovery-probe', {
      wallet: 'walley',
      channel: 'provider.ledgerApi → /v1/proxy, updates range queries',
      what:
        'Whether Match can FIND payments it was not told about, as opposed to reading one whose ' +
        'updateId it already has. This decides whether Match polls or says it does not watch.',
      askedAt,
      /* `ok` means the question was answered, not that discovery is possible --
         a clean refusal is a complete answer and the design follows from it. */
      ok: true,
      view: 'flat',
      payload: {
        verdict: canPoll
          ? treeWorks
            ? 'DISCOVERY WORKS, and the tree range is permitted: Match can poll and read the ' +
              'reference in one call.'
            : 'DISCOVERY WORKS on the flat range only: Match can poll to find updateIds, then ' +
              'must call update-by-id with LEDGER_EFFECTS per hit to get the reference.'
          : 'DISCOVERY IS NOT AVAILABLE through this proxy. Match takes updateIds pasted or ' +
            'scanned, and must say on screen that it does not watch the party.',
        askedAsParty: asParty,
        offsetRange: { begin, end },
        probes,
      },
    });
  } catch (error) {
    recordReadBack('walley/discovery-probe', {
      wallet: 'walley',
      channel: 'provider.ledgerApi → /v1/proxy, updates range queries',
      what: 'Whether Match can find payments it was not told about.',
      askedAt,
      ok: false,
      payload: { probesBeforeFailure: probes },
      failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
    });
  }
}
async function readRecipientSide(recipient: string, memo: string): Promise<void> {
  const askedAt = new Date().toISOString();
  /* Hoisted for the same reason as the proxy read's: a throw before the loop
     must not erase the record of what was tried, and `contractsSeen` going
     missing on the failure path is how it disappeared from a panel. */
  interface Attempt {
    label: string;
    body: Record<string, unknown>;
    contracts: number | null;
    raw?: unknown;
    failure?: unknown;
  }
  const attempts: Attempt[] = [];
  let contractsSeen = 0;
  const base = {
    wallet: 'walley',
    channel: 'provider.ledgerApi \u2192 /v1/proxy/v2/state/active-contracts (payee side)',
    what:
      'What the RECIPIENT holds after the transfer, and whether anything on it carries the ' +
      'reference. This is the Match screen\u2019s question, asked of a real transfer.',
    askedAt,
  };

  try {
    const host = await walleyHostFor(NETWORK_ASKED);
    const provider = new WalleyAdapter({ host }).provider();
    const session = (await provider.request({ method: 'connect' })) as { partyId?: string };

    const ask = async (body: Record<string, unknown>): Promise<unknown> => {
      const result = (await provider.request({
        method: 'ledgerApi',
        params: {
          requestMethod: 'POST',
          resource: '/v2/state/active-contracts',
          body: JSON.stringify(body),
        },
      } as never)) as { response?: string };
      try {
        return JSON.parse(String(result?.response));
      } catch {
        return result?.response;
      }
    };

    /*
     * THE OFFSET, WHICH THE FIRST VERSION DID NOT SEND.
     *
     * Our own spike never called this endpoint without `activeAtOffset`
     * (docs/spike/probe/00-environment.mjs:66), and Walley's REST documentation
     * lists `GET /v1/proxy/v2/state/ledger-end` as permitted -- so the offset is
     * both required by our own precedent and obtainable here. Its absence is
     * the first candidate for a read that returned nothing.
     */
    let activeAtOffset: unknown;
    let offsetFailure: unknown = null;
    try {
      const end = (await provider.request({
        method: 'ledgerApi',
        params: { requestMethod: 'GET', resource: '/v2/state/ledger-end' },
      } as never)) as { response?: string };
      activeAtOffset = (JSON.parse(String(end?.response)) as { offset?: unknown })?.offset;
    } catch (error) {
      offsetFailure = { serverAnswer: serverAnswer(error), rawError: describe(error) };
    }

    /*
     * FOUR SHAPES, EACH RECORDED, BECAUSE THE CAUSE IS NOT KNOWABLE FROM HERE.
     *
     * A read that returned zero contracts for a party whose own wallet shows the
     * holding is a PROBE DEFECT until shown otherwise, and there are at least
     * three candidates: the missing offset above; a per-party filter of `{}`,
     * which in the v2 API may mean "no templates match" rather than "all"; and
     * the proxy scoping the read to its own token's party, in which case naming
     * a party is wrong and Walley's documented example -- `filtersByParty: {}`,
     * empty -- is right.
     *
     * All four are asked and every answer kept. Guessing one and reporting its
     * result as the finding is exactly what produced the empty read.
     */
    const withOffset = activeAtOffset === undefined ? {} : { activeAtOffset };

    const shapes: { label: string; body: Record<string, unknown> }[] = [
      {
        label: "Walley's own documented example: filtersByParty empty, proxy scopes it",
        body: { filter: { filtersByParty: {} }, verbose: true, ...withOffset },
      },
      {
        label: 'the recipient named explicitly, with the offset our spike always sent',
        body: { filter: { filtersByParty: { [recipient]: {} } }, verbose: true, ...withOffset },
      },
      {
        label: 'the CONNECTED party named, in case it differs from what was pasted',
        body: {
          filter: { filtersByParty: { [String(session?.partyId ?? recipient)]: {} } },
          verbose: true,
          ...withOffset,
        },
      },
      {
        label: 'no offset at all, which is exactly what the first version sent',
        body: { filter: { filtersByParty: { [recipient]: {} } }, verbose: true },
      },
    ];

    let best: unknown = null;
    for (const shape of shapes) {
      try {
        const raw = await ask(shape.body);
        const asArray = raw as { activeContracts?: unknown[] };
        const count = Array.isArray(raw)
          ? raw.length
          : Array.isArray(asArray?.activeContracts)
            ? asArray.activeContracts.length
            : null;
        attempts.push({ ...shape, contracts: count, raw });
        if (best === null && count !== null && count > 0) best = raw;
      } catch (error) {
        attempts.push({
          ...shape,
          contracts: null,
          failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
        });
      }
    }

    const answered = best ?? attempts.find((a) => a.raw !== undefined)?.raw ?? null;
    const metadataFound = metadataEntries(answered);
    const carriesOurMemo = Object.values(metadataFound).includes(memo);
    contractsSeen = attempts.reduce((n, a) => Math.max(n, a.contracts ?? 0), 0);

    /*
     * TWO EMPTY CONDITIONS, AND THEY ARE NOT THE SAME THING.
     *
     * The first version carried ONE note, written to explain an empty
     * `metadataFound`: "a settled Amulet carries no memo". When the query
     * returned zero contracts that note printed anyway, and made a probe defect
     * read as an expected result. A note written for one empty condition must
     * never be allowed to cover another, so the diagnosis is computed from what
     * actually happened and the no-contracts case says it is a defect.
     */
    const diagnosis =
      contractsSeen === 0
        ? 'ZERO CONTRACTS from every shape tried. For a party whose own wallet shows the ' +
          'holding, this is a PROBE DEFECT and not a finding about metadata. Compare the ' +
          'attempts: if the offset-bearing shapes differ from the offset-less one, the missing ' +
          'offset was the cause; if the empty filtersByParty differs from the named one, the ' +
          'proxy scopes the read to its own token\u2019s party and naming a party is wrong.'
        : carriesOurMemo
          ? 'The reference is readable on the receiving side.'
          : `${contractsSeen} contract(s) held, and none carries the reference. This is the ` +
            'expected shape when the transfer settled immediately: a settled Amulet carries ' +
            'dso/owner/amount and no memo, so the reference lives in the update history and the ' +
            'standard\u2019s event log, which this route does not reach. On the offer path the ' +
            'instruction itself carries it.';

    recordReadBack('walley/recipient-holdings', {
      ...base,
      channel: `${base.channel} @ ${host}`,
      /* `ok` still means the payee-side question was ANSWERED with our reference
         on it, never merely that a response came back (ADR-0075). */
      /* A holdings read that ANSWERS is a successful read even when a settled
         Amulet carries no memo -- which it never does. */
      ok: contractsSeen > 0,
      carriesReference: carriesOurMemo,
      view: 'holdings',
      metadataFound,
      payload: {
        diagnosis,
        contractsSeen,
        connectedParty: session?.partyId ?? null,
        recipientAsked: recipient,
        activeAtOffset: activeAtOffset ?? null,
        offsetFailure,
        instrumentsSeen: instrumentsIn(answered),
        partiesSeen: partiesIn(answered),
        attempts,
      },
    });
  } catch (error) {
    recordReadBack('walley/recipient-holdings', {
      ...base,
      ok: false,
      view: 'holdings',
      payload: { contractsSeen, attemptsBeforeFailure: attempts },
      failure: { serverAnswer: serverAnswer(error), rawError: describe(error) },
    });
  }
}

/**
 * WHAT HAPPENS AFTER SIGNING, AND WHY IT IS THE RECIPIENT'S PROPERTY.
 *
 * `TransferFactory_Transfer` returns a `TransferInstructionResult`, and which
 * variant depends on whether the RECEIVER holds a `TransferPreapproval` --
 * nothing we send changes it:
 *
 *   PREAPPROVED RECEIVER -> it settles in the same transaction. That is what
 *   today's run did: the Loop party has `has_preapproval` true and the result
 *   was `TransferInstructionResult_Completed`. There is no offer and nothing to
 *   accept; the holding is simply there.
 *
 *   RECEIVER WITHOUT PREAPPROVAL -> it lands as an `AmuletTransferInstruction`
 *   the payee must accept. Our own devnet capture recorded exactly this on
 *   2026-08-01: `docs/spike/00-ENVIRONMENT.md` states that the demo recipient
 *   holds no `TransferPreapproval`, so "a transfer to the recipient therefore
 *   lands as a `TransferInstruction` that the payee must accept -- it does not
 *   auto-settle", and `04-VISIBILITY.md` records the resulting chain as
 *   `TransferFactory_Transfer` -> `AmuletTransferInstruction` ->
 *   `TransferInstruction_Accept`.
 *
 * WE DO NOT ASSUME WHICH ONE WALLEY'S PARTY IS. The page says both are possible
 * before the press and reports which actually happened after, read out of the
 * result rather than predicted. Guessing would be the "verdict with no
 * computation behind it" defect again.
 *
 * ACCEPTING, IF IT IS AN OFFER, IS THE RECEIVING SIDE'S JOB AND NOT THIS PAGE'S.
 * The route is documented: Loop's server guide has the payee fetch the choice
 * context from the registry's
 * `/registry/transfer-instruction/v1/{id}/choice-contexts/accept`, build an
 * `ExerciseCommand` with choice `TransferInstruction_Accept`, and submit it.
 * Walley would do the same through `prepareExecute`, which takes raw Daml
 * commands. Payvol does not automate that: accepting is the payee agreeing, and
 * an app that accepts on their behalf has taken the decision away.
 */
const SETTLEMENT_PATHS =
  'If the recipient holds a TransferPreapproval this settles immediately and the holding ' +
  'appears. If it does not, this creates a TransferInstruction the recipient must accept, ' +
  'and nothing moves until they do. Which one is the recipient\u2019s property, not ours.';

/** What the result actually says happened, read rather than predicted. */
function describeSettlement(result: Record<string, unknown>): string {
  const raw = JSON.stringify(result);
  if (/TransferInstructionResult_Completed|"Completed"/.test(raw)) {
    return 'settled immediately (the recipient is preapproved)';
  }
  if (/TransferInstruction(Result_Pending)?\b/.test(raw) && /Pending|instruction/i.test(raw)) {
    return 'created a TransferInstruction — the recipient must accept it before anything moves';
  }
  /* Loop returns only { updateId, commandId } and says nothing about the
     variant, so silence here is honest rather than a third outcome. */
  return 'the wallet did not report which — check the update, and the recipient\u2019s holdings below';
}

/**
 * IS THIS A COMPLETE PARTY ID?
 *
 * The same rule `packages/payvol-conformance/src/party-ids.test.ts` enforces on
 * the repository, applied to what a human pastes: `name::fingerprint`, where a
 * fingerprint beginning `1220` is a sha2-256 multihash and therefore has 64 hex
 * digits after it, 68 in all.
 *
 * IT IS CHECKED BEFORE SENDING, NOT AFTER FAILING. The last truncated party id
 * cost four runs and produced "insufficient balance" on a party holding 30 CC
 * (ADR-0071), because a short id is not rejected -- it names a party that does
 * not exist, and the failure surfaces somewhere else entirely.
 */
function partyIdProblem(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return 'nothing pasted yet';
  const parts = trimmed.split('::');
  if (parts.length !== 2) return 'a party id is a name, then "::", then a fingerprint';
  const [name, fingerprint] = parts as [string, string];
  if (name.length === 0) return 'the part before "::" is empty';
  if (!/^[0-9a-f]+$/.test(fingerprint)) return 'the fingerprint must be lower-case hex';
  if (fingerprint.length !== 68) {
    return `the fingerprint is ${fingerprint.length} hex characters; a complete one is 68${
      fingerprint.startsWith('1220')
        ? ' (it starts 1220, which declares sha2-256 over 32 bytes = 64 more digits)'
        : ''
    }`;
  }
  return null;
}

/** The recipient as typed, or null while it is not yet a complete party id. */
function recipientOrNull(): string | null {
  const value = (el('to') as HTMLInputElement).value.trim();
  return partyIdProblem(value) === null ? value : null;
}

/** Ask each candidate adapter whether its wallet is actually installed. */
async function detect(): Promise<string[]> {
  const found: string[] = [];
  for (const id of CANDIDATES) {
    try {
      const adapter = client.getAdapter(toWalletId(id));
      if (!adapter) continue;
      const r = await adapter.detectInstalled();
      if (r.installed) found.push(id);
    } catch {
      /* A wallet that throws while being asked is simply not offered. */
    }
  }
  return found;
}

/*
 * COPY, NOT DOWNLOAD.
 *
 * A download would be one more file to find; the clipboard puts the capture
 * straight where it is going. The button reports what it did rather than
 * silently succeeding, because a copy that failed and a copy that worked look
 * identical otherwise.
 */
el('discover').addEventListener('click', () => {
  const recipient = recipientOrNull() ?? lastParty;
  if (recipient === null) return;
  const b = el('discover') as HTMLButtonElement;
  b.disabled = true;
  b.textContent = 'asking whether the proxy carries a range query...';
  void probeDiscovery(recipient).then(() => {
    const entry = readBacks['walley/discovery-probe'];
    const verdict = (entry?.payload as { verdict?: string } | undefined)?.verdict ?? 'no answer';
    b.textContent = verdict.startsWith('DISCOVERY WORKS')
      ? 'discovery is available — see the panel'
      : 'discovery refused — see the panel';
    b.disabled = false;
    say({ discovery: entry });
  });
});

el('recv').addEventListener('click', () => {
  const recipient = recipientOrNull();
  if (recipient === null) return;
  const b = el('recv') as HTMLButtonElement;
  b.disabled = true;
  b.textContent = 'asking Walley what the recipient holds \u2014 approve in its popup...';
  void readRecipientSide(recipient, lastReference).then(() => {
    const entry = readBacks['walley/recipient-holdings'];
    b.textContent = entry?.ok
      ? 'the reference is readable on the receiving side'
      : 'holdings read \u2014 see the panel for what was and was not on them';
    b.disabled = false;
    say({ recipientSide: entry });
  });
});

el('walley').addEventListener('click', () => {
  if (lastUpdateId === null || lastParty === null) return;
  const b = el('walley') as HTMLButtonElement;
  b.disabled = true;
  b.textContent = 'asking Walley — approve the connection in its popup...';
  void readBackThroughWalley(lastUpdateId, lastParty, lastReference)
    .then(() => readDirectPerCip0103(lastUpdateId as string, lastParty as string))
    .then(() => {
      const entry = readBacks['walley/direct-ledger'] ?? readBacks['walley/ledger-proxy'];
      b.textContent = entry?.ok
        ? 'Walley answered — the fixture now carries the ledger tree'
        : 'Walley refused — its answer is recorded in the fixture';
      b.disabled = false;
      say({ walleyReadBack: entry, allReadBacks: Object.keys(readBacks) });
    });
});

/*
 * DOWNLOAD, BECAUSE THE CLIPBOARD HAS LOST THIS TWICE.
 *
 * The copy button puts the fixture on the clipboard, and the clipboard is a
 * single slot that the next copy overwrites. Twice now a completed capture --
 * the strongest evidence in this repository -- has been gone by the time anyone
 * went to paste it. A file does not have that property.
 *
 * It writes `wallet-memo-devnet.json`, the exact name and shape the fixtures
 * directory expects, so landing it is a move rather than an edit.
 */
el('download').addEventListener('click', () => {
  if (fixture === null) return;
  const blob = new Blob([JSON.stringify(fixture, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  /* Named for the update it is about, so two captures cannot overwrite each
     other in Downloads — which is how one of them was lost before. */
  const id = (fixture as { returned?: { updateId?: string } })?.returned?.updateId;
  a.download = id
    ? `wallet-memo-devnet-${String(id).slice(0, 12)}.json`
    : 'wallet-memo-devnet.json';
  a.click();
  URL.revokeObjectURL(url);
  el('download').textContent = `saved ${a.download} to your downloads`;
});

el('copy').addEventListener('click', () => {
  if (fixture === null) return;
  const text = JSON.stringify(fixture, null, 2);
  void navigator.clipboard.writeText(text).then(
    () => {
      el('copy').textContent =
        `copied ${text.length} bytes — paste into packages/payvol-conformance/fixtures/wallet-memo-devnet.json`;
    },
    () => {
      /* Clipboard permission is not guaranteed. The panel still has it. */
      el('copy').textContent = 'clipboard refused — the JSON is in the panel above, under fixture';
      say(fixture);
    },
  );
});

/*
 * RESTORE BEFORE DETECTING, so a reload shows the last run immediately rather
 * than after the wallet probe finishes. The two are independent: a stored
 * capture is worth showing whether or not a wallet is installed right now.
 */
/**
 * THE APP'S OWN PAYMENT, SO THE NEXT READ IS OF THAT ONE.
 *
 * The experiment page has read back its own transfers all along. The payment
 * that matters now is the one the APP made -- Request to Pay to Loop, 0.01
 * Amulet at 09:02:22 on 2026-09-05 -- because that is the first payment Payvol
 * itself produced and the one Match will have to reconcile.
 *
 * It is seeded only when nothing else is stored, so it never displaces a real
 * run, and it is marked as seeded rather than captured: it carries no fixture,
 * because this page did not make it and inventing one would be manufacturing
 * evidence. What it does carry is the updateId, the recipient and the reference,
 * which is all the read-back buttons need.
 */
const APP_FIRST_PAYMENT: StoredRun = {
  savedAt: '2026-09-05T09:02:22.000Z',
  memo: 'INV-ANIL-001',
  wallet: 'loop',
  updateId: '1220e65dfbedd0a6666cd0709e9bfd741d9f1fdac4c0d65c8d36fc7e3271de6e510f',
  recipient: 'walley-anil::1220c054793a22f7fea2cdda635e3aa13391d429932d62f53d8d824d28dc7107ea87',
  /*
   * A REAL FIXTURE SKELETON, NOT `null`.
   *
   * It was `null`, on the reasoning that this page did not capture the transfer
   * and should not pretend otherwise. That reasoning is right about the
   * TRANSFER and wrong about the run: `persistCurrent()` and the download
   * button both return early on a null fixture, so pressing the read-backs on
   * this run would have recorded four channels into memory and produced
   * NOTHING to download and nothing that survived a reload. The evidence would
   * have been gathered and then dropped, which is the defect ADR-0081 exists to
   * prevent, one level along.
   *
   * So the skeleton is real and its provenance is explicit about the split: the
   * PAYMENT was made by the app and is not this page's to claim, while the
   * READ-BACKS are this page's own captures and are exactly what makes the
   * artifact worth having. `sent` carries what the app sent, as reported, and
   * says so rather than presenting it as observed here.
   */
  fixture: {
    provenance: {
      what: 'Where the reference is readable for a payment the APP made, read back by this page.',
      capturedUtc: null,
      network: 'devnet',
      wallet: 'loop',
      capturedBy:
        'The PAYMENT was made by the Payvol app\u2019s own Pay screen on 2026-09-05 at 09:02:22, ' +
        'not by this page. The READ-BACKS below are this page\u2019s own captures of it.',
      approvedBy: 'a human, in the wallet, manually \u2014 the approval is never automated',
      isNot:
        'NOT a capture of the transfer itself. This page did not observe the command being built ' +
        'or submitted; `sent` records what the app reported sending. What IS captured here is ' +
        'every read-back channel and its answer.',
      is: 'A payee-side read of a payment Payvol itself made.',
    },
    question: 'Can the payee read the reference back for a payment the app made?',
    memoAsked: 'INV-ANIL-001',
    keyPayvolReads: 'splice.lfdecentralizedtrust.org/reason',
    sent: {
      reportedByTheApp: true,
      amount: '0.0100000000',
      instrument: INSTRUMENT,
      recipient:
        'walley-anil::1220c054793a22f7fea2cdda635e3aa13391d429932d62f53d8d824d28dc7107ea87',
      at: '2026-09-05T09:02:22Z',
    },
    returned: {
      updateId: '1220e65dfbedd0a6666cd0709e9bfd741d9f1fdac4c0d65c8d36fc7e3271de6e510f',
      commandId: null,
    },
    observed: null,
    liveHoldings: null,
    readBack: null,
  },
  panel: {
    SEEDED: true,
    what: 'The app\u2019s own first payment, made from the Pay screen rather than this page.',
    amount: '0.0100000000 Amulet',
    at: '2026-09-05T09:02:22Z',
    updateId: '1220e65dfbedd0a6666cd0709e9bfd741d9f1fdac4c0d65c8d36fc7e3271de6e510f',
    reference: 'INV-ANIL-001',
    recipient: 'walley-anil::1220c054\u2026',
    note:
      'This record carries the update id and whatever read-backs you run against it; the transfer ' +
      'itself was made by the app and not observed here. Press the Walley buttons \u2014 ' +
      'walley-anil is the recipient, so it is entitled to see it.',
  },
};

/**
 * WHICH RUN WINS, AND WHY IT IS NOT SIMPLY THE SEED.
 *
 * The seed was added with `loadRun() ?? APP_FIRST_PAYMENT`, so anything already
 * in `localStorage` won -- and something was: the experiment's own 08:29 run.
 * The page kept showing `122006ea...` and the seed never appeared.
 *
 * "Seed always wins" is the wrong repair, because it would discard a real
 * capture on every reload and undo the persistence this page needs. Nor does
 * "newest `savedAt` wins" work: `savedAt` is when a run was persisted, not when
 * its payment happened, and the experiment run was re-persisted at 11:45 -- long
 * after the 09:02 payment the seed describes.
 *
 * So the rule is stated in terms of the only thing that actually distinguishes
 * them: **a stored run wins only if it was captured after the seed was
 * introduced.** Anything from before is superseded by definition, and any run
 * captured from here on is a genuine new result and keeps precedence. The
 * constant is a fact about this file's history, so it lives next to the seed it
 * qualifies.
 */
const SEED_INTRODUCED = Date.parse('2026-09-05T12:00:00Z');

function chooseRun(): { run: StoredRun; source: 'stored' | 'seeded' } {
  const stored = loadRun();
  if (stored === null) return { run: APP_FIRST_PAYMENT, source: 'seeded' };
  const savedAt = Date.parse(stored.savedAt);
  if (Number.isNaN(savedAt) || savedAt < SEED_INTRODUCED) {
    return { run: APP_FIRST_PAYMENT, source: 'seeded' };
  }
  return { run: stored, source: 'stored' };
}

const chosen = chooseRun();
const previous = chosen.run;
if (previous !== null) restoreRun(previous, chosen.source);

/**
 * Whether a restored run is on screen.
 *
 * The wallet probe finishes AFTER the restore and ends by announcing it is
 * ready, which overwrote the restored panel with a one-line status — the
 * capture was intact in storage and invisible on screen, which is the same
 * outcome as losing it for anyone reading the page. Status lines now defer to
 * a restored run instead of talking over it.
 */
const showingRestored = previous !== null;

/** Say it only if there is nothing more important already on screen. */
const sayUnlessRestored = (message: string): void => {
  if (showingRestored) return;
  say(message);
};

void (async () => {
  const found = await detect();

  if (found.length === 0) {
    /* Loop needs no extension, so it is always offerable even when nothing is
       detected; it just cannot read the update back afterwards. */
    el('v-wallet').textContent = 'none detected';
    go.textContent = 'Connect 5N Loop and send';
    const gate = (): void => {
      const problem = partyIdProblem((el('to') as HTMLInputElement).value);
      go.disabled = problem !== null;
      el('to-note').textContent =
        problem === null ? 'Complete party id. This is who gets paid.' : `Not ready: ${problem}.`;
    };
    gate();
    el('to').addEventListener('input', gate);
    go.addEventListener('click', () => void run('loop'));
    sayUnlessRestored(
      'No extension detected. 5N Loop pairs by QR and needs none; press to try it.',
    );
    return;
  }

  /*
   * SELECTING A WALLET IS NOT AUTHORISING A TRANSFER.
   *
   * The alternates used to call `run(other)` directly, so pressing "use loop
   * instead" sent the transfer immediately -- while the main button still read
   * "Send with console". An action was taken without the press that was meant
   * to authorise it, on a page whose entire premise is that the approval stays
   * the human's. That the wallet then refused is luck, not design.
   *
   * So the alternates only CHOOSE. `chosen` holds the selection, the main
   * button always says which wallet it will use, and `go` is the only control
   * that sends anything.
   */
  let chosen = found[0] as string;
  const showChoice = (): void => {
    const problem = partyIdProblem((el('to') as HTMLInputElement).value);
    /* The control says which of the two things is missing, rather than sitting
       disabled and silent. */
    go.disabled = problem !== null;
    go.textContent = problem === null ? `Send with ${chosen}` : `Paste a recipient first`;
    el('to-note').textContent =
      problem === null ? 'Complete party id. This is who gets paid.' : `Not ready: ${problem}.`;
    /* Said before the press, because after it the answer is already half-missing. */
    const readback = CAN_BE_ASKED_FOR_UPDATES[chosen]
      ? 'can be asked to read the update back'
      : 'CANNOT read an update back \u2014 the ledger half will be missing';
    el('v-wallet').textContent =
      `${found.length === 1 ? chosen : `${found.join(', ')} \u2014 using ${chosen}`} (${readback})`;
  };

  showChoice();
  el('to').addEventListener('input', showChoice);
  go.addEventListener('click', () => void run(chosen));

  /* Only when there is a real choice to make is one offered. */
  for (const other of found) {
    if (other === found[0]) continue;
    const b = document.createElement('button');
    b.className = 'alt';
    b.textContent = `use ${other} instead`;
    b.addEventListener('click', () => {
      chosen = other;
      showChoice();
      say(`${other} selected. Nothing has been sent; press "Send with ${other}".`);
    });
    el('alts').appendChild(b);
  }
  sayUnlessRestored(`ready. one press sends ${AMOUNT} ${INSTRUMENT.id} carrying memo ${MEMO}`);
})();
