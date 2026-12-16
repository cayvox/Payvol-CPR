/**
 * What each tool is, in one place, so the hub and the tool pages cannot drift.
 *
 * EVERY FIELD HERE IS CHECKABLE. `wallet` is not an opinion about the design: a
 * page needs a wallet when it renders a wallet component, which `tools.test.ts`
 * asserts against the pages themselves. `profile` is the profile the page's
 * checks run against. `network` comes from `NETWORK_ASKED`, which is what the
 * app requests rather than what any wallet confirms.
 *
 * It exists because the September 2026 SEO audit found `/app` was a noindex
 * meta-refresh to `/app/request` (SEO-03), so there was no page saying what the
 * four tools are. Writing that page meant writing the four descriptions
 * somewhere, and a second copy of a description is a copy that goes stale.
 */
import { NETWORK_SHOWN } from './partylayer';

export interface Tool {
  readonly id: string;
  readonly href: string;
  readonly name: string;
  /** What a person uses it for, in their words rather than the module's. */
  readonly does: string;
  /** Does using it require connecting a wallet? */
  readonly wallet: boolean;
  /** Stated where a wallet is needed, so nobody discovers it after clicking. */
  readonly walletNote: string;
  /** The request profile the page's checks run against. */
  readonly profile: string;
  /** A page on this site that documents the same ground. */
  readonly docs: { readonly href: string; readonly label: string };
  /**
   * What the tool does NOT establish.
   *
   * Every entry is a limit the packages actually have, not a disclaimer. The
   * September 2026 SEO audit asked each tool page to answer the question a
   * visitor arrives with, and half of that answer is what the screen cannot
   * tell them: a page that only lists capabilities teaches someone to trust it
   * further than it goes.
   */
  readonly limits: readonly string[];
  /**
   * What a wallet said, and what to do about it. Only for messages a person has
   * actually met on this tool, each with when it was seen: advice nobody has
   * tested is a guess shown as help.
   */
  readonly troubleshooting?: readonly { readonly when: string; readonly then: string }[];
}

/** The network the app asks for. No wallet we support reports the one it joined. */
export const NETWORK = NETWORK_SHOWN;

export const TOOLS: readonly Tool[] = [
  {
    id: 'request',
    href: '/app/request',
    name: 'Request',
    does: 'Describe a payment you want to receive and watch it become a canton: URI, canonical JSON, a digest and a QR code.',
    wallet: false,
    walletNote:
      'No wallet, and no server. The artifact exists as soon as it is described, and every value on the screen is computed in your own browser.',
    profile: '0.1',
    docs: { href: '/docs/quickstart', label: 'Quickstart' },
    limits: [
      'A request is an ask, not a payment. Building one moves nothing and reserves nothing.',
      'The recipient and instrument are yours to supply. They come from the party and registry you already use; Payvol does not look them up and cannot tell you whether a party exists.',
      'Nothing is stored or sent. Close the tab and the request is gone unless you copied it out.',
    ],
  },
  {
    id: 'pay',
    href: '/app/pay',
    name: 'Pay',
    does: 'Paste a request and see exactly what signing it would authorise, before any wallet is asked for anything.',
    wallet: true,
    walletNote:
      'Reading the request needs no wallet. Actually paying it does: the transfer is signed in your wallet, and this page never holds a key.',
    profile: '0.1',
    docs: { href: '/products/verify', label: 'What a wallet must check' },
    limits: [
      'Decoding a request tells you what it asks for. It does not tell you the payee is who they say they are.',
      'No balance is checked. A request can be perfectly valid and still be unpayable from your account.',
      'The signature is checked for shape only. `signatureVerified: not-checked` means nothing was cryptographically verified, and it is not a pass.',
      'Your wallet does the signing, and it decides what it shows you. Read its screen, not this one, before you approve.',
    ],
    troubleshooting: [
      {
        when: 'Loop says “Action failed: Prepared transaction not found” when you press Confirm.',
        then: 'In Loop’s settings, switch the theme to Classic and pay again. Seen on DevNet on 19 October 2026 with Loop’s New theme, where Classic worked.',
      },
    ],
  },
  {
    id: 'verify',
    href: '/app/verify',
    name: 'Verify',
    does: 'Check a request line by line against the profile, with each verdict naming the rule and the committed conformance vector behind it.',
    wallet: false,
    walletNote:
      'No wallet. Every verdict comes from @payvol/core running in your browser, so the page can never form an opinion the package did not.',
    profile: '0.1 and 0.2-draft',
    docs: { href: '/products/verify', label: 'Verification and its limits' },
    limits: [
      'Valid means well formed against the profile. It does not mean payable, funded, or honest.',
      'The signature check is structural. A request with `signatureVerified: not-checked` has had no cryptography verified at all.',
      "A verdict here is the package's, not the screen's: each one names the reason code and the committed vector behind it so you can run it yourself.",
    ],
  },
  {
    id: 'match',
    href: '/app/match',
    name: 'Match',
    does: 'Match payments that arrived against the requests that asked for them, read from your own view of the ledger.',
    wallet: true,
    walletNote:
      'A wallet is required, because the ledger read happens through it. Without one the page explains what it would do and shows nothing that looks like a result.',
    profile: '0.1',
    docs: { href: '/products/reconcile', label: 'Reconciliation' },
    limits: [
      "Payvol does not index the network. It reads your own party's view through your wallet, so a payment your party cannot see is a payment this page cannot see.",
      'A match is evidence, not an accounting decision. Duplicates, partials, late arrivals and a wrong receiver are reported as what they are rather than resolved for you.',
      'Nothing runs in the background. One read when the wallet arrives, and one more each time you ask.',
    ],
  },
];
