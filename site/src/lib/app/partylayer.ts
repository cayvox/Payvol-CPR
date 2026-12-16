/**
 * The wallet client: one place that constructs it, and the four things a spike
 * found that no type declaration says.
 *
 * BROWSER ONLY. Every function here is called from a client island. Nothing in
 * this module is imported from Astro frontmatter, so the SDK never runs at
 * build time and never reaches a page that does not ask for it.
 *
 * ---------------------------------------------------------------------------
 * 1. CONSOLE IS REGISTERED EXPLICITLY, AND THAT DECIDES WHETHER IT WORKS.
 *
 * Console's registry entry is `transport: 'announce'`. With no registered
 * adapter the SDK serves it through `GenericAnnounceAdapter`, which is
 * feature-detection honest and carries no `requestTransfer`, so an application
 * on the default path finds Console WITHOUT the method and would conclude,
 * wrongly, that Console cannot do a transfer.
 *
 * Measured on the published packages: with `ConsoleAdapter` in this list,
 * `client.getAdapter('console')` returns `ConsoleAdapter`, `requestTransfer` is
 * a function, and its capabilities include `transfer`. The announce path skips
 * a wallet that already has a registered adapter, so there is exactly ONE
 * Console in the list and it is this one. Remove it from this array and the
 * Console entry silently loses the ability to pay.
 *
 * 2. NEITHER LOOP NOR CANTOR8 REPORTS THE CONNECTED NETWORK. Both echo back the
 * network we asked for. So nothing in this app may say a wallet confirmed the
 * network: `NETWORK_ASKED` is what we requested, and the interface says so in
 * those words.
 *
 * 3. LOOP LEAVES ITS OVERLAY IN THE DOM when a connect times out. Measured: a
 * `<div id="loop-sdk-connect-overlay">` at `position: fixed`, `z-index: 10000`,
 * full viewport, still a child of `<body>` after the promise rejected. A dead
 * full-screen overlay is worse than an error, so `dismissWalletOverlays()` runs
 * on every failure path.
 *
 * 4. LOOP REPORTS A PAYOUT PREAPPROVAL SIGNAL that appears in no type
 * declaration. Its adapter reads it best-effort on connect so a consumer can
 * tell whether a payout to this party lands directly or may strand as an
 * unaccepted offer. That is a thing a payer should know BEFORE they sign, so it
 * is surfaced rather than logged.
 */
import { PartyLayerClient } from '@partylayer/sdk';
import { ConsoleAdapter } from '@partylayer/adapter-console';
import { LoopAdapter } from '@partylayer/adapter-loop';
import { NightlyAdapter } from '@partylayer/adapter-nightly';
import { Cantor8Adapter } from '@partylayer/adapter-cantor8';

/** The network this app asks for. Never presented as one a wallet confirmed. */
export const NETWORK_ASKED = 'devnet' as const;

/**
 * How the network is written on screen: one spelling, everywhere.
 *
 * `NETWORK_ASKED` is a wire value and stays lowercase, because that is what
 * PartyLayer and CAIP-2 take. The screens wrote it as it is sent ("devnet")
 * in some places and as Canton's own documentation writes it ("DevNet") in
 * others, sometimes on one screen. Every display reads this instead.
 */
const SHOWN = { devnet: 'DevNet', testnet: 'TestNet', mainnet: 'MainNet' } as const;
export const NETWORK_SHOWN: string = SHOWN[NETWORK_ASKED];

/**
 * The capability a Payvol transfer needs, re-exported from the ONE place that
 * defines it.
 *
 * This file used to declare its own `TRANSFER = 'transfer'` while `wallet.ts`
 * gated the sign control on `'canton:transfer'`. Two constants for one concept
 * is how a wallet came to pass the pre-flight and then be told it lacked the
 * capability. There is one now, it is typed against the SDK's own union, and
 * this is a re-export rather than a copy.
 */
import { REQUIRED_CAPABILITY as TRANSFER } from './wallet';

export { TRANSFER };

/**
 * How long a connect may be silent before WE SAY SOMETHING. Not a timeout.
 *
 * `CONNECT_TIMEOUT_MS = 180_000` stood here and was dead: defined, never
 * passed, and named as though it bounded something. It did not. Once the kit
 * took over `connect()` nothing of ours was on the path, and the name outlived
 * the protection by long enough to read as one. That is worse than no constant,
 * so the name changed with the meaning (ADR-0061).
 *
 * WE CANNOT CANCEL A WALLET'S WORK AND DO NOT PRETEND TO. Nightly's provider
 * exposes `connect()` with no arguments at all, so we cannot pass a deadline,
 * a network or a hint; the adapter awaits it with no timeout of its own. What
 * we can do is stop showing an indefinite spinner as though something is still
 * happening, and say what is being waited on.
 *
 * 12 SECONDS, AND THE NUMBER CAME FROM A MEASUREMENT THAT CORRECTED ME. The
 * first cut said 20s, reasoning that the kit's own `EXTENSION_TIMEOUT_MS` of
 * 15s should pass before we speak. Measured against a Nightly provider whose
 * `connect()` never settles, the kit's spinner runs for exactly 20 seconds and
 * then STOPS, while the pane goes on saying "Opening Nightly / Confirm the
 * connection in your wallet". So a 20s threshold raced the disappearance of the
 * very signal it was keyed to, and fired never.
 *
 * 12s is inside the window where the surface still claims to be working, which
 * is precisely when it is misleading. The notice also LATCHES: once shown it
 * stays until the dialog closes or a session exists, so it cannot be undone by
 * the spinner stopping while the wait continues.
 */
export const EXPLAIN_SILENCE_AFTER_MS = 12_000;

let client: PartyLayerClient | null = null;

/** The one client, built on first use. */
export function walletClient(): PartyLayerClient {
  if (client) return client;
  client = new PartyLayerClient({
    network: NETWORK_ASKED,
    app: { name: 'Payvol', origin: window.location.origin },
    /* All four named, so the list is ours rather than the SDK's default of
       Loop, Cantor8 and Nightly. Console is here for the reason at the top. */
    adapters: [new ConsoleAdapter(), new LoopAdapter(), new NightlyAdapter(), new Cantor8Adapter()],
  });
  return client;
}

/**
 * Remove a wallet's own connect overlay after a failed connect.
 *
 * Loop is the measured case. The selector list is by id and class prefix rather
 * than a blanket sweep, because removing something a wallet is still using
 * would be worse than the problem: this runs only after the connect promise has
 * already settled as a failure.
 */
export function dismissWalletOverlays(): number {
  const selectors = ['#loop-sdk-connect-overlay', '.loop-sdk-connect-overlay'];
  let removed = 0;
  for (const selector of selectors) {
    for (const node of document.querySelectorAll(selector)) {
      node.remove();
      removed += 1;
    }
  }
  return removed;
}

/*
 * `declaresTransfer(walletId: string)` STOOD HERE AND IS DELETED (ADR-0057).
 *
 * It was the picker's pre-flight and nothing has called it since the picker was
 * deleted. It took a bare `string` and compared it against adapter ids, which
 * is the shape of comparison this pass went looking for: dead code that still
 * compares identifiers is where an erased type waits. The capability question
 * is asked once now, by `payControl`, against `CapabilityKey` on both sides.
 */
