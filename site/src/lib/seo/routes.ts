/**
 * Title, description and social image for every route, in one place.
 *
 * WHY ONE PLACE. Titles and descriptions were literals in nineteen page files.
 * Nothing checked that two pages did not share a description, that any of them
 * named the query the page deserves, or that the set stayed in step with the
 * routes that actually build. A search result is the first thing most readers
 * will ever see of this site, and it was the only surface with no single source
 * and no test.
 *
 * WHAT A `query` IS FOR. It is the search a person would type to want this
 * page, written down so the title and description can be checked against it
 * rather than admired. `seo.test.ts` asserts that every query term appears in
 * both, which is a low bar deliberately: it catches a title that drifted away
 * from its own page, and it does not pretend to be a ranking model.
 *
 * WHAT IT IS NOT. It is not a keyword list and there is no keywords meta tag,
 * which no engine has used for two decades. One query per route, the one the
 * content already earns. A page whose body never mentions Canton does not get a
 * Canton query bolted onto its title; where that is the case today it is
 * recorded in the launch report rather than papered over here.
 *
 * NO EM DASHES AND NO EN DASHES, anywhere in this file. They render as mojibake
 * in a surprising number of search and social contexts, they are stripped
 * inconsistently by preview crawlers, and the copy reads the same without them.
 * `seo.test.ts` fails on either character.
 */

export interface RouteSeo {
  /** The route, exactly as it builds, with no trailing slash. */
  route: string;
  /** The search this page deserves to answer. */
  query: string;
  /** `<title>`. Aim under 60 characters so it is not truncated. */
  title: string;
  /** `<meta name="description">`. Aim 120 to 165 characters. */
  description: string;
  /** Sitemap priority. The landing leads, modules and solutions follow. */
  priority: number;
  /**
   * Whether the route is in `sitemap.xml` and free of a `noindex` tag.
   *
   * Every route is indexable today. The four `/app` routes were not until
   * 2026-09-06, when the maintainer decided they should be: two of them need no wallet at
   * all, which is the property the rest of the site argues for, and splitting
   * the four would have made the app behave two ways.
   */
  indexable: boolean;
}

