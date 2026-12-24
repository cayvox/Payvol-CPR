/**
 * The search surface, asserted against what shipped.
 *
 * WHY THIS IS A TEST AND NOT A CHECKLIST. Every item here was a thing nobody
 * could have noticed by looking: a description shared by two pages, an
 * `og:image` that resolved relatively, a route added without a title, a card
 * file at the wrong size. All of them render fine and all of them are only
 * visible in a search result or an unfurled link, which is to say after it is
 * too late.
 *
 * IT READS `dist`, for the same reason `code-samples.test.ts` does: a page can
 * render something its source does not obviously say. The registry assertions
 * run without a build; the rendered ones skip when there is no `dist`.
 */
import { describe, expect, it } from 'vitest';
import { versionOf } from '../product/publication';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ROUTE_SEO,
  INDEXABLE,
  NOT_FOUND,
  ORIGIN,
  ogName,
  ogUrl,
  seoFor,
  seoForPath,
} from './routes';
import { trailOf } from '../docs/trail';
import { graphFor } from './jsonld';

const HERE = dirname(fileURLToPath(import.meta.url));
const SITE = join(HERE, '..', '..', '..');
const DIST = join(SITE, 'dist');
const built = existsSync(DIST);

/** `dist/products/verify/index.html` reads back as `/products/verify`. */
function builtRoutes(dir = DIST, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) builtRoutes(full, out);
    else if (entry === 'index.html') {
      const rel = relative(DIST, dirname(full)).replaceAll('\\', '/');
      out.push(rel === '' ? '/' : `/${rel}`);
    }
  }
  return out;
}

const html = (route: string) =>
  readFileSync(join(DIST, route === '/' ? 'index.html' : `${route.slice(1)}/index.html`), 'utf8');

const meta = (page: string, attr: 'name' | 'property', key: string) =>
  new RegExp(`<meta ${attr}="${key}" content="([^"]*)"`).exec(page)?.[1] ?? null;

