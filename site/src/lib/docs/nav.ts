/**
 * The documentation tree: five sections, each page with its title and the one
 * line that says what it answers.
 *
 * A page is in the tree when it exists. The build stops when a page here has no
 * entry in the routes registry, or when the registry has a docs route the tree
 * forgot, so the sidebar, the index, the menu and the sitemap list the same set.
 */
import { ROUTE_SEO } from '../seo/routes';

export interface DocPage {
  href: string;
  title: string;
  /** What the page answers, in one line. */
  blurb: string;
}

export interface DocSection {
  id: string;
  title: string;
  /** What this section is for. */
  purpose: string;
  pages: readonly DocPage[];
}

export const DOC_SECTIONS: readonly DocSection[] = [
  {
    id: 'get-started',
    title: 'Get started',
    purpose:
      'Four short pages, in order. At the end you have made a request, read one back and seen one paid.',
    pages: [
      {
        href: '/docs/quickstart',
        title: 'Your first request',
        blurb: 'Make a request, give it its identifier, and hand it over.',
      },
      {
        href: '/docs/install',
        title: 'Install',
        blurb: 'Four packages on npm, and which one you need.',
      },
      {
        href: '/docs/read-it-back',
        title: 'Read it back',
        blurb: 'What a request asks for, and what checking it does not tell you.',
      },
      {
        href: '/docs/watch-a-settlement',
        title: 'Watch a settlement',
        blurb: 'Read a real captured payment and match it to its request.',
      },
    ],
  },
  {
    id: 'guides',
    title: 'Guides',
    purpose: 'You know what you want to do. These say how.',
    pages: [
      {
        href: '/docs/guides/invoice',
        title: 'Send a request with an invoice',
        blurb: 'Put a way to pay in the email your billing system already sends.',
      },
      {
        href: '/docs/guides/wallet',
        title: 'Support requests in a wallet',
        blurb: 'Read a request, show it properly, and refuse the ones you should.',
      },
      {
        href: '/docs/guides/observe',
        title: 'Observe settlements on your node',
        blurb: 'Turn ledger updates into records that outlive the ledger’s memory.',
      },
      {
        href: '/docs/guides/reconcile',
        title: 'Reconcile against your invoices',
        blurb: 'Find the invoice a payment belongs to, and what still needs a person.',
      },
      {
        href: '/docs/guides/exceptions',
        title: 'Handle the exceptions',
        blurb: 'Short, late, twice, elsewhere: what each looks like and what to do.',
      },
      {
        href: '/docs/guides/localnet',
        title: 'A payment end to end on LocalNet',
        blurb: 'The whole way on a network you start yourself.',
      },
      {
        href: '/docs/guides/cbtc',
        title: 'Accept CBTC',
        blurb: 'Ask for a CBTC payment, let the payer check it, and match it on DevNet.',
      },
      {
        href: '/docs/guides/migrate',
        title: 'Move from 0.1 to 0.2',
        blurb: 'What changes, what breaks, and how the two live side by side.',
      },
    ],
  },
  {
    id: 'reference',
    title: 'Reference',
    purpose: 'Look one thing up and leave.',
    pages: [
      {
        href: '/docs/reference/payload',
        title: 'Request payload',
        blurb: 'Every field of both profiles, and what each one accepts.',
      },
      {
        href: '/docs/reference/envelope',
        title: 'Security envelope',
        blurb: 'What a signature has to cover, and what nobody can check yet.',
      },
      {
        href: '/docs/reference/canonical',
        title: 'Canonical encoding',
        blurb: 'The one way to write a request down, byte for byte.',
      },
      {
        href: '/docs/reference/identifier',
        title: 'Identifier derivation',
        blurb: 'The hash, what goes into it, and how to work it out yourself.',
      },
      {
        href: '/docs/reference/metadata',
        title: 'Settlement metadata',
        blurb: 'The two keys a payment carries, and where they survive.',
      },
      {
        href: '/docs/reference/record',
        title: 'Reconciliation record',
        blurb: 'Five answers, six flags, and how close to closing.',
      },
      {
        href: '/docs/reference/carriers',
        title: 'QR, links and NFC',
        blurb: 'Three ways to hand over the same line.',
      },
      {
        href: '/docs/reference/reason-codes',
        title: 'Reason codes',
        blurb: 'Every refusal by name, and what causes it.',
      },
      {
        href: '/docs/reference/vectors',
        title: 'Conformance vectors',
        blurb: 'The cases every implementation has to answer the same way.',
      },
    ],
  },
  {
    id: 'concepts',
    title: 'Concepts',
    purpose: 'Why it is built this way, and what that costs.',
    pages: [
      {
        href: '/docs/concepts/off-ledger',
        title: 'Why the request is off ledger',
        blurb: 'Asking is not paying, so it does not have to be written there.',
      },
      {
        href: '/docs/concepts/derived-identifier',
        title: 'Why the identifier is derived',
        blurb: 'Nobody hands out numbers. Everyone works out the same one.',
      },
      {
        href: '/docs/concepts/who-can-read',
        title: 'Who can see a payment',
        blurb: 'The payer, the payee and the registry. For Canton Coin, everybody.',
      },
      {
        href: '/docs/concepts/seven-verdicts',
        title: 'Why seven verdicts, not one',
        blurb: 'What a single green tick would hide from a payer.',
      },
      {
        href: '/docs/concepts/no-engine',
        title: 'Why Payvol runs no engine',
        blurb: 'Nothing of ours stands between the payer and the ledger.',
      },
      {
        href: '/docs/concepts/compared',
        title: 'Next to other payment links',
        blurb: 'Bitcoin, Ethereum, Solana and Stellar have one too. What is different here.',
      },
    ],
  },
  {
    id: 'operate',
    title: 'Operate',
    purpose: 'For whoever keeps it running.',
    pages: [
      {
        href: '/docs/operate/versioning',
        title: 'Versioning and deprecation',
        blurb: 'Two version numbers, and which one to look at.',
      },
      {
        href: '/docs/operate/node-access',
        title: 'Node access and permissions',
        blurb: 'What reading payments needs from your node, and what it never needs.',
      },
      {
        href: '/docs/operate/retention',
        title: 'Data retention',
        blurb: 'What to keep, for when the node no longer has it.',
      },
      {
        href: '/docs/operate/security',
        title: 'Reporting a security issue',
        blurb: 'Tell us privately. Here is where, and what to put in it.',
      },
    ],
  },
];