export const ROUTE_SEO: readonly RouteSeo[] = [
  {
    route: '/',
    query: 'canton network payment request',
    title: 'Payvol: open payment requests for the Canton Network',
    description:
      'Payvol is an open payment request format for the Canton Network. Put your invoice number on a request, and match the payment to it when it arrives.',
    priority: 1.0,
    indexable: true,
  },
  /* ── the six modules ──────────────────────────────────────────────────── */
  {
    route: '/products',
    query: 'canton payment modules',
    title: 'Six modules for a Canton payment, from ask to books',
    description:
      'Follow one Canton payment through six modules: the request asks, and the rest check it, say how, see it arrive, match it and carry it to your books.',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/request',
    query: 'canton payment request',
    title: 'Canton payment request as a QR code, link or NFC tag',
    description:
      'Make a Canton payment request that carries its own invoice number. The QR code, the link and the NFC tag hold the same line, and reading it looks nothing up.',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/verify',
    query: 'verify a canton payment request',
    title: 'Verify a Canton payment request, rule by rule',
    description:
      'Verify a Canton payment request before anyone signs it. You get the name of the rule that failed, and a plain not checked wherever nobody can know.',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/route',
    query: 'canton payment routing',
    title: 'Canton payment routing: say how a payment settles',
    description:
      'Write down the ways a Canton payment may be made and what each one needs. Payvol has no field for approved, picks no way and quotes no rate.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/products/observe',
    query: 'canton settlement monitoring',
    title: 'Canton settlement monitoring: offered is not paid',
    description:
      'Read the updates your own Canton participant returned and record which transfer offers were accepted, rejected or withdrawn. An offer is not a payment.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/products/reconcile',
    query: 'canton reconciliation',
    title: 'Canton reconciliation: five answers, not one word',
    description:
      'Weigh a Canton payment against its invoice and get five separate answers: amount, asset, account, time and rules. Payvol classifies; your ERP closes.',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/connect',
    query: 'canton erp integration',
    title: 'Canton ERP integration: a file your books import',
    description:
      'Turn a Canton payment into a line your ERP or accounting system can import: invoice, date, amount, payer and status, in your own columns, as CSV or JSON.',
    priority: 0.6,
    indexable: true,
  },

  /* ── the six solutions ────────────────────────────────────────────────── */
  {
    route: '/solutions',
    query: 'canton payment use cases',
    title: 'Canton payment use cases: invoices, counters, payouts',
    description:
      'Six places where somebody asks for money on Canton: invoices, shop counters, treasury desks, software agents, node services and marketplace payouts.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/b2b-invoicing',
    query: 'canton invoice',
    title: 'Canton invoicing: a payment that names its invoice',
    description:
      'Invoice another business on Canton and let the payment find the invoice. The request travels with the bill, and the settlement arrives already tied to it.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/merchant-pos',
    query: 'accept canton payments',
    title: 'Accept Canton payments at the counter',
    description:
      'Put a QR code on the counter and take a Canton payment from any wallet that reads the format. What you need first, and what does not work yet.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/treasury',
    query: 'canton treasury payments',
    title: 'Canton treasury payments that say what they were for',
    description:
      'Ask another desk for a Canton payment with the reason, the amount, the account and the last day written on the request, and still find out why a year later.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/agent-payments',
    query: 'canton agent payments',
    title: 'Canton agent payments: requests a program can check',
    description:
      'One program asks for a Canton payment and another pays. Each refusal has a fixed code, the same request always gives the same id, and the limit is in your code.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/validator-services',
    query: 'canton validator billing',
    title: 'Canton validator billing from your own node',
    description:
      'Bill for node services on Canton with one payment request per month, read each payment on your own node, and see which bills are still open.',
    priority: 0.7,
    indexable: true,
  },
  {
    route: '/solutions/marketplace-payouts',
    query: 'canton marketplace payouts',
    title: 'Canton marketplace payouts, each with its own number',
    description:
      'Send each seller their share as a Canton payment request of its own, so you can say which payout was which, and which one is still waiting to be accepted.',
    priority: 0.7,
    indexable: true,
  },

  /* ── project ─────────────────────────────────────────────────────────── */
  {
    route: '/brand',
    query: 'payvol brand assets',
    title: 'Payvol brand: the marks and how to use them',
    description:
      'The Payvol brand assets: what you may do with the marks without asking, and what to check first. The standard is open; the name and the marks are ours.',
    priority: 0.4,
    indexable: true,
  },
  {
    route: '/licenses',
    query: 'payvol license apache cc0',
    title: 'Payvol licenses: Apache-2.0 and CC0-1.0',
    description:
      'Two licenses and why they differ: Apache-2.0 on the code for its patent grant, CC0-1.0 on the specification and vectors so anyone can implement and test.',
    priority: 0.4,
    indexable: true,
  },

  /* ── documentation ───────────────────────────────────────────────────── */
  {
    route: '/docs',
    query: 'payvol documentation canton payments',
    title: 'Payvol documentation: build Canton payments',
    description:
      'Payvol documentation for Canton payments: make a request, read one back, see it paid and match it, with samples run against the published packages.',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/docs/quickstart',
    query: 'canton payment request in code',
    title: 'Quickstart: create a Canton payment request in code',
    description:
      'Make a Canton payment request in JavaScript, work out its identifier, and turn it into a link or a QR code. No account, no key and no server.',
    priority: 0.8,
    indexable: true,
  },

  /* ── the app ──────────────────────────────────────────────────────────
   *
   */
  {
    route: '/docs/install',
    query: 'install payvol canton npm packages',
    title: 'Install the Payvol packages from npm',
    description:
      'Four Payvol packages on npm for Canton payment requests: the core library, QR and NFC carriers, a conformance suite and a CLI. Which one you need.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/read-it-back',
    query: 'read and validate a canton payment request',
    title: 'Read and validate a Canton payment request | Payvol',
    description:
      'Decode a canton URI and validate it, and read the three answers apart: well formed, payable, and whether any signature was actually checked.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/reason-codes',
    query: 'payvol reason codes',
    title: 'Payvol reason codes: every refusal and its cause',
    description:
      'Every code a Payvol refusal can name, what it means, and one input that triggers each, run against the published packages.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/carriers',
    query: 'canton payment qr link nfc',
    title: 'QR, links and NFC for a Canton payment request | Payvol',
    description:
      'One request string carried three ways: QR payload, web+canton link and NFC NDEF record, and exactly where the packages stop.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/observe',
    query: 'observe canton settlements',
    title: 'Observe Canton settlements on your node | Payvol',
    description:
      'Observe Canton settlements from your own node: read the two updates that make a payment, decide what you trust, and keep a record that lasts.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/operate/versioning',
    query: 'payvol versioning profile deprecation',
    title: 'Versioning and deprecation | Payvol',
    description:
      'Two version numbers, two different things: the npm package you install and the profile inside a request. Which one to look at, and what changes when.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/localnet',
    query: 'canton localnet payment end to end',
    title: 'A Canton payment end to end on LocalNet | Payvol',
    description:
      'A full merchant-path payment on a Canton LocalNet: fresh keys, a request carrying its digest, and independent ledger reads. What it proves, and what it does not.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/cbtc',
    query: 'accept cbtc payment canton',
    title: 'Accept CBTC payments on Canton: DevNet guide | Payvol',
    description:
      'Ask for a CBTC payment on Canton DevNet with a link or a QR code, let the payer check it before signing, and match it to your invoice on your own ledger.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/watch-a-settlement',
    query: 'watch canton settlement',
    title: 'Watch a Canton settlement, update by update | Payvol',
    description:
      'Replay a real captured payment on your own machine: watch an offer, its acceptance, and the Canton settlement they make, then match it to its request.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/invoice',
    query: 'send canton invoice payment request',
    title: 'Send a Canton payment request with an invoice | Payvol',
    description:
      'Send a payment request inside the invoice email you already send: build the link and the QR code from your billing data, on Canton, with nothing to host.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/wallet',
    query: 'canton wallet payment requests',
    title: 'Support payment requests in a Canton wallet | Payvol',
    description:
      'What a Canton wallet does with payment requests: read untrusted input, refuse what it should, show the payer everything, and carry the reference along.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/reconcile',
    query: 'reconcile canton payments with invoices',
    title: 'Reconcile Canton payments with your invoices | Payvol',
    description:
      'Match the payments your Canton node saw to the invoices you sent, by identifier, then reconcile each one and see which still needs a person.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/exceptions',
    query: 'late partial duplicate canton payment',
    title: 'Late, partial and duplicate Canton payments | Payvol',
    description:
      'What a late, partial, duplicate or misdirected Canton payment looks like in the record, run against the published packages, and what to do about each.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/migrate',
    query: 'payvol 0.1 to 0.2',
    title: 'Move from Payvol 0.1 to the 0.2 draft',
    description:
      'What changes between the Payvol profiles 0.1 and 0.2: what breaks, which answers only you can give, and how both live side by side while you move.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/payload',
    query: 'canton payment uri fields',
    title: 'The canton: payment URI, field by field | Payvol',
    description:
      'Every field a Canton payment request can carry, in the canton: URI of profile 0.1 and in the 0.2 draft: what is required, what is accepted, what is refused.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/envelope',
    query: 'payment request signature envelope',
    title: 'The payment request signature envelope | Payvol',
    description:
      'What a signature on a payment request has to cover, how the envelope carries it outside the payload, and why nothing can verify one yet.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/canonical',
    query: 'canonical json payment request',
    title: 'Canonical JSON for a payment request | Payvol',
    description:
      'How a payment request becomes one exact string of bytes with canonical JSON (RFC 8785): key order, amounts, text, dates, and absent versus empty.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/identifier',
    query: 'payment request identifier hash',
    title: 'How a payment request identifier is derived | Payvol',
    description:
      'The hash behind a payment request identifier, its domain and its length framing, with a few lines of code that work it out without our package.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/metadata',
    query: 'canton transfer metadata memo',
    title: 'Canton transfer metadata and the memo key | Payvol',
    description:
      'Where a reference goes in Canton transfer metadata: the memo key a wallet writes, the two keys Payvol adds, and the one place where they reach the ledger.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/record',
    query: 'payment reconciliation record',
    title: 'The payment reconciliation record | Payvol',
    description:
      'What a payment reconciliation record says: five separate answers, six flags on the evidence, a readiness for closing, and which record it replaces.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/vectors',
    query: 'payvol conformance vectors',
    title: 'Payvol conformance vectors, and how to run them',
    description:
      'Run the Payvol conformance vectors with one command, or feed them to an implementation in another language and see where the two disagree.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/off-ledger',
    query: 'payment request off ledger',
    title: 'Why a payment request stays off ledger | Payvol',
    description:
      'Asking for money is not a transfer. Why a payment request is kept off ledger, who would read it if it were not, and what that choice costs.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/derived-identifier',
    query: 'derived payment identifier',
    title: 'Why the payment identifier is derived | Payvol',
    description:
      'A payment identifier derived from the request itself needs nobody to hand it out. Change a character and see it change, and see what that rules out.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/who-can-read',
    query: 'who can see canton payment memo',
    title: 'Who can see a Canton payment and its memo? | Payvol',
    description:
      'Who can see a Canton payment: the payer, the payee, the asset’s registry and any party it adds. Canton Coin payments are also published, memo included.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/seven-verdicts',
    query: 'checking a payment request',
    title: 'Seven answers when checking a payment request | Payvol',
    description:
      'Checking a payment request ends in seven answers rather than one tick, because one of them cannot be given yet, and a payer has to know which.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/no-engine',
    query: 'payvol no payment engine',
    title: 'Why Payvol runs no payment engine',
    description:
      'Payvol has no payment engine, no server and no key. What each side does itself, what that keeps out of our hands, and what it leaves for you to run.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/concepts/compared',
    query: 'canton payment link solana pay eip-681 bip 321',
    title: 'Canton payment links, BIP 321, EIP-681 and Solana Pay',
    description:
      'How a Canton payment request compares with a Bitcoin, Ethereum, Solana or Stellar payment link: where the invoice number goes, and how you find the payment.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/operate/node-access',
    query: 'canton node read permissions',
    title: 'Canton node access and read permissions | Payvol',
    description:
      'What reading settlements takes from your Canton node: one party, one read right, four calls and one filter. Nothing here can move money.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/operate/retention',
    query: 'payment record retention canton',
    title: 'Payment record retention on Canton | Payvol',
    description:
      'A Canton node prunes its history, and the tie between payment and request goes with it. What each record keeps, and how to plan retention around it.',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/operate/security',
    query: 'report payvol security issue',
    title: 'Report a security issue in Payvol',
    description:
      'Where to report a security issue in Payvol privately, what to include, and what never to send: no keys, no tokens and no customer data.',
    priority: 0.6,
    indexable: true,
  },
  {
    /*
     * THE HUB. `/app` used to be a redirect, which Astro renders as a noindex
     * meta-refresh: a 200 with nothing in it (September 2026 SEO audit,
     * SEO-03). It is a real page now, so it is a real registry entry, and its
     * priority is above the four tools because it is the entrance to them.
     */
    route: '/app',
    query: 'canton payment tools',
    title: 'Canton payment tools: create, verify, pay and match | Payvol',
    description:
      'Four browser tools for Canton payment requests: build one, check it against the profile, pay it, and match what arrived. Two of them need no wallet at all.',
    priority: 0.7,
    indexable: true,
  },
  {
    route: '/app/request',
    query: 'create a canton payment request',
    title: 'Create a Canton payment request in your browser',
    description:
      'Build a Canton payment request and watch it encode to a canton URI, canonical JSON and a QR code, all in your browser. The request itself is sent nowhere.',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/pay',
    query: 'pay a canton payment request',
    title: 'Pay a Canton payment request',
    description:
      'Paste a Canton payment request and see exactly what signing it would authorise, computed in your browser before any wallet is asked for anything.',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/verify',
    query: 'verify a canton payment request online',
    title: 'Verify a Canton payment request online',
    description:
      'Paste a canton URI and get a verdict line by line against the profile, naming the rule and the conformance vector that each check comes from.',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/match',
    query: 'match canton payments to a reference',
    title: 'Match Canton payments to what asked for them',
    description:
      'See payments to your own party matched to the reference each one carried, read live from your own view of the Canton ledger through your connected wallet.',
    priority: 0.5,
    indexable: true,
  },
];