describe('the registry itself', () => {
  it('has an entry for every route and no duplicates', () => {
    const routes = ROUTE_SEO.map((r) => r.route);
    expect(new Set(routes).size, 'a route is listed twice').toBe(routes.length);
    expect(ROUTE_SEO.length).toBeGreaterThan(20);
  });

  it('carries no em dash and no en dash anywhere', () => {
    /* The maintainer's rule, and it is not cosmetic: both characters are mangled by
       enough preview crawlers and search snippets that the copy reads worse
       with them than without. Checked on the SOURCE too, so a comment cannot
       reintroduce one that a later edit copies into a string. */
    for (const entry of ROUTE_SEO) {
      expect(entry.title, `${entry.route} title has a dash`).not.toMatch(/[–—]/);
      expect(entry.description, `${entry.route} description has a dash`).not.toMatch(/[–—]/);
    }
    for (const file of ['routes.ts', 'jsonld.ts']) {
      const src = readFileSync(join(HERE, file), 'utf8');
      expect(src, `${file} contains an em dash or en dash`).not.toMatch(/[–—]/);
    }
  });

  it('gives every route its own title and its own description', () => {
    const titles = ROUTE_SEO.map((r) => r.title);
    const descriptions = ROUTE_SEO.map((r) => r.description);
    expect(new Set(titles).size, 'two routes share a title').toBe(titles.length);
    expect(new Set(descriptions).size, 'two routes share a description').toBe(descriptions.length);
  });

  it('keeps titles and descriptions inside the lengths a result will show', () => {
    for (const entry of ROUTE_SEO) {
      expect(
        entry.title.length,
        `${entry.route} title is ${entry.title.length} chars`,
      ).toBeLessThanOrEqual(62);
      expect(entry.title.length).toBeGreaterThan(15);
      const d = entry.description.length;
      expect(d, `${entry.route} description is ${d} chars`).toBeLessThanOrEqual(170);
      expect(d, `${entry.route} description is ${d} chars`).toBeGreaterThanOrEqual(110);
    }
  });

  it('puts every query term in the title and the description', () => {
    /* A low bar on purpose. It catches a title that drifted away from its own
       page; it is not a ranking model and does not pretend to be one. */
    for (const entry of ROUTE_SEO) {
      const title = entry.title.toLowerCase();
      const description = entry.description.toLowerCase();
      for (const term of entry.query.split(' ').filter((t) => t.length > 3)) {
        const stem = term.replace(/(ing|ion|s)$/, '');
        expect(
          title.includes(stem) || description.includes(stem),
          `"${term}" from the query "${entry.query}" is in neither the title nor the description of ${entry.route}`,
        ).toBe(true);
      }
    }
  });

  it('fails loudly on a route it does not know', () => {
    expect(() => seoFor('/nope')).toThrow(/no entry for route/);
  });

  it('normalises a trailing slash rather than throwing on it', () => {
    expect(seoForPath('/products/request/').route).toBe('/products/request');
    expect(seoForPath('/').route).toBe('/');
  });

  it('points every social image at an absolute url', () => {
    for (const entry of ROUTE_SEO) expect(ogUrl(entry)).toMatch(/^https:\/\/payvol\.xyz\/social\//);
  });
});

describe('the social cards exist and are the size the tags claim', () => {
  it('no two routes show the same card, and no card is left over', () => {
    /* Thirty pages once previewed as another page: the name was written by hand. */
    const cards = ROUTE_SEO.map((entry) => `${ogName(entry.route)}.png`);
    expect(new Set(cards).size).toBe(cards.length);
    expect(readdirSync(join(SITE, 'public', 'social', 'og')).sort()).toEqual(cards.sort());
  });

  it('has a 1200x630 png for every route', () => {
    for (const entry of ROUTE_SEO) {
      const file = join(SITE, 'public', 'social', 'og', `${ogName(entry.route)}.png`);
      expect(
        existsSync(file),
        `no card for ${entry.route} at social/og/${ogName(entry.route)}.png`,
      ).toBe(true);
      /* PNG header: width and height are two big-endian uint32 at byte 16.
         A card at the wrong size is a broken preview on every platform that
         trusts og:image:width, and the first run of the generator produced
         exactly that. */
      const header = readFileSync(file).subarray(16, 24);
      expect([header.readUInt32BE(0), header.readUInt32BE(4)], `${entry.route} card`).toEqual([
        1200, 630,
      ]);
    }
  });
});

describe('the structured data claims only what it can', () => {
  const graph = JSON.parse(graphFor(seoFor('/'))) as {
    '@graph': { '@type': string; [k: string]: unknown }[];
  };
  const typed = (t: string) => graph['@graph'].find((n) => n['@type'] === t);

  it('carries Organization, WebSite and SoftwareApplication', () => {
    for (const t of ['Organization', 'WebSite', 'SoftwareApplication', 'WebPage']) {
      expect(typed(t), `${t} is missing from the graph`).toBeDefined();
    }
  });

  it('omits the search action, because there is no search', () => {
    expect(JSON.stringify(graph)).not.toContain('SearchAction');
    expect(JSON.stringify(graph)).not.toContain('potentialAction');
  });

  it('claims no rating and no version it cannot back', () => {
    const json = JSON.stringify(graph);
    expect(json, 'aggregateRating on a product with no ratings').not.toContain('aggregateRating');
    expect(json, 'a downloadUrl naming one of four packages as THE download').not.toContain(
      'downloadUrl',
    );
    /*
     * `softwareVersion` USED TO BE FORBIDDEN HERE, on the reasoning that the
     * packages were 0.0.0 so any version named would be untrue. They are on the
     * registry now, so the premise expired rather than the rule being relaxed.
     * What replaces it is a check that the value is the real one.
     */
    expect(typed('SoftwareApplication')?.softwareVersion, 'the version is not the manifest').toBe(
      versionOf('@payvol/core'),
    );
    /* Only pages a signed-out visitor can open: the packages, and the public repository. */
    const sameAs = typed('SoftwareApplication')?.sameAs as string[];
    expect(sameAs).toHaveLength(5);
    for (const url of sameAs)
      expect(url).toMatch(
        /^https:\/\/(www\.npmjs\.com\/package\/@payvol\/\w+|github\.com\/cayvox\/Payvol-CPR)$/,
      );
  });

  it('names Cayvox Labs as the author of Payvol', () => {
    expect(typed('Organization')?.name).toBe('Cayvox Labs');
    expect(typed('SoftwareApplication')?.name).toBe('Payvol');
    /* Its own site, and not the product's. */
    expect(typed('Organization')?.url).toBe('https://cayvox.com');
  });
});

describe.skipIf(!built)('what actually shipped', () => {
  /*
   * `/app` USED TO BE FILTERED OUT HERE, because it was a redirect: Astro
   * emitted a noindex meta-refresh document at that path, which is a built file
   * that is not a route and would have failed the registry check below.
   *
   * It is a real page now (September 2026 SEO audit, SEO-03), so the exemption
   * is gone and `/app` is held to the same rules as every other route. If the
   * redirect ever comes back, this assertion is what will notice.
   */
  const routes = builtRoutes();

  it('every built route is in the registry, and every entry built', () => {
    const known = new Set(ROUTE_SEO.map((r) => r.route));
    const unknown = routes.filter((r) => !known.has(r));
    expect(unknown, `built but not in the SEO registry: ${unknown.join(', ')}`).toEqual([]);

    const builtSet = new Set(routes);
    const missing = ROUTE_SEO.filter((r) => !builtSet.has(r.route)).map((r) => r.route);
    expect(missing, `in the registry but did not build: ${missing.join(', ')}`).toEqual([]);
  });

  it('renders the registry title and description, not a page literal', () => {
    for (const route of routes) {
      const page = html(route);
      const entry = seoFor(route);
      const title = /<title>([^<]*)<\/title>/.exec(page)?.[1];
      expect(title, `${route} title`).toBe(entry.title);
      expect(meta(page, 'name', 'description'), `${route} description`).toBe(entry.description);
    }
  });

  it('carries a canonical that matches the route it was built at', () => {
    for (const route of routes) {
      const canonical = /<link rel="canonical" href="([^"]*)"/.exec(html(route))?.[1];
      expect(canonical, `${route} canonical`).toBe(
        route === '/' ? `${ORIGIN}/` : `${ORIGIN}${route}`,
      );
    }
  });

  it('carries absolute Open Graph and Twitter images on every route', () => {
    for (const route of routes) {
      const page = html(route);
      const entry = seoFor(route);
      expect(meta(page, 'property', 'og:image'), `${route} og:image`).toBe(ogUrl(entry));
      expect(meta(page, 'name', 'twitter:image'), `${route} twitter:image`).toBe(ogUrl(entry));
      expect(meta(page, 'name', 'twitter:card')).toBe('summary_large_image');
      expect(meta(page, 'property', 'og:title')).toBe(entry.title);
      expect(meta(page, 'name', 'twitter:title')).toBe(entry.title);
      expect(meta(page, 'property', 'og:image:width')).toBe('1200');
      expect(meta(page, 'property', 'og:image:height')).toBe('630');
    }
  });

  it('carries structured data on every indexable route and none on a noindex one', () => {
    for (const route of routes) {
      const page = html(route);
      const hasJsonLd = page.includes('application/ld+json');
      const indexable = seoFor(route).indexable;
      expect(hasJsonLd, `${route} json-ld presence`).toBe(indexable);
      if (indexable) {
        const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)?.[1];
        expect(() => JSON.parse(block ?? ''), `${route} json-ld does not parse`).not.toThrow();
      }
    }
  });

  it('carries a robots tag only where the registry says it should, and robots.txt agrees', () => {
    /* The tag says one thing on an open page: a result may show its card at full
       size. Keyed on the registry, so a route that is closed has to say so. */
    for (const route of routes) {
      const robots = meta(html(route), 'name', 'robots');
      if (seoFor(route).indexable)
        expect(robots, `${route} robots`).toBe('max-image-preview:large');
      else expect(robots, `${route} is missing noindex`).toContain('noindex');
    }

    /*
     * THE PROSE IN robots.txt IS ASSERTED HERE, in the same test as the tag it
     * describes, because the two drifted apart exactly once and nothing caught
     * it. `robots.txt` went on telling crawlers that "the /app routes carry
     * noindex in their own markup" for the whole time after those four routes
     * were opened up and put in the sitemap. Every other check passed, because
     * a comment is not a directive: `Allow: /` was correct, the sitemap was
     * correct, and only the explanation was false.
     *
     * A stale comment in a file crawlers read is not cosmetic. It is the file
     * whose whole job is telling an automated reader what this site intends,
     * and the next person to touch indexing would have reasoned from it.
     *
     * Keyed on the registry rather than on today's answer, so it fails in BOTH
     * directions: closing a route again while robots.txt still says everything
     * is indexable fails just as loudly.
     */
    const closed = routes.filter((route) => !seoFor(route).indexable);
    const prose = readFileSync(join(DIST, 'robots.txt'), 'utf8')
      .split('\n')
      .filter((line) => line.startsWith('#'))
      .join(' ');

    if (closed.length === 0) {
      expect(prose, 'robots.txt still claims some route carries noindex').not.toMatch(
        /carr(?:y|ies|ying) noindex/i,
      );
      expect(prose, 'robots.txt does not say the routes are indexable').toMatch(/indexable/i);
    } else {
      expect(prose, 'robots.txt does not mention the routes that carry noindex').toMatch(
        /carr(?:y|ies|ying) noindex/i,
      );
    }
  });

  it('says Canton on every page whose title does', () => {
    /* A title link is made from the title, the main heading and the text near it.
       Eleven pages promised Canton in the title and never said it. */
    for (const route of routes) {
      if (!seoFor(route).title.includes('Canton')) continue;
      const main = /<main[^>]*>([\s\S]*?)<\/main>/.exec(html(route))?.[1] ?? '';
      const text = main
        .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, ' ')
        .replace(/<[^>]*>/g, ' ')
        .replaceAll('Canton Coin', '');
      expect(text, `${route} never says Canton`).toContain('Canton');
    }
  });

  it('shows the trail its structured data gives', () => {
    let trails = 0;
    for (const route of routes) {
      const page = html(route);
      const block = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)?.[1];
      const list = (
        JSON.parse(block!)['@graph'] as {
          '@type': string;
          itemListElement?: { name: string; item: string }[];
        }[]
      ).find((node) => node['@type'] === 'BreadcrumbList');
      const trail = trailOf(route);
      expect(Boolean(list), `${route} breadcrumb`).toBe(Boolean(trail));
      if (!trail) continue;
      trails += 1;
      expect(list!.itemListElement!.map((step) => step.name)).toEqual(trail.map((s) => s.name));
      const shown = /<nav class="dx-trail"[\s\S]*?<\/nav>/.exec(page)?.[0] ?? '';
      for (const step of trail.slice(0, -1))
        expect(shown, route).toContain(`href="${step.href}">${step.name}</a>`);
      for (const step of list!.itemListElement!) {
        const { pathname, hash } = new URL(step.item);
        if (hash) expect(html(pathname), step.item).toContain(`id="${hash.slice(1)}"`);
      }
    }
    expect(trails).toBeGreaterThan(30);
  });

  it('has a page for a missing address, and keeps it out of results', () => {
    const page = readFileSync(join(DIST, '404.html'), 'utf8');
    expect(meta(page, 'name', 'robots')).toBe('noindex');
    expect(page).toContain(`<title>${NOT_FOUND.title}</title>`);
    expect(page).not.toMatch(/rel="canonical"|og:image|ld\+json/);
    expect(readFileSync(join(DIST, 'sitemap.xml'), 'utf8')).not.toContain('/404');
  });

  it('renders no em dash or en dash in any metadata, wherever it sits', () => {
    /* The head AND the structured data, because the JSON-LD sits at the end of
       the body to keep a script block out of the render-blocking head. A check
       that only knew about the head would have stopped covering it the moment
       it moved. */
    for (const route of routes) {
      const page = html(route);
      const head = /<head>([\s\S]*?)<\/head>/.exec(page)?.[1] ?? '';
      expect(head, `${route} head contains a dash`).not.toMatch(/[–—]/);
      const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(page)?.[1];
      if (ld) expect(ld, `${route} structured data contains a dash`).not.toMatch(/[–—]/);
    }
  });
});

describe.skipIf(!built)('sitemap and robots', () => {
  it('lists exactly the indexable routes, each with a lastmod', () => {
    const xml = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
    const expected = INDEXABLE.map((r) => (r.route === '/' ? `${ORIGIN}/` : `${ORIGIN}${r.route}`));
    expect(locs.sort()).toEqual(expected.sort());

    const mods = [...xml.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1]);
    expect(mods.length, 'a url has no lastmod').toBe(locs.length);
    for (const m of mods) expect(m, `lastmod "${m}" is not a date`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('lists no route that carries noindex', () => {
    const xml = readFileSync(join(DIST, 'sitemap.xml'), 'utf8');
    for (const entry of ROUTE_SEO.filter((r) => !r.indexable)) {
      expect(xml, `${entry.route} is noindex and in the sitemap`).not.toContain(
        `${ORIGIN}${entry.route}<`,
      );
    }
  });

  it('allows everything and points at the sitemap', () => {
    const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    /* Nothing is disallowed, and nothing should be: a blocked crawler never
       fetches the page, so it never reads whatever the markup says. That was
       the argument when the app routes were noindex and it still holds now
       that they are not. */
    expect(robots, 'robots.txt disallows a route').not.toMatch(/^Disallow: \S/m);
  });
});
