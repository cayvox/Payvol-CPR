/**
 * The status line, and what changed when a wallet was wired in.
 *
 * IT USED TO SAY "no network calls", AND THAT IS NO LONGER TRUE. The rule this
 * file has always carried is that if any screen ever makes a network call, the
 * line changes in the same PR that adds the call. That PR is this one, so the
 * line changes here.
 *
 * WHAT IS TRUE NOW, precisely:
 *
 *  - Opening the wallet picker fetches the wallet registry, which is
 *    PartyLayer's, at `registry.partylayer.xyz`. Connecting talks to whatever
 *    the chosen wallet talks to. Both are real network calls and neither is
 *    ours.
 *  - Encoding a request still happens entirely in the browser. Nothing about
 *    creating, verifying or inspecting an artifact contacts anything.
 *  - Payvol still holds no key and still operates no endpoint. That is the
 *    claim worth making, and it is the one ADR-0050 wrote down: there is no
 *    service of ours in any mode.
 *
 * So the line says "no endpoint of ours" rather than "no network calls", and
 * "your wallet signs" rather than implying nothing leaves the page.
 * `fixture-mode.test.ts` was rewritten in the same change to assert the new
 * claim rather than the old one, including that every call goes through the SDK
 * and none is made by our own source.
 *
 * WHAT WAS ALSO HERE AND IS STILL GONE. `APP_DEV`, the build-time flag that
 * made four connected screens reachable. ADR-0052 deleted those screens, so the
 * flag had nothing left to gate.
 */
export const STATUS_LINE: readonly string[] = [
  'no endpoint of ours',
  'no keys held',
  'your wallet signs',
];

/**
 * The longer form, for the one place that has room for it.
 *
 * A three word line cannot carry a caveat, and the caveat is the honest part:
 * something DOES leave the page once you connect. This sentence is rendered
 * next to the connect control rather than buried.
 */
export const NETWORK_NOTE =
  'Creating and checking a request happens entirely in your browser. Connecting a wallet fetches ' +
  'PartyLayer’s wallet registry and then talks to the wallet you choose. Choosing CBTC, or ' +
  'paying a CBTC request, reads its public registry metadata to check its decimal places; no ' +
  'part of the request is sent. Payvol operates no ' +
  'service of its own and never holds your key.';
