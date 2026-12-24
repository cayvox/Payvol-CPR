/**
 * The navigation, as data, derived from the registries where it can be.
 *
 * WHY THIS FILE EXISTS. The menus were three arrays inside the old header, hand
 * written and unconnected to anything. That is how they came to carry six dead
 * targets: the landing moved to `/products/request` and took its section anchors
 * with it, and `/#spec`, `/#developers`, `/#conformance`, `/#surface`,
 * `/#institutions` and `/#how-it-works` kept pointing at a page that no longer
 * had them. Nothing failed, because a fragment that resolves to nothing scrolls
 * to the top and looks like a design choice.
 *
 * NO DEAD ENTRIES. An entry is here only when its page is built, so Architecture,
 * a Changelog and an SDK reference are absent until somebody writes them.
 * `nav-data.test.ts` checks every target against the built output, fragments
 * included, so an entry cannot be added ahead of its page.
 *
 * Three menus and one plain link, drawn by `components/landing/menu/`. The phone's
 * sheet reads the same data.
 */
import { MODULES } from './product/modules';
import { SOLUTIONS, type Solution } from './product/solutions';
import { DOC_SECTIONS } from './docs/nav';

/** The public repository, named once for the bar, the sheet and the footer. */
export const REPO_URL = 'https://github.com/cayvox/Payvol-CPR';

/** One entry in a menu panel. */
export interface NavLink {
  href: string;
  label: string;
  /** One line. An entry without one is not ready to be in the menu. */
  desc: string;
}

/** A titled run of entries inside one panel. */
export interface NavGroup {
  title: string;
  links: readonly NavLink[];
}

/** The panel's own page: the one link that stands for all its entries. */
export interface NavRail {
  href: string;
  label: string;
}

export interface NavMenu {
  id: string;
  label: string;
  links: readonly NavLink[];
  /** Marked active when the current path is inside this section. */
  match: string | null;
  rail?: NavRail;
  /** A plain link rather than a menu: no panel, no entries. */
  href?: string;
  /** The same entries, titled, for a panel that shows them in columns. */
  groups?: readonly NavGroup[];
}

/** A docs page under its own title, so two places cannot name it differently. */
export function docsLink(href: string): { href: string; label: string } {
  const page = DOC_SECTIONS.flatMap((s) => s.pages).find((p) => p.href === href);
  if (!page) throw new Error(`nav: no docs page at "${href}".`);
  return { href, label: page.title };
}

/** Products, derived so a new module appears here without a second edit. */
const products: NavLink[] = MODULES.map((m) => ({
  href: m.href,
  label: m.name,
  desc: m.line,
}));

/**
 * A situation's one line. The registry's line for the counter says any wallet
 * can pay the code; a wallet has to read the profile first, which is what that
 * page itself says. The menus say it that way too.
 */
const solutionLine = (s: Solution): string =>
  s.id === 'merchant-pos' ? 'One code on a counter, for any wallet that reads it' : s.line;

/** Solutions, derived from the same registry the pages read. */
const solutions: NavLink[] = SOLUTIONS.map((c) => ({
  href: c.href,
  label: c.name,
  desc: solutionLine(c),
}));

/*
 * DEVELOPERS NAMES THE PAGES ITS PICTURES DRAW, two or three to a section, by
 * the titles the docs tree gives them. The rest of the docs is one link away.
 */
const DEV_PAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'get-started': {
    '/docs/quickstart': 'Make one, name it, hand it over.',
    '/docs/install': 'Packages, versions, what each is for.',
    '/docs/read-it-back': 'Check it as a wallet would.',
  },
  guides: {
    '/docs/guides/observe': 'Follow the stream, keep the records.',
    '/docs/guides/localnet': 'On a network you start yourself.',
    '/docs/guides/cbtc': 'Ask, check and match it on DevNet.',
  },
  reference: {
    '/docs/reference/carriers': 'Three ways a request travels.',
    '/docs/reference/reason-codes': 'Every refusal, and what causes it.',
  },
};
const devGroups: NavGroup[] = Object.entries(DEV_PAGES).map(([id, pages]) => {
  const section = DOC_SECTIONS.find((s) => s.id === id);
  if (!section) throw new Error(`nav: no docs section "${id}".`);
  return {
    title: section.title,
    links: Object.entries(pages).map(([href, desc]) => ({ ...docsLink(href), desc })),
  };
});

export const MENUS: readonly NavMenu[] = [
  {
    id: 'products',
    /* The label is "Modules" and the section is still `/products`. The site has
       called these six modules everywhere else since the registry was written:
       the landing's own section is `#modules` under the eyebrow "Modules", and
       `lib/product/modules.ts` is the registry both read. The menu was the last
       place still saying "Products", which made the bar and the page it opens
       onto disagree about what the six things are called. */
    label: 'Modules',
    links: products,
    match: '/products',
    rail: {
      href: '/products',
      label: 'How the six fit together',
    },
  },
  {
    id: 'solutions',
    label: 'Solutions',
    links: solutions,
    match: '/solutions',
    rail: {
      href: '/solutions',
      label: 'See the capability map',
    },
  },
  {
    id: 'developers',
    label: 'Developers',
    groups: devGroups,
    links: devGroups.flatMap((g) => g.links),
    match: '/docs',
    rail: {
      href: '/docs',
      label: 'All documentation',
    },
  },
  { id: 'how', label: 'How it works', links: [], match: null, href: '/#how' },
];

/* A verification that cannot fail is worse than none: an empty menu set renders
   a header with no navigation and reads as a design choice. */
if (MENUS.length === 0) throw new Error('nav: no menus.');
for (const menu of MENUS) {
  if (menu.href) {
    if (menu.links.length > 0) throw new Error(`nav: "${menu.id}" is a link and carries entries.`);
    continue;
  }
  if (menu.links.length === 0) throw new Error(`nav: menu "${menu.id}" has no entries.`);
  for (const link of menu.links) {
    if (!link.desc) throw new Error(`nav: "${link.label}" has no description.`);
  }
}
