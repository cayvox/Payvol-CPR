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
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createReadStream, readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { dirname, extname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WebDriver } from 'selenium-webdriver';

import { CALM_PAGES } from './calm-links';
import { MENUS, docsLink } from './nav-data';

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

describe('names', () => {
  it('a docs page has one name, and a page that is not there has none', () => {
    const menu = MENUS.flatMap((m) => m.links).find((l) => l.href === '/docs/quickstart');
    expect(docsLink('/docs/quickstart').label).toBe(menu?.label);
    expect(() => docsLink('/docs/nowhere')).toThrow();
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

/*
 * AND THE READER ARRIVES. A fragment can exist and still not be reached: a
 * smooth scroll begun while the page loads was cancelled by the next layout, so
 * a link in the bar stopped at the top of the home page about half the time. Only a browser shows that, and only over several tries.
 */
describe.skipIf(!built)('in a browser', () => {
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.svg': 'image/svg+xml',
  };
  let server: Server | null = null;
  let driver: WebDriver | null = null;
  let origin = '';

  beforeAll(async () => {
    server = createServer((req, res) => {
      const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname));
      let file = join(DIST, path);
      if (existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
      if (!file.startsWith(DIST) || !existsSync(file)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      createReadStream(file).pipe(res);
    });
    await new Promise<void>((resolve) => server?.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    origin = typeof address === 'object' && address ? `http://127.0.0.1:${address.port}` : '';

    const { Builder } = await import('selenium-webdriver');
    const chrome = (await import('selenium-webdriver/chrome.js')).default;
    const chromedriver = (await import('chromedriver')).default;
    const options = new chrome.Options();
    options.addArguments('--headless=new', '--no-sandbox', '--window-size=1440,900');
    const binary = process.env['PAYVOL_CHROME_BIN'];
    if (binary) options.setChromeBinaryPath(binary);
    driver = await new Builder()
      .forBrowser('chrome')
      .setChromeOptions(options)
      .setChromeService(new chrome.ServiceBuilder(chromedriver.path))
      .build();
  }, 300_000);

  afterAll(async () => {
    if (driver) await driver.quit();
    await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  });

  it('every page that offers something to copy copies it, once', async () => {
    /* Eleven pages had the install line and nobody listening to its button. */
    const pages = [...ROUTES].filter((r) => htmlOf(r).includes(' data-copy="'));
    expect(pages.length).toBeGreaterThan(20);
    const wrong: string[] = [];
    for (const page of pages) {
      await driver!.get(`${origin}${page}`);
      const [asked, got] = await driver!.executeAsyncScript<[string[], string[]]>(`
        const done = arguments[0];
        const got = [];
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { got.push(t); } } });
        const all = [...document.querySelectorAll('button[data-copy]')].filter((b) => b.dataset.copy);
        const asked = all.map((b) => b.dataset.copy);
        for (const b of all) b.click();
        setTimeout(() => done([asked, got]), 50);
      `);
      if (asked.join() !== got.join()) wrong.push(page);
    }
    expect(wrong).toEqual([]);
  }, 60_000);

  const HOW = CALM_PAGES[0]!.href;
  it('a link into another page arrives, ten times out of ten', async () => {
    const tops: number[] = [];
    for (let i = 0; i < 10; i++) {
      await driver!.get(`${origin}/brand`);
      await driver!.executeScript(
        `document.querySelector('[data-calm-nav] a[href="${HOW}"]').click();`,
      );
      await driver!.wait(
        () =>
          driver!.executeScript<boolean>(
            `return location.pathname === '/' && document.readyState === 'complete';`,
          ),
        10_000,
      );
      await driver!.sleep(400);
      tops.push(
        await driver!.executeScript<number>(
          `return document.querySelector(location.hash).getBoundingClientRect().top;`,
        ),
      );
    }
    expect(tops.filter((top) => top < 0 || top > 120)).toEqual([]);
  }, 60_000);
});
