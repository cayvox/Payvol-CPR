/**
 * The documentation tree: five sections, following the four documentation modes
 * plus an operations section.
 *
 * WHY `written` EXISTS. The mock's docs home lists twenty-four pages. Three of
 * them are written. The site's navigation rule is that an entry without a page
 * is not an entry, and it is the right rule for a header menu, where a visitor
 * expects every item to go somewhere.
 *
 * A documentation index is the one place that rule reads wrong, because the
 * shape of the documentation IS information: a reader deciding whether to build
 * on this wants to know that "Reason codes" and "Data retention" are planned
 * reference pages rather than things nobody has thought about. So the tree keeps
 * all twenty-four, and an unwritten page renders as TEXT rather than a link,
 * under a heading that says so. No dead link, and no pretending the plan is the
 * product.
 *
 * WRITTEN IS NOT TYPED. It was a `written: true` flag on each entry, set on four
 * pages and never on the next six, so the index said "4 pages written, 30
 * planned" while ten were live and the sidebar marked live pages "soon". A page
 * is written exactly when the routes registry has its route, because that is
 * the file every page's title, description and sitemap entry already come from.
 * `release-facts.test.ts` asserts the two sets are equal.
 */
import { ROUTE_SEO } from '../seo/routes';
/** An entry in the tree as declared: a route it has, or the route it would have. */
interface DeclaredDocPage {
  href: string;
  title: string;
  blurb: string;
}

export interface DocPage extends DeclaredDocPage {
  /** Whether the page exists. Derived from the routes registry, never typed. */
  written: boolean;
}

interface DeclaredDocSection {
  id: string;
  title: string;
  purpose: string;
  pages: readonly DeclaredDocPage[];
}

export interface DocSection {
  id: string;
  title: string;
  /** What this section is for, in the documentation-modes sense. */
  purpose: string;
  pages: readonly DocPage[];
}

