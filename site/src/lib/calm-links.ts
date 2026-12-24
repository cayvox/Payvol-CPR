/**
 * What the home page's menus and footer list, read from the site's registries.
 *
 * SIX NAMES A MENU. Each menu is one list short enough to read at a glance, and
 * all three are the same length, so the panel never changes height. The rest of
 * a section is one link away: the picture's caption opens its own page.
 *
 * Kept apart from `calm-nav.ts` so that no registry travels to the browser.
 */
import { MENUS, REPO_URL, docsLink, type NavMenu } from './nav-data';
import { MODULES, NOT_BUILT, isBuilt } from './product/modules';
import { SOLUTIONS } from './product/solutions';

/** How many names a menu holds. */
export const MENU_LENGTH = 6;

export interface CalmLink {
  href: string;
  label: string;
  /** Read on from the name, in grey: "Request asks". */
  more?: string;
  /** What the page is about, in one line. */
  desc?: string;
}

export interface CalmMenu {
  id: string;
  label: string;
  links: readonly CalmLink[];
  /** The section's own page: the picture and its caption open it. */
  overview: { href: string; label: string };
}

/** What each module does in the story, or that nobody has built it yet. */
const moduleLinks: CalmLink[] = MODULES.map((m) => ({
  href: m.href,
  label: m.name,
  desc: m.line,
  more: isBuilt(m) ? m.moment : `is ${NOT_BUILT.toLowerCase()}`,
}));

/** The first pages of every titled group, so each part of the docs is reached. */
function fromGroups(menu: NavMenu): CalmLink[] {
  const groups = menu.groups ?? [];
  const each = Math.ceil(MENU_LENGTH / groups.length);
  return groups.flatMap((g) => g.links.slice(0, each)).slice(0, MENU_LENGTH);
}

function linksOf(menu: NavMenu): CalmLink[] {
  if (menu.id === 'products') return moduleLinks;
  const links = menu.groups ? fromGroups(menu) : menu.links;
  return links.map(({ href, label, desc }) => ({ href, label, desc }));
}

export const CALM_MENUS: readonly CalmMenu[] = MENUS.filter((m) => !m.href).map((menu) => {
  if (!menu.rail) throw new Error(`calm-links: menu "${menu.id}" has no page of its own.`);
  const links = linksOf(menu);
  if (links.length !== MENU_LENGTH) {
    throw new Error(`calm-links: "${menu.id}" lists ${links.length} pages, not ${MENU_LENGTH}.`);
  }
  return { id: menu.id, label: menu.label, links, overview: menu.rail };
});

/** The entries of the bar that are one page rather than a menu. */
export const CALM_PAGES: readonly CalmLink[] = MENUS.flatMap((m) =>
  m.href ? [{ href: m.href, label: m.label }] : [],
);

export const APP_LINK: CalmLink = { href: '/app', label: 'Launch app' };
export const REPO_LINK: CalmLink = { href: REPO_URL, label: 'GitHub' };
export const NPM_LINK: CalmLink = {
  href: 'https://www.npmjs.com/package/@payvol/core',
  label: 'npm',
};

export interface FootGroup {
  id: string;
  title: string;
  links: readonly CalmLink[];
}

const named = ({ href, name }: { href: string; name: string }): CalmLink => ({ href, label: name });

/** The whole site, for the foot of the page and for a reader without JavaScript. */
export const FOOT_GROUPS: readonly FootGroup[] = [
  { id: 'modules', title: 'Modules', links: MODULES.map(named) },
  { id: 'solutions', title: 'Solutions', links: SOLUTIONS.map(named) },
  {
    id: 'developers',
    title: 'Developers',
    links: [
      { href: '/docs', label: 'Documentation' },
      docsLink('/docs/quickstart'),
      docsLink('/docs/install'),
      { href: '/app/verify', label: 'Verify a request' },
      REPO_LINK,
    ],
  },
  {
    id: 'project',
    title: 'Project',
    links: [
      ...CALM_PAGES,
      APP_LINK,
      { href: '/brand', label: 'Brand' },
      { href: '/licenses', label: 'Licenses' },
      { href: 'mailto:info@cayvox.com', label: 'Contact' },
    ],
  },
];

/** `rel` for a link that leaves the site. */
export const relFor = (href: string): string | undefined =>
  href.startsWith('http') ? 'noopener' : undefined;