/** Every page, in reading order: the order the sidebar and "next" follow. */
export const ALL_PAGES: readonly DocPage[] = DOC_SECTIONS.flatMap((s) => s.pages);

const inTree = ALL_PAGES.map((p) => p.href);
const registered = ROUTE_SEO.map((r) => r.route).filter((r) => r.startsWith('/docs/'));
const unknown = [
  ...inTree.filter((href) => !registered.includes(href)).map((href) => `${href} has no route`),
  ...registered
    .filter((href) => !inTree.includes(href))
    .map((href) => `${href} is not in the tree`),
];
if (unknown.length > 0) throw new Error(`docs: ${unknown.join('; ')}.`);

export interface DocPlace {
  section: DocSection;
  page: DocPage;
  previous?: DocPage;
  next?: DocPage;
}

/** Where a page stands: its section, and the pages before and after it. */
export function docPlace(href: string): DocPlace {
  const section = DOC_SECTIONS.find((s) => s.pages.some((p) => p.href === href));
  const at = inTree.indexOf(href);
  if (!section || at === -1) throw new Error(`docs: "${href}" is not in the tree.`);
  return { section, page: ALL_PAGES[at]!, previous: ALL_PAGES[at - 1], next: ALL_PAGES[at + 1] };
}

export const sectionOf = (href: string): DocSection => docPlace(href).section;