const DECLARED: readonly DeclaredDocSection[] = [
  {
    id: 'get-started',
    title: 'Get started',
    purpose: 'Learning oriented. Follow these in order and something works at the end.',
    pages: [
      {
        href: '/docs/quickstart',
        title: 'Your first request',
        blurb: 'Build one, seal it, and look at its bytes.',
      },
      {
        href: '/docs/install',
        title: 'Install',
        blurb: 'Packages, versions, and what each one is for.',
      },
      {
        href: '/docs/read-it-back',
        title: 'Read it back',
        blurb: 'Decode a request and check what a wallet would check.',
      },
      {
        href: '/docs/watch-a-settlement',
        title: 'Watch a settlement',
        blurb: 'Replay a captured settlement and match it to a request.',
      },
    ],
  },
  {
    id: 'guides',
    title: 'Guides',
    purpose: 'Task oriented. You already know what you want; these say how.',
    pages: [
      {
        href: '/docs/guides/invoice',
        title: 'Send a request with an invoice',
        blurb: 'Attach one to the email your billing system already sends.',
      },
      {
        href: '/docs/guides/wallet',
        title: 'Support requests in a wallet',
        blurb: 'Parse, judge and present a request without trusting it.',
      },
      {
        href: '/docs/guides/observe',
        title: 'Observe settlements on your node',
        blurb: 'Follow the update stream and keep records before pruning.',
      },
      {
        href: '/docs/guides/reconcile',
        title: 'Reconcile against your invoices',
        blurb: 'Match, classify, and hand readiness to your ledger.',
      },
      {
        href: '/docs/guides/exceptions',
        title: 'Handle the exceptions',
        blurb: 'Partial, late, duplicate, unmatched, and what each one means.',
      },
      {
        href: '/docs/guides/localnet',
        title: 'A payment end to end on LocalNet',
        blurb: 'A full merchant path on a network you start yourself, and exactly what it proves.',
      },
      {
        href: '/docs/guides/cbtc',
        title: 'Accept CBTC',
        blurb: 'Ask for a CBTC payment, let the payer check it, and match it on DevNet.',
      },
      {
        href: '/docs/guides/migrate',
        title: 'Move from 0.1 to 0.2',
        blurb: 'What changed, what breaks, and how the two coexist.',
      },
    ],
  },
  {
    id: 'reference',
    title: 'Reference',
    purpose: 'Information oriented. Look one thing up and leave.',
    pages: [
      {
        href: '/docs/reference/payload',
        title: 'Request payload',
        blurb: 'Every field, its type, and whether it is required.',
      },
      {
        href: '/docs/reference/envelope',
        title: 'Security envelope',
        blurb: 'Modes, suites, and what the signature covers.',
      },
      {
        href: '/docs/reference/canonical',
        title: 'Canonical encoding',
        blurb: 'Key order, numbers, text, timestamps, and absent versus empty.',
      },
      {
        href: '/docs/reference/identifier',
        title: 'Identifier derivation',
        blurb: 'The hash, its domain separator, and how to reproduce it.',
      },
      {
        href: '/docs/reference/metadata',
        title: 'Settlement metadata',
        blurb: 'The two keys written on ledger, and where they are attached.',
      },
      {
        href: '/docs/reference/record',
        title: 'Reconciliation record',
        blurb: 'Verdict axes, flags, readiness, and supersession.',
      },
      {
        href: '/docs/reference/carriers',
        title: 'QR, links and NFC',
        blurb: 'The three ways a request travels, and which package owns each.',
      },
      {
        href: '/docs/reference/reason-codes',
        title: 'Reason codes',
        blurb: 'Every rejection a reader can return, and what causes it.',
      },
      {
        href: '/docs/reference/vectors',
        title: 'Conformance vectors',
        blurb: 'The positive and negative cases, and how to run them.',
      },
    ],
  },
  {
    id: 'concepts',
    title: 'Concepts',
    purpose: 'Understanding oriented. Why it is built this way, and what that costs.',
    pages: [
      {
        href: '/docs/concepts/off-ledger',
        title: 'Why the request is off ledger',
        blurb: 'What it costs to write every ask on chain, and who sees it.',
      },
      {
        href: '/docs/concepts/derived-identifier',
        title: 'Why the identifier is derived',
        blurb: 'Determinism, and what changes when one character does.',
      },
      {
        href: '/docs/concepts/who-can-read',
        title: 'Who can read settlement metadata',
        blurb: 'The measured disclosure set, and why it is structural.',
      },
      {
        href: '/docs/concepts/seven-verdicts',
        title: 'Why seven verdicts, not one',
        blurb: 'What a single checkmark hides from a payer.',
      },
      {
        href: '/docs/concepts/no-engine',
        title: 'Why Payvol runs no engine',
        blurb: 'Where execution belongs, and what that costs us.',
      },
    ],
  },
  {
    id: 'operate',
    title: 'Operate',
    purpose: 'For whoever runs it after it works.',
    pages: [
      {
        href: '/docs/operate/versioning',
        title: 'Versioning and deprecation',
        blurb: 'How profiles coexist and how old ones retire.',
      },
      {
        href: '/docs/operate/node-access',
        title: 'Node access and permissions',
        blurb: 'What the observation adapter needs, and what it does not.',
      },
      {
        href: '/docs/operate/retention',
        title: 'Data retention',
        blurb: 'What a record keeps, and why pruning matters.',
      },
      {
        href: '/docs/operate/security',
        title: 'Reporting a security issue',
        blurb: 'Where to send it, and what to expect.',
      },
    ],
  },
];

const REGISTERED = new Set(ROUTE_SEO.map((r) => r.route));

/** The tree, each page marked written when the routes registry has its route. */
export const DOC_SECTIONS: readonly DocSection[] = DECLARED.map((section) => ({
  ...section,
  pages: section.pages.map((page) => ({ ...page, written: REGISTERED.has(page.href) })),
}));

/** Every page that exists, for the sidebar and the link checks. */
export const WRITTEN_PAGES: readonly DocPage[] = DOC_SECTIONS.flatMap((s) =>
  s.pages.filter((p) => p.written),
);

/** Every page in the tree, written or not. */
export const ALL_PAGES: readonly DocPage[] = DOC_SECTIONS.flatMap((s) => s.pages);

/* A verification that cannot fail is worse than none: an empty tree renders a
   documentation home with no documentation and reads as a design choice. */
if (WRITTEN_PAGES.length === 0)
  throw new Error('docs: no page in the tree has a registered route.');
for (const section of DOC_SECTIONS) {
  if (section.pages.length === 0) throw new Error(`docs: section "${section.id}" is empty.`);
  for (const page of section.pages) {
    if (!page.blurb) throw new Error(`docs: "${page.title}" has no blurb.`);
  }
}
