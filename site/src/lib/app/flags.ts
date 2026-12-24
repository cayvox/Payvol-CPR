/**
 * What leaves the browser, in one place, because something does.
 *
 * Creating and checking a request contacts nothing. Connecting a wallet does,
 * and so does reading an asset's registry, and neither goes to a server of ours:
 * there is none in any mode (ADR-0050). `fixture-mode.test.ts` holds the source
 * to it. If a page ever contacts something else, this changes in the same PR.
 */
export const NETWORK_NOTE =
  'Making and checking a request happens in your browser. Connecting a wallet loads PartyLayer’s ' +
  'wallet registry and then talks to the wallet you choose. Choosing or paying CBTC reads its ' +
  'public registry for its decimal places, and sends no part of the request. Payvol runs no ' +
  'service of its own here and never holds your key.';
