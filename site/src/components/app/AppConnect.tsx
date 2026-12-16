/**
 * The connection, and both surfaces that show it, in ONE provider.
 *
 * WHY THIS IS ONE ISLAND AND NOT TWO. The account control lives in the top bar
 * and the sign control lives in the middle of the Pay screen, which are two
 * places in the DOM. Two Astro islands would be two React roots, two
 * `PartyLayerKit` providers and therefore two clients and two sessions, which
 * is the defect that shipped last time wearing better clothes.
 *
 * So there is one root, mounted once by the shell, and it PORTALS each surface
 * to a placeholder. Both then read `useAccount()` from the same provider. There
 * is no store of ours holding a connection any more, and no way for the bar and
 * the control to hold different answers, because they read one hook.
 *
 * CONSOLE IS PASSED EXPLICITLY, and the reason is the same as before the kit:
 * Console's registry entry is `transport: 'announce'`, so with no registered
 * adapter it arrives through `GenericAnnounceAdapter`, which carries no
 * `requestTransfer`. An application on that path finds Console WITHOUT the
 * method and concludes, wrongly, that Console cannot pay. Measured: with the
 * adapter passed, the announce path skips it and the list holds one Console
 * carrying the method.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useMemo } from 'react';

import MatchLive from './MatchLive.tsx';
import { resolveWalletTransport, walletTransport } from '../../lib/app/transports';
import { classifySettlement, settlementCopy, type Settlement } from '../../lib/app/settlement';
import { readUpdateById } from '../../lib/app/read-source';
import { knownReferences } from '../../lib/app/known-references';
import {
  PartyLayerKit,
  ConnectButton,
  createLocalStorage,
  useAccount,
  usePartyLayerContext,
} from '@partylayer/react';
import { getBuiltinAdapters } from '@partylayer/sdk';
import { toCAIP2Network } from '@partylayer/core';
import { ConsoleAdapter } from '@partylayer/adapter-console';
import { cauriAdapterFactory } from '@lithiumdigital/cauri-dapp-sdk';
import { WalleyAdapter } from '@k2flabs/walley-dapp-sdk';
import { createOneSwapProviderAdapter } from '@oneswap/wallet-cip0103-adapter';
import { themeFor, type AppTheme } from '../../lib/app/theme';
import { currentRequest, subscribeRequest } from '../../lib/app/intent-store';
import { walletFailureReason, payControl, transferArgs } from '../../lib/app/wallet';
import { NETWORK_ASKED, EXPLAIN_SILENCE_AFTER_MS } from '../../lib/app/partylayer';
import { initRecommendedWallet } from '../../lib/app/recommended-wallet';

/*
 * THE THREE WALLETS THE REGISTRY OFFERS THAT NO ADAPTER REACHED (ADR-0059).
 *
 * The registry at `/v1/stable/registry.json` lists ten wallets. Five rendered.
 * The discriminator is `adapter.transport`, and it sorts them into four kinds:
 *
 *   built-in           loop, cantor8, nightly   getBuiltinAdapters()
 *   announce           console, send            surfaced with no registration
 *   discovery-adapter  cauri, walley, oneswap   need the WALLET'S OWN package
 *   requiresConfig     bron, walletconnect      need credentials we do not hold
 *
 * A `discovery-adapter` entry names a package the wallet publishes itself, and
 * the SDK bridges it through `GenericDiscoveryAdapter` when it is handed an
 * `OfficialAdapterFactory`. Nothing surfaces it automatically, which is why
 * three wallets the registry offers were missing from a list that looked
 * complete. Verified against PartyLayer's own site, whose bundle carries the
 * same three registrations by the same mechanism.
 *
 * NO HOST IS HARD-CODED. `create` receives the host the SDK resolved from the
 * registry entry's `networkHosts[network]`, so the wallet's own URL comes from
 * the registry rather than from us, and follows it when it changes.
 */
const WALLEY = {
  providerId: 'walley',
  create: (host: string) => new WalleyAdapter({ host }),
};

