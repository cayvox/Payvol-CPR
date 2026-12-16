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
  /** Basename under `/social/og/`, without the extension. */
  og: string;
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
    query: 'canton payment',
    title: 'Payvol: the open payment layer for Canton',
    description:
      'Ask for a payment on Canton and know exactly what arrived. An open request format and six modules that carry a payment from the ask to the ledger.',
    og: 'home',
    priority: 1.0,
    indexable: true,
  },
  {
    route: '/how-it-works',
    query: 'how canton payments work',
    title: 'How a Canton payment works, start to finish',
    description:
      'One Canton payment from the moment someone asks for money to the moment the books close, and which half of it Canton already does for you.',
    og: 'how-it-works',
    priority: 0.8,
    indexable: true,
  },

  /* ── the six modules ──────────────────────────────────────────────────── */
  {
    route: '/products',
    query: 'canton payment tools',
    title: 'Canton payment tools: six modules, one payment',
    description:
      'Six modules that carry a Canton payment all the way: the ask, the check, the route, the sighting, the match, and the handover to your own ledger.',
    og: 'products',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/request',
    query: 'canton payment request',
    title: 'Canton payment request: ask once, carry it anywhere',
    description:
      'Create a Canton payment request once and share it as a QR code, a link or an NFC tap. Any conforming wallet can settle it, with no session and no server in the middle.',
    og: 'request',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/verify',
    query: 'verify a canton payment request',
    title: 'Verify a Canton payment request, rule by rule',
    description:
      'Check a Canton payment request against the profile and get seven separate answers, each naming the rule it came from, including the one it cannot reach.',
    og: 'verify',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/route',
    query: 'canton payment routing',
    title: 'Canton payment routing: say how a payment settles',
    description:
      'Describe how a Canton payment may settle, in a shape every module downstream already understands. Payvol expresses the route. Somebody else runs the engine.',
    og: 'route',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/products/observe',
    query: 'canton settlement monitoring',
    title: 'Canton settlement monitoring on your own node',
    description:
      'Watch Canton settlements arrive on your own participant and turn them into records you can match. No relay, no public index, and nobody else watching your money.',
    og: 'observe',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/products/reconcile',
    query: 'canton reconciliation',
    title: 'Canton reconciliation: five answers, not one word',
    description:
      'Weigh what arrived on Canton against what the invoice asked, on five independent axes. Payvol classifies and hands over; your ledger decides what closing means.',
    og: 'reconcile',
    priority: 0.9,
    indexable: true,
  },
  {
    route: '/products/connect',
    query: 'canton erp integration',
    title: 'Connect a Canton payment record to your ledger',
    description:
      'Carry a Canton reconciliation record into the ERP a finance team already runs, in the shape that system expects. This integration is planned, not built.',
    og: 'connect',
    priority: 0.6,
    indexable: true,
  },

  /* ── the six solutions ────────────────────────────────────────────────── */
  {
    route: '/solutions',
    query: 'canton payment use cases',
    title: 'Canton payment use cases: six situations',
    description:
      'Six situations where somebody has to ask for money on Canton, and which modules carry each one. The same primitive, a different asker, a different system to tell.',
    og: 'solutions',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/b2b-invoicing',
    query: 'canton invoice',
    title: 'Canton invoicing: an invoice that matches itself',
    description:
      'Invoice another business on Canton and let the payment find the invoice. The request travels with the bill, and the settlement arrives already tied to it.',
    og: 'b2b-invoicing',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/merchant-pos',
    query: 'accept canton payments',
    title: 'Accept Canton payments at the counter',
    description:
      'Put a code on the counter and let any Canton wallet pay it. No terminal to buy, no wallet to mandate, and a result you can match without a public index.',
    og: 'merchant-pos',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/treasury',
    query: 'canton treasury payments',
    title: 'Canton treasury payments that carry their paperwork',
    description:
      'Send a controlled internal Canton payment request with the payee, amount rule, instrument, scope and expiry stated up front, then reconcile it from your own view.',
    og: 'treasury',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/agent-payments',
    query: 'canton agent payments',
    title: 'Canton agent payments, machine readable by design',
    description:
      'When both sides are software, a Canton payment request is a contract a machine can check: bounded options, stated requirements, and an outcome that is not a guess.',
    og: 'agent-payments',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/solutions/validator-services',
    query: 'canton validator billing',
    title: 'Canton validator billing from your own ledger',
    description:
      'You already read the Canton ledger. Bill from the same place: issue a signed service request, observe each payment, and reconcile it without a second system.',
    og: 'validator-services',
    priority: 0.7,
    indexable: true,
  },
  {
    route: '/solutions/marketplace-payouts',
    query: 'canton marketplace payouts',
    title: 'Canton marketplace payouts, each one attributable',
    description:
      'Represent thousands of Canton payouts in one format, so every obligation stays attributable and partial, late, duplicate and failed outcomes stay distinct.',
    og: 'marketplace-payouts',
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
    og: 'brand',
    priority: 0.4,
    indexable: true,
  },
  {
    route: '/licenses',
    query: 'payvol license apache cc0',
    title: 'Payvol licenses: Apache-2.0 and CC0-1.0',
    description:
      'Two licenses and why they differ: Apache-2.0 on the code for its patent grant, CC0-1.0 on the specification and vectors so anyone can implement and test.',
    og: 'licenses',
    priority: 0.4,
    indexable: true,
  },

  /* ── documentation ───────────────────────────────────────────────────── */
  {
    route: '/docs',
    query: 'canton payment documentation',
    title: 'Payvol docs: build Canton payments on the profile',
    description:
      'Documentation for building Canton payments against the Payvol profile. No account, no key, and no service of ours between your code and the ledger.',
    og: 'docs',
    priority: 0.8,
    indexable: true,
  },
  {
    route: '/docs/quickstart',
    query: 'create a canton payment request',
    title: 'Quickstart: create a Canton payment request',
    description:
      'Build a Canton payment request, derive its identifier, deliver it as a QR code, a link or a tap, and read it back. No account and no key at any step.',
    og: 'quickstart',
    priority: 0.8,
    indexable: true,
  },

  /* ── the app ──────────────────────────────────────────────────────────
   *
   * NOINDEX, and they keep real metadata anyway. `AppBase` carries the tag
   * because a workspace behind a wallet is not a search result, but a person
   * pasting `/app/verify` into a chat still gets a card, and a browser tab
   * still shows a title. Those are not search surfaces and the tag does not
   * reach them.
   */
  {
    route: '/docs/install',
    query: 'install payvol canton payment packages',
    title: 'Install the Payvol packages | Payvol',
    description:
      'Install the Payvol packages for Canton payment requests: encode, validate, QR and NFC carriers, a conformance suite and a CLI, with a captured smoke test.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/read-it-back',
    query: 'read and validate a canton payment request',
    title: 'Read and validate a Canton payment request | Payvol',
    description:
      'Decode a canton URI and validate it, and read the three answers apart: well formed, payable, and whether any signature was actually checked.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/reason-codes',
    query: 'payvol reason codes',
    title: 'Reason codes reference | Payvol',
    description:
      'Every code a Payvol refusal can name, what it means, and one input that triggers each, run against the published packages.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/reference/carriers',
    query: 'canton payment qr link nfc',
    title: 'QR, links and NFC for a Canton payment request | Payvol',
    description:
      'One request string carried three ways: QR payload, web+canton link and NFC NDEF record, and exactly where the packages stop.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/observe',
    query: 'observe canton settlements reconcile',
    title: 'Observe settlements and reconcile them | Payvol',
    description:
      'Read Canton payments off your own participant, turn an update into a durable observation, and ask what it settles across five separate axes.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/operate/versioning',
    query: 'payvol versioning profile deprecation',
    title: 'Versioning and deprecation | Payvol',
    description:
      'Three version numbers version different things: the npm package, the data profile inside an artifact, and the specification text.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/localnet',
    query: 'canton localnet payment end to end',
    title: 'A Canton payment end to end on LocalNet | Payvol',
    description:
      'A full merchant-path payment on a Canton LocalNet: fresh keys, a request carrying its digest, and independent ledger reads. What it proves, and what it does not.',
    og: 'quickstart',
    priority: 0.6,
    indexable: true,
  },
  {
    route: '/docs/guides/cbtc',
    query: 'accept cbtc payment canton',
    title: 'Accept CBTC with Payvol | Payvol',
    description:
      'Ask for a CBTC payment on Canton DevNet with a link or a QR code, let the payer check it before signing, and match it to your invoice on your own ledger.',
    og: 'quickstart',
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
    og: 'app-request',
    priority: 0.7,
    indexable: true,
  },
  {
    route: '/app/request',
    query: 'create a canton payment request',
    title: 'Create a Canton payment request in your browser',
    description:
      'Build a Canton payment request and watch it encode to a canton URI, canonical JSON and a QR code, computed in your browser with nothing sent anywhere.',
    og: 'app-request',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/pay',
    query: 'pay a canton payment request',
    title: 'Pay a Canton payment request',
    description:
      'Paste a Canton payment request and see exactly what signing it would authorise, computed in your browser before any wallet is asked for anything.',
    og: 'app-pay',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/verify',
    query: 'verify a canton payment request online',
    title: 'Verify a Canton payment request online',
    description:
      'Paste a canton URI and get a verdict line by line against the profile, naming the rule and the conformance vector that each check comes from.',
    og: 'app-verify',
    priority: 0.5,
    indexable: true,
  },
  {
    route: '/app/match',
    query: 'match canton payments to a reference',
    title: 'Match Canton payments to what asked for them',
    description:
      'See payments to your own party matched to the reference each one carried, read live from your own view of the Canton ledger through your connected wallet.',
    og: 'app-match',
    priority: 0.5,
    indexable: true,
  },
];

/**
 * Look up by `Astro.url.pathname`, which is not always the route.
 *
 * `trailingSlash: 'never'` governs what Astro EMITS, not what the dev server
 * hands a component, and a page rendered at `/products/request/` would miss the
 * registry and throw at build. Normalising here rather than in four layouts
 * means the rule exists once.
 */
export function seoForPath(pathname: string): RouteSeo {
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

/** The absolute URL of a route's social image. */
export function ogUrl(entry: RouteSeo): string {
  return `${ORIGIN}/social/og/${entry.og}.png`;
}

/* A verification that cannot fail is worse than none: an empty registry would
   make every assertion that iterates these vacuously true. */
if (ROUTE_SEO.length === 0) {
  throw new Error('seo: the route registry is empty.');
}
