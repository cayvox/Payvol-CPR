/**
 * The navigation, as data, derived from the registries where it can be.
 *
 * WHY THIS FILE EXISTS. The menus were three arrays inside `Header.astro`, hand
 * written and unconnected to anything. That is how they came to carry six dead
 * targets: the landing moved to `/products/request` and took its section anchors
 * with it, and `/#spec`, `/#developers`, `/#conformance`, `/#surface`,
 * `/#institutions` and `/#how-it-works` kept pointing at a page that no longer
 * had them. Nothing failed, because a fragment that resolves to nothing scrolls
 * to the top and looks like a design choice.
 *
 * `nav.test.ts` now checks every target against the built output, fragments
 * included.
 *
 * NO DEAD ENTRIES, and that rule bites twice now. The messaging brief asked for
 * an SDK reference, Architecture, Diagrams, a Changelog, About, Contact and a
 * GitHub link. The design package's site map then asked for Architecture,
 * Diagrams and Changelog again, in the Developers and Resources panels. None of
 * them is here, because none of them has a page, and the package ships no mock
 * for any of the three either: they are named in a menu list and drawn nowhere.
 * The repository is also private, so a GitHub entry would be a dead link for
 * every visitor rather than a missing page.
 *
 * Each omission is listed in the build log for the operator, because "add the
 * page" and "drop the entry" are different decisions and neither is mine.
 * `nav-data.test.ts` checks every remaining target against the built output,
 * fragments included, so an entry cannot be added ahead of its page.
 *
 * The Products and Solutions panels get a right rail, which is the one new
 * layout in this change. Everything else is the existing mechanism with
 * different data.
 */
import { MODULES } from './product/modules';
import { SOLUTIONS } from './product/solutions';

/** One entry in a menu panel. */
export interface NavLink {
  href: string;
  label: string;
  /** One line. An entry without one is not ready to be in the menu. */
  desc: string;
  /** A name from brand/icons. `Icon.astro` throws at build on an unknown one. */
  icon: string;
}

/** The panel's right rail: one destination that frames the column beside it. */
export interface NavRail {
  href: string;
  label: string;
  desc: string;
}

export interface NavMenu {
  id: string;
  label: string;
  links: readonly NavLink[];
  /** Marked active when the current path is inside this section. */
  match: string | null;
  rail?: NavRail;
  /**
   * Named in the bar, not openable, and marked `soon`.
   *
   * A `soon` menu carries NO links, and the invariant below enforces that
   * rather than leaving it to whoever edits this file. The alternative was a
   * panel that opens onto entries a visitor cannot use, which is the dead
   * target this file's header exists to prevent, wearing a different hat.
   */
  soon?: true;
}

/** Products, derived so a new module appears here without a second edit. */
const products: NavLink[] = MODULES.map((m) => ({
  href: m.href,
  label: m.name,
  desc: m.line,
  icon: m.icon,
}));

/** Solutions, derived from the same registry the pages read. */
const solutions: NavLink[] = SOLUTIONS.map((c) => ({
  href: c.href,
  label: c.name,
  desc: c.line,
  icon: c.icon,
}));

/*
 * DEVELOPERS AND RESOURCES CARRY NO ENTRIES, and that is the whole change.
 *
 * Both are `soon`: named in the bar so a reader knows they are coming, not
 * openable, and marked. Their entries are deleted rather than commented out,
 * because a commented list is a list somebody uncomments without re-checking
 * whether the targets still exist -- which is exactly how the six dead
 * fragments in this file's header came to ship.
 *
 * Three of the seven entries pointed at routes this change deletes anyway
 * (`/spec`, `/app/spec`, `/app/proof`). Three of the other four are recorded
 * here so the work is not lost when the menus open again; the fourth, Evidence,
 * pointed at a page ADR-0121 deleted:
 *
 *   Quickstart          /products/request#developers
 *   Build a request     /app/request
 *   Verify a request    /app/verify
 *   How it works        /how-it-works
 *
 * Restoring one means checking its target against the built output first;
 * `nav-data.test.ts` does that for whatever is in `MENUS`, and cannot do it for
 * a comment.
 */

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
      desc: 'One payment moves through them in order. Each installs on its own.',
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
      desc: 'Which module carries which situation, and how much of the suite each one does.',
    },
  },
  { id: 'developers', label: 'Developers', links: [], match: null, soon: true },
  { id: 'resources', label: 'Resources', links: [], match: null, soon: true },
];

/* A verification that cannot fail is worse than none: an empty menu set renders
   a header with no navigation and reads as a design choice. */
if (MENUS.length === 0) throw new Error('nav: no menus.');
for (const menu of MENUS) {
  if (menu.soon) {
    /* Both directions, because either one alone is a menu that lies: entries
       behind a button nobody can press, or a `soon` mark on a menu that opens. */
    if (menu.links.length > 0) {
      throw new Error(`nav: menu "${menu.id}" is marked soon and still carries entries.`);
    }
    continue;
  }
  if (menu.links.length === 0) throw new Error(`nav: menu "${menu.id}" has no entries.`);
  for (const link of menu.links) {
    if (!link.desc) throw new Error(`nav: "${link.label}" has no description.`);
  }
}