const ONESWAP = {
  providerId: 'oneswap',
  /* OneSwap wants the CAIP-2 form, and the SDK's own converter produces it, so
     the network is named once in `partylayer.ts` and translated rather than
     written twice in two spellings. */
  create: (walletUrl: string) =>
    createOneSwapProviderAdapter({
      walletUrl,
      /* `String(...)` because `toCAIP2Network` returns the branded
         `CIP0103Network` and OneSwap's option is a plain `string`. The value is
         a CAIP-2 string either way; this is the brand being dropped at a
         boundary that does not carry it, not a conversion. */
      networkId: String(toCAIP2Network(NETWORK_ASKED)),
    }),
};

/**
 * WHAT WE SAY WHEN A CONNECT GOES SILENT (ADR-0061).
 *
 * We cannot cancel a wallet's work and this does not try to. Nightly's provider
 * exposes `connect()` with no arguments, so there is no deadline to pass and no
 * handle to abort; the adapter awaits it with no timeout of its own. Three
 * surfaces in this kit can therefore spin forever: Console's QR pane, Nightly's
 * account preparation, and any adapter whose promise never settles.
 *
 * What is wrong with that is not the waiting. It is presenting an indefinite
 * spinner as though something is still happening, when nobody on this side
 * knows whether it is. So after a bounded silence we say what is being waited
 * on, name the wallet, and say plainly that we cannot influence it.
 *
 * THE NOTICE IS OURS AND SITS BESIDE THE DIALOG, NOT INSIDE IT. The kit's
 * overlay is `z-index: 10000`; this is 10001 and portalled to `document.body`,
 * so nothing of the kit's DOM is written to or depended on beyond reading which
 * wallet is on screen.
 */
function walletBeingConnected(names: readonly string[]): string | null {
  if (typeof document === 'undefined') return null;
  const overlay = document.querySelector('.pl-overlay');
  if (!overlay) return null;

  /*
   * THE ROW THE KIT MARKS CURRENT FIRST. In the wide layout the wallet list
   * stays on screen beside the pane, and every row's icon is
   * `<img alt={wallet.name}>`, so "the first `img[alt]`" is the list's first
   * wallet, not the one being connected. The kit marks the row shown in the
   * side pane with `data-current` (`@partylayer/react@3.6.1`, `renderRow`).
   */
  const current = overlay.querySelector('.pl-row[data-current] .pl-row-name > span');
  const currentName = current?.textContent?.trim();
  if (currentName) return currentName;

  /*
   * THEN THE ICON'S `alt` OUTSIDE THE LIST, THEN THE TEXT, AND THAT ORDER IS
   * MEASURED. The selected pane renders the wallet's mark as `<img alt="Nightly">`,
   * which is present exactly when one wallet is selected. The context's `wallets`
   * was the first source and was `undefined` at this moment, so the notice said
   * "The wallet" when it had a name available three nodes away. Rows are skipped
   * for the reason above.
   */
  const alt = [...overlay.querySelectorAll('img[alt]')]
    .find((img) => img.closest('.pl-row') === null)
    ?.getAttribute('alt')
    ?.trim();
  if (alt) return alt;

  /* The list's own text names every wallet, so it is left out of the search. */
  const listText = overlay.querySelector('.pl-list')?.textContent ?? '';
  const shown = (overlay.textContent ?? '').replace(listText, '');
  /* Longest first, so "Console Wallet" is not reported as "Console". */
  return [...names].sort((a, b) => b.length - a.length).find((n) => shown.includes(n)) ?? null;
}

/** The line for the wallet, when we know something specific about its wait. */
function silenceDetail(name: string | null): string {
  if (name === 'Nightly') {
    return (
      'Nightly is preparing a Canton account inside its own extension. That work happens in ' +
      'the wallet, on Nightly\u2019s own service, and nothing here can influence it or hurry it. ' +
      'Open the Nightly window to see where it has got to, or close this and try another wallet.'
    );
  }
  const who = name ?? 'The wallet';
  return (
    `${who} has not answered for ${Math.round(EXPLAIN_SILENCE_AFTER_MS / 1000)} seconds. The wait ` +
    'is inside the wallet and we can neither influence nor cancel it. Check the wallet\u2019s own ' +
    'window, or close this and try another wallet.'
  );
}

