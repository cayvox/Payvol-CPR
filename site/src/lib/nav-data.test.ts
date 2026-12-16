/**
 * Every navigation target resolves, fragments included.
 *
 * WHAT WENT WRONG WITHOUT THIS. The menus carried six dead targets and nothing
 * noticed. `/#spec`, `/#developers`, `/#conformance`, `/#surface`,
 * `/#institutions` and `/#how-it-works` all pointed at sections that had moved
 * to `/products/request` when the landing was reorganised. A fragment that
 * resolves to nothing does not 404: the browser scrolls to the top of the page
 * and the reader assumes that is what the link meant.
 *
 * The review kit's link check missed them too, because it strips the fragment
 * before resolving. That is the gap this closes: the FRAGMENT is checked against
 * the target page's own ids, not just the path.
 *
 * Reads `site/dist`, so it checks what shipped rather than what the source
 * intends. It skips itself when there is no build, because a test that silently
 * passes on a missing build is worse than one that says why it could not run.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MENUS } from './nav-data';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
const built = existsSync(DIST);

function routes(): Set<string> {
  const out = new Set<string>();
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const full = join(dir, e);
      if (statSync(full).isDirectory()) walk(full);
      else if (e === 'index.html') {
        const rel = relative(DIST, dirname(full));
        out.add(rel === '' ? '/' : `/${rel}`);
      }
    }
  };
  walk(DIST);
  return out;
}

const ROUTES = built ? routes() : new Set<string>();
const htmlOf = (route: string) =>
  readFileSync(join(DIST, route === '/' ? '' : route, 'index.html'), 'utf8');

const ALL_LINKS = MENUS.flatMap((m) => [
  ...m.links.map((l) => ({ menu: m.id, label: l.label, href: l.href })),
  ...(m.rail ? [{ menu: m.id, label: m.rail.label, href: m.rail.href }] : []),
]);

describe('the navigation data is well formed', () => {
  it('every entry has a label, an href and a description', () => {
    for (const menu of MENUS) {
      for (const link of menu.links) {
        expect(link.label.length, `${menu.id}`).toBeGreaterThan(1);
        expect(link.href.startsWith('/'), `${link.label} is not an internal path`).toBe(true);
        expect(link.desc.length, `${link.label} has no description`).toBeGreaterThan(10);
      }
    }
  });

  it('no two entries in one menu point at the same place', () => {
    for (const menu of MENUS) {
      const hrefs = menu.links.map((l) => l.href);
      expect(new Set(hrefs).size, `${menu.id} repeats a target`).toBe(hrefs.length);
    }
  });

  it('found links to check', () => {
    expect(ALL_LINKS.length).toBeGreaterThan(10);
  });
});

describe.skipIf(!built)('every navigation target resolves in the build', () => {
  it('the route set was read, so these assertions are not vacuous', () => {
    expect(ROUTES.size).toBeGreaterThan(5);
  });

  it.each(ALL_LINKS.map((l) => [`${l.menu}: ${l.label}`, l.href]))('%s resolves', (_name, href) => {
    const [path] = href.split('#');
    const route = (path || '/').replace(/\/$/, '') || '/';
    expect(ROUTES, `${href} points at no built route`).toContain(route);
  });

  it.each(
    ALL_LINKS.filter((l) => l.href.includes('#')).map((l) => [`${l.menu}: ${l.label}`, l.href]),
  )('%s has a fragment that exists on the target page', (_name, href) => {
    const [path, fragment] = href.split('#');
    const route = (path || '/').replace(/\/$/, '') || '/';
    const html = htmlOf(route);
    // The failure this catches: a fragment that resolves to nothing scrolls to
    // the top and looks deliberate.
    expect(
      html.includes(`id="${fragment}"`),
      `${href} points at #${fragment}, which ${route} does not have`,
    ).toBe(true);
  });
});

/*
 * THE SAME BUG, EVERYWHERE ELSE.
 *
 * Fixing the menus was not enough. The footer carried six more dead fragments,
 * and so did the hero, the app shell and two app screens: eleven in total,
 * all pointing at sections that moved to `/products/request` when the landing
 * was reorganised. The menu-only check would have passed while the footer under
 * it was broken, so the gate is site wide.
 */
describe.skipIf(!built)('every internal fragment link on the site resolves', () => {
  const pages = [...ROUTES].map((route) => ({ route, html: htmlOf(route) }));

  it('found pages to check', () => {
    expect(pages.length).toBeGreaterThan(5);
  });

  it('the check can fail', () => {
    // A page that does not define #definitely-not-here proves the matcher works.
    expect(pages[0]!.html.includes('id="definitely-not-here"')).toBe(false);
  });

  it('no anchor points at a fragment its target page does not have', () => {
    const byRoute = new Map(pages.map((p) => [p.route, p.html]));
    const dead: string[] = [];
    for (const { route, html } of pages) {
      for (const m of html.matchAll(/<a\b[^>]*href="([^"]*#[^"]+)"/g)) {
        const href = m[1] as string;
        if (/^https?:/.test(href)) continue;
        const [path, fragment] = href.split('#');
        const target = (path || route).replace(/\/$/, '') || '/';
        const targetHtml = byRoute.get(target);
        if (targetHtml === undefined) {
          dead.push(`${route}: ${href} points at no built route`);
          continue;
        }
        if (!targetHtml.includes(`id="${fragment}"`)) {
          dead.push(`${route}: ${href} points at #${fragment}, which ${target} does not have`);
        }
      }
    }
    expect(dead, `dead fragment links:\n  ${dead.join('\n  ')}`).toEqual([]);
  });
});