/** The page for an address that leads nowhere. It is not a route: no result, no card, no canonical. */
export const NOT_FOUND: RouteSeo = {
  route: '/404',
  query: '',
  title: 'Page not found | Payvol',
  description: 'There is no page at this address.',
  priority: 0,
  indexable: false,
};

/**
 * Look up by `Astro.url.pathname`, which is not always the route.
 *
 * `trailingSlash: 'never'` governs what Astro EMITS, not what the dev server
 * hands a component, and a page rendered at `/products/request/` would miss the
 * registry and throw at build. Normalising here rather than in four layouts
 * means the rule exists once.
 */
export function seoForPath(pathname: string): RouteSeo {
  if (/^\/404(\.html)?\/?$/.test(pathname)) return NOT_FOUND;
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/';
  return seoFor(trimmed === '' ? '/' : trimmed);
}

/** Look a route up, or fail the build naming what was asked for. */
export function seoFor(route: string): RouteSeo {
  const found = ROUTE_SEO.find((r) => r.route === route);
  if (!found) {
    throw new Error(
      `seo: no entry for route "${route}". ` +
        `Add one to site/src/lib/seo/routes.ts. Known: ${ROUTE_SEO.length} routes.`,
    );
  }
  return found;
}

/** Every route a sitemap should list. */
export const INDEXABLE = ROUTE_SEO.filter((r) => r.indexable);

/** The absolute origin, in one place, so nothing hard-codes it twice. */
export const ORIGIN = 'https://payvol.xyz';

/**
 * A route's own social card, named after the route.
 *
 * The name used to be written by hand, and thirty pages ended up showing another
 * page's card. Two routes cannot share one now.
 */
export function ogName(route: string): string {
  return route === '/' ? 'home' : route.slice(1).replaceAll('/', '-');
}

/** Raised when the cards are drawn again: a network keeps the picture it has for an address. */
const CARDS = 2;

/** The absolute URL of a route's social image. */
export function ogUrl(entry: RouteSeo): string {
  return `${ORIGIN}/social/og/${ogName(entry.route)}.png?v=${CARDS}`;
}

/* A verification that cannot fail is worse than none: an empty registry would
   make every assertion that iterates these vacuously true. */
if (ROUTE_SEO.length === 0) {
  throw new Error('seo: the route registry is empty.');
}