/**
 * THE SIGNAL IS THE SPINNER, NOT THE SESSION STATE, AND THAT WAS MEASURED.
 *
 * The first cut watched `useAccount().isConnecting`, which never became true:
 * that hook reads the session store, and a connect the kit's dialog started is
 * not in the store until it succeeds. Verified with a Nightly provider whose
 * `connect()` never settles: the provider was called once, the dialog sat on
 * "Opening Nightly / Confirm the connection in your wallet" for 22 seconds, and
 * `isConnecting` stayed false throughout.
 *
 * So the condition is the one the reader is actually looking at: a PartyLayer
 * spinner running continuously, with no session behind it. That is behaviour
 * rather than copy, so it does not break when wording changes, and it covers
 * all three surfaces that can spin forever with one rule instead of three.
 */
function useSpinningSilence(): boolean {
  const [silent, setSilent] = useState(false);
  useEffect(() => {
    let since: number | null = null;
    let latched = false;
    const tick = (): void => {
      const overlay = document.querySelector('.pl-overlay');
      if (overlay === null) {
        /* The dialog closed: the wait is over, however it ended. */
        since = null;
        latched = false;
        setSilent(false);
        return;
      }
      if (latched) return;
      const spinning = [...overlay.querySelectorAll('*')].some((el) =>
        getComputedStyle(el).animationName.includes('partylayer-spin'),
      );
      if (!spinning) {
        since = null;
        return;
      }
      since ??= Date.now();
      if (Date.now() - since >= EXPLAIN_SILENCE_AFTER_MS) {
        latched = true;
        setSilent(true);
      }
    };
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return silent;
}

function SilenceNotice(): JSX.Element | null {
  const { wallets } = usePartyLayerContext();
  const { isConnected } = useAccount();
  const silent = useSpinningSilence();

  /*
   * `isConnected` rather than the session object, and the reason I first gave
   * for that was wrong (ADR-0062). The guard read `session !== null` off
   * `usePartyLayer()`, which returns the CLIENT: `session` was `undefined`, so
   * `undefined !== null` was true and the render was gated away every time. I
   * recorded that as "a non-null value is not a ready one". It was not a
   * non-null value at all. `isConnected` is still the right test, because what
   * this asks is whether a connection exists, not whether an object is present.
   */
  if (!silent || isConnected || typeof document === 'undefined') return null;

  /*
   * THIS ONCE THREW, AND THE REASON I FIRST GAVE WAS WRONG (ADR-0062).
   *
   * It read `wallets.map(...)` off `usePartyLayer()`, which returns the CLIENT,
   * not the context, so `wallets` was `undefined` and the call threw. I recorded
   * that as "an array declared non-optional is undefined before its source
   * resolves". It was not: a destructure of the wrong object yields `undefined`
   * for EVERY key, and that reads exactly like a value that is not ready yet.
   * `usePartyLayerContext()` returns the shape this code always assumed, and the
   * guard stays only because `wallets` is genuinely empty before the registry
   * answers.
   */
  const name = walletBeingConnected(wallets.map((w) => w.name));
  return createPortal(
    <div className="pva-silence" role="status" aria-live="polite">
      <span className="pva-silence-k">Still waiting</span>
      <p className="pva-silence-t">{silenceDetail(name)}</p>
    </div>,
    /*
     * INTO `.pva`, NOT `document.body`. The tokens this notice paints with are
     * declared on `.pva`, and `data-theme` lives there too, so a notice
     * portalled to the body rendered as bare unstyled text over the dimmed
     * page: no ground, no border, and no dark variant. `.pva` creates no
     * stacking context of its own, so a child at z-index 10001 still sits above
     * the kit's dialog, which is 10000 inside the header's own context.
     */
    document.querySelector('.pva') ?? document.body,
  );
}

/** Where a handover has got to. Owned here, because here is where it happens. */
type Phase = 'idle' | 'awaiting' | 'settled' | 'failed';

function PayControl(): JSX.Element {
  const account = useAccount();
  const { client, session } = usePartyLayerContext();
  const request = useSyncExternalStore(subscribeRequest, currentRequest, currentRequest);
  const [phase, setPhase] = useState<Phase>('idle');
  const [said, setSaid] = useState<string>('');
  const [updateId, setUpdateId] = useState<string | undefined>(undefined);
  const [settlement, setSettlement] = useState<Settlement | null>(null);

  /*
   * CONNECTION from `useAccount`, CAPABILITIES from the session, because that
   * is where each of them actually lives. `UseAccountReturn` carries `party`,
   * `status` and `isConnected` and no capability list; `Session` carries
   * `capabilitiesSnapshot` and `walletId`. Reading capabilities off the account
   * would have been `undefined` forever, which is the shape of the bug that
   * shipped a capability check no wallet could satisfy.
   */
  const connected = account.isConnected;
  /* No cast. `capabilitiesSnapshot` is `CapabilityKey[]` and `declares` is now
     the same union, so the comparison in `payControl` is checked by the
     compiler rather than by hope. The cast that used to be here is what let a
     capability check no wallet could satisfy survive a green build. */
  const declares = session?.capabilitiesSnapshot ?? [];
  const walletName = session?.walletId === undefined ? 'This wallet' : String(session.walletId);

  const sign = useCallback(() => {
    if (request.kind !== 'payable') return;
    const intent = request.intent;
    void (async () => {
      setPhase('awaiting');
      try {
        /* THE ONE CALL SITE, unchanged in shape by the move to the kit: an
           intent goes out and a result comes back. Nothing here builds a
           transaction, holds a hash, or touches a key. */
        /* The intent comes from `transferArgs`, the same builder `handOver`
           uses, which splits the instrument with core's `splitInstrument`, the
           function `validate()` checked it with. This site used to split at the
           LAST `/` and had no guard for an empty part (see `transferArgs`). */
        const built = transferArgs(intent);
        if (!built.ok) {
          setSaid(built.reason);
          setPhase('failed');
          return;
        }
        /*
         * THE REFERENCE TRAVELS AS `memo`, NOT AS `reference` (ADR-0076).
         *
         * This sent `meta: { reference }` for as long as it has existed, and
         * every wallet that implements `requestTransfer` refused it. That is
         * not a bug in the wallets: the adapters' contract requires them to
         * reject a metadata map they cannot carry rather than drop keys
         * silently, and each of Console, Nightly and Loop carries exactly one
         * unkeyed string called `memo`.
         *
         * A live devnet transfer settled where that string lands: the wallet
         * writes it to `splice.lfdecentralizedtrust.org/reason`, the key
         * Payvol already reads. So the one-key map is not a concession — it
         * is the carrier that reaches the right place, evidenced by
         * `packages/payvol-conformance/fixtures/wallet-memo-devnet.json`.
         *
         * THE READ SIDE IS UNCHANGED. It finds by key and always did, so it
         * needs to know nothing about how the value got there.
         */
        if (!client) throw new Error('No wallet client is available.');
        const result = await client.requestTransfer(built.args);
        setUpdateId(result.updateId);
        setPhase('settled');
        /* The one flag the "simulated, not submitted" card keys off. Set on the
           document rather than passed down, because the card is server-rendered
           Astro in a different part of the tree. */
        document.documentElement.setAttribute('data-submitted', 'true');

        /*
         * WHICH OF THE TWO THINGS HAPPENED, READ FROM THE LEDGER.
         *
         * Whether this settled or created an offer is a property of the
         * RECIPIENT's preapproval, not of anything we sent. Pay said "Paid"
         * either way, which is correct exactly half the time and silently wrong
         * the other half: a payer told their money moved when it is sitting
         * unaccepted has been misinformed about their own funds (ADR-0089).
         *
         * IT CANNOT BE READ FROM THE RETURN VALUE. `TransferResult` is
         * `{ updateId, commandId?, completionOffset? }` -- the adapter extracts
         * the id and **discards the tree**, the same way it discards Loop's
         * `update_data`. A first attempt classified `result` directly and got
         * `unreported` for both paths, on a stub that was returning the right
         * shapes. The screenshot is what caught it.
         *
         * So the update is read back through the same transport Match uses, and
         * the tree is classified. It is deliberately NOT awaited before showing
         * the settled panel: the payer should not stare at a spinner because a
         * follow-up read is slow, and `unreported` is an honest interim.
         */
        void (async () => {
          const party = account.party;
          if (client === undefined || client === null || party === undefined) return;
          try {
            const transport = walletTransport(
              {
                request: async (args) =>
                  client.ledgerApi({
                    requestMethod: args.params.requestMethod as 'GET' | 'POST',
                    resource: args.params.resource,
                    ...(args.params.body === undefined ? {} : { body: args.params.body }),
                  }),
              },
              walletName,
            );
            const observed = await readUpdateById(transport, result.updateId, String(party));
            setSettlement(classifySettlement(observed.raw, result.updateId));
          } catch {
            /* A wallet that proxies no updates route -- which some do not --
               leaves this `unreported`, which is what it genuinely is. */
          }
        })();
      } catch (error) {
        setSaid(walletFailureReason(error));
        setPhase('failed');
      }
    })();
  }, [client, request, account.party, walletName]);

  /*
   * THE SIX STATES COME FROM `payControl`, NOT FROM THIS COMPONENT.
   *
   * A first draft reimplemented them here as a chain of conditionals, which
   * would have been a second copy of a state machine that already exists and is
   * tested. Two implementations of one rule is the defect this app has now had
   * twice, in two different costumes. The component supplies the inputs and
   * renders the answer.
   */
  const control = payControl({
    connection: connected ? { name: walletName, partyId: account.party ?? '', declares } : null,
    request,
    phase,
    ...(said === '' ? {} : { failure: said }),
  });

  if (control.state === 'settled') {
    /* `unreported` when a wallet returned nothing to classify, which is honest
       rather than optimistic. */
    const outcome = settlement ?? { kind: 'unreported' as const, updateId: updateId ?? null };
    const copy = settlementCopy(outcome);
    return (
      <div className="pva-note" data-pay-state="settled" data-settlement={outcome.kind}>
        <p className="pva-settle-head">{copy.headline}</p>
        <p className="pva-settle-detail">{copy.detail}</p>
        {updateId !== undefined && (
          <p className="pva-settle-id">
            <span className="pva-lbl2">Update id</span> <code>{updateId}</code>
          </p>
        )}
        {outcome.kind === 'pending' && outcome.instructionCid !== null && (
          <p className="pva-settle-id">
            <span className="pva-lbl2">Instruction</span> <code>{outcome.instructionCid}</code>
          </p>
        )}
        {outcome.kind === 'completed' && outcome.receiverHoldings.length > 0 && (
          <p className="pva-settle-id">
            <span className="pva-lbl2">Receiver now holds</span>{' '}
            <code>{outcome.receiverHoldings[0]}</code>
          </p>
        )}
      </div>
    );
  }

  return (
    <div data-pay-state={control.state}>
      <button
        className="pva-b pva-b-pri pva-b-lg"
        type="button"
        onClick={control.enabled ? sign : undefined}
        disabled={!control.enabled}
      >
        {control.label}
      </button>
      <p className="pva-note" style={{ textAlign: 'center', marginTop: 12 }}>
        {control.detail}
      </p>
    </div>
  );
}

/**
 * The theme the shell is showing, followed live.
 *
 * `AppBase` writes `data-theme` on `.pva` per route, and Verify's own control
 * flips that attribute at runtime, so this cannot be read once at mount. The
 * observer is what makes the dialog follow the toggle rather than only the
 * route it was loaded on.
 *
 * It starts at 'light' rather than at whatever the DOM says, because the first
 * render happens before the effect runs and a dark shell would otherwise flash
 * a light dialog. The effect corrects it on the same tick the island mounts.
 */
function useShellTheme(): AppTheme {
  const [mode, setMode] = useState<AppTheme>('light');
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.pva');
    if (!root) return;
    const read = (): void => setMode(root.dataset.theme === 'dark' ? 'dark' : 'light');
    read();
    const observer = new MutationObserver(read);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, []);
  return mode;
}

/**
 * Take over a placeholder, emptying it first.
 *
 * THIS IS THE FIX FOR TWO OF THE FOUR DEFECTS (ADR-0057). `createPortal`
 * APPENDS into its container; it does not replace what is already there. Both
 * placeholders ship with a server-rendered no-JS fallback inside them, so once
 * the island mounted the page showed BOTH: the bar carried our "not connected"
 * pill stacked above the kit's own button, 70px of control in a 60px bar, which
 * pushed the network chip left into the tabs; and Pay showed "Connect a wallet
 * to pay" above "Cannot be paid", two contradictory answers at once.
 *
 * The fallback is the truth only while JavaScript has not run. When it has, it
 * is stale, so it is removed at exactly that moment rather than left to overlap
 * with the thing that replaced it.
 */
function useTakeOver(selector: string): Element | null {
  const [node, setNode] = useState<Element | null>(null);
  useEffect(() => {
    const el = document.querySelector(selector);
    if (!el) return;
    el.replaceChildren();
    setNode(el);
  }, [selector]);
  return node;
}

function Surfaces(): JSX.Element | null {
  /*
   * 5N LOOP GOES TO THE TOP OF THE KIT'S CONNECT MODAL (ADR-0104).
   *
   * Not a prop, because there is no prop that reaches: the modal sorts INSIDE
   * its two sections and Loop is in the second one. See
   * `lib/app/recommended-wallet.ts` for what it does and what it deliberately
   * does not touch.
   */
  useEffect(() => initRecommendedWallet(), []);
  const bar = useTakeOver('[data-connect-bar]');
  const pay = useTakeOver('[data-connect-pay]');
  return (
    <>
      {bar ? createPortal(<ConnectButton accountStatus="full" />, bar) : null}
      {pay ? createPortal(<PayControl />, pay) : null}
      <MatchLiveMount />
      <SilenceNotice />
    </>
  );
}

/**
 * MATCH'S LIVE PANEL, portalled in the same way the sign control is.
 *
 * The transport is built HERE, at the edge, and handed down. `MatchLive` and
 * everything under it takes a `LedgerTransport` and cannot name a wallet --
 * which `read-source.test.ts` asserts against the source, prose included.
 */
function MatchLiveMount(): JSX.Element | null {
  const target = useTakeOver('#pva-match-live');
  /* One attribute the placeholder cards key off. They say "connect to see",
     which stops being useful the moment you have, and the live panel below
     states the real counts. */
  const { session: liveSession } = usePartyLayerContext();
  useEffect(() => {
    const root = document.documentElement;
    if (liveSession?.partyId === undefined) root.removeAttribute('data-ledger-connected');
    else root.setAttribute('data-ledger-connected', 'true');
  }, [liveSession?.partyId]);
  const { client, session } = usePartyLayerContext();
  const party = session?.partyId === undefined ? null : String(session.partyId);
  const label =
    session?.walletId === undefined ? 'your wallet' : `your ${String(session.walletId)} wallet`;

  /*
   * THE WALLET'S OWN PROVIDER FIRST, THE CLIENT SECOND.
   *
   * Going through `client.ledgerApi` failed on the first real run with
   * `Wallet "walley" does not support capability "ledgerApi"`: for a discovery
   * wallet the kit routes to `GenericDiscoveryAdapter`, whose capabilities are a
   * hard-coded four. The method is in the wallet's own SDK and the bridge does
   * not carry it. `resolveWalletTransport` tries the adapter's own provider and
   * falls back to the client, and reports which it took.
   */
  const resolved = useMemo(() => {
    if (client === undefined || client === null || party === null) return null;
    const walletId = session?.walletId === undefined ? '' : String(session.walletId);
    return resolveWalletTransport(
      client as unknown as Parameters<typeof resolveWalletTransport>[0],
      walletId,
      label,
    );
  }, [client, party, label, session?.walletId]);
  const transport = resolved?.transport ?? null;

  if (target === null) return null;
  return createPortal(
    <MatchLive transport={transport} party={party} references={knownReferences()} />,
    target,
  );
}

export default function AppConnect(): JSX.Element {
  const mode = useShellTheme();
  return (
    <PartyLayerKit
      network={NETWORK_ASKED}
      appName="Payvol"
      theme={themeFor(mode)}
      /*
       * THE WIDE LAYOUT (ADR-0129). `@partylayer/react@3.6.0` added `layout`:
       * `'wide'` keeps the grouped wallet list beside a pane that explains a
       * Canton wallet and then shows the QR code, the connecting state or the
       * error. Phones still get the kit's bottom sheet. Two things here read
       * the modal's DOM and both are written for this layout: the recommended
       * row (`recommended-wallet.ts`) and the name in the silence notice
       * (`walletBeingConnected`), which must not take the list's first icon for
       * the wallet being connected now that the list stays on screen.
       */
      layout="wide"
      /*
       * THE KIT'S OWN LIST, PLUS CONSOLE. NOT A COPY OF IT (ADR-0057).
       *
       * This was a hand-written `[Console, Loop, Nightly, Cantor8]`. Passing
       * `adapters` REPLACES the built-ins, so that array was a second copy of
       * PartyLayer's own list, which is the exact mistake ADR-0056 deleted the
       * picker to avoid, made again three files later. It matches today and
       * drifts the moment their built-ins change: a wallet registered here
       * under an id the announce path spells differently renders twice.
       *
       * Console is appended rather than assumed, because its registry entry is
       * `transport: 'announce'` and the announce path gives
       * `GenericAnnounceAdapter`, which carries no `requestTransfer`.
       */
      adapters={[
        ...getBuiltinAdapters(),
        new ConsoleAdapter(),
        cauriAdapterFactory,
        WALLEY,
        ONESWAP,
      ]}
      /*
       * THE SESSION SURVIVES A REFRESH NOW, AND IT DID NOT BEFORE (ADR-0103).
       *
       * We use `@partylayer/session` — not directly; it is a dependency of
       * `@partylayer/react@3.0.0` and the kit builds a session store from it. What
       * we never did was give it anywhere to write. Its own default, in its own
       * words, is "in-memory storage (no DOM access). Inject a `localStorage`-backed
       * adapter from the browser framework layer." We injected nothing, so the
       * store lived in a JavaScript object and a reload discarded it.
       *
       * MEASURED RATHER THAN INFERRED: after a full boot of `/app/request`,
       * `localStorage` held exactly one key, `partylayer_registry_stable` — the
       * wallet registry cache. No session marker, no snapshot, nothing to restore.
       * So the wallet did not drop "sometimes"; it dropped on every refresh, by
       * construction.
       *
       * `createLocalStorage()` is the adapter `@partylayer/react` exports for
       * precisely this, and it no-ops where `localStorage` is absent rather than
       * throwing, so the server render is unaffected.
       *
       * WHY THIS IS NOT A CREDENTIAL DECISION, in the package's own threat model:
       * what persists is "NON-SECRET session metadata: party ids (public on-chain
       * identifiers), network, timestamps… the session is an address-book entry,
       * not a credential." PartyLayer is non-custodial and the wallet keeps its
       * keys. And `restore()` "re-validates the connection against the LIVE
       * provider (it uses storage only as a presence marker)", so a stale or
       * tampered entry cannot forge a connection — at worst it paints a connected
       * bar for an instant and the live check corrects it.
       *
       * `persistSnapshot` writes the full envelope rather than the legacy `'1'`
       * marker, which is what lets the party come back rather than just the fact
       * that somebody was once connected.
       */
      sessionOptions={{ storage: createLocalStorage(), persistSnapshot: true }}
    >
      <Surfaces />
    </PartyLayerKit>
  );
}
