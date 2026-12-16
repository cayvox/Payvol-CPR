/**
 * `sitemap.xml` and `robots.txt`, written after the build from the same
 * registry the pages render from.
 *
 * WHY POST-BUILD RATHER THAN AN ASTRO ENDPOINT. The holding build is the
 * reason. `prune-unreferenced.mjs` deletes every page except the curtain,
 * because everything in `dist` is reachable by URL whether or not anything
 * links to it. An endpoint would emit a sitemap listing all twenty three routes
 * into that same build, and a curtain that publishes a map of the rooms behind
 * it is not a curtain. This script refuses to run under `PAYVOL_HOLDING=1` and
 * removes both files if a previous build left them.
 *
 * `lastmod` IS READ FROM GIT, one commit date per page's own source file. The
 * alternative is the build clock, which would restamp all twenty three routes
 * every time anything shipped and teach a crawler that the dates mean nothing.
 * A file with no commit yet, or a dirty working tree, falls back to today and
 * says so, because a made-up date is worse than a conservative one.
 *
 * ROBOTS ALLOWS EVERYTHING, deliberately, and every route is now indexable.
 * The four `/app` routes were opened up by the maintainer's decision on 2026-09-06
 * (see `AppBase.astro`): they carry no `noindex` and they are in `sitemap.xml`
 * alongside the rest. Disallowing anything here would still be wrong even for a
 * route that was closed again, because a crawler blocked in robots.txt never
 * fetches the page and therefore never reads the tag that closes it, which is
 * the classic way to get a route indexed as a bare URL with no title.
 */
import { writeFileSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = join(SITE, '..');
const DIST = join(SITE, 'dist');
const ORIGIN = 'https://payvol.xyz';

if (!existsSync(DIST)) {
  console.error('seo-files: no dist/. Run the build first.');
  process.exit(1);
}

if (process.env.PAYVOL_HOLDING === '1') {
  for (const file of ['sitemap.xml', 'robots.txt']) {
    const path = join(DIST, file);
    if (existsSync(path)) {
      rmSync(path);
      console.log(`seo-files: removed ${file} from the holding build`);
    }
  }
  console.log('seo-files: holding build, no sitemap and no robots.txt written');
  process.exit(0);
}

/* ── the registry, read from its source ──────────────────────────────────── */

function indexableRoutes() {
  const src = readFileSync(join(SITE, 'src', 'lib', 'seo', 'routes.ts'), 'utf8');
  const body = src.slice(src.indexOf('export const ROUTE_SEO'), src.indexOf('/** Look up by'));
  const out = [];
  for (const block of body.split(/\n {2}\{\n/).slice(1)) {
    const route = /route:\s*'([^']*)'/.exec(block)?.[1];
    const priority = /priority:\s*([0-9.]+)/.exec(block)?.[1];
    const indexable = /indexable:\s*(true|false)/.exec(block)?.[1];
    if (route && priority && indexable === 'true') out.push({ route, priority });
  }
  return out;
}

/** Which source file's history is this route's own. */
function sourceFor(route) {
  const P = 'site/src/pages';
  if (route === '/') return [`${P}/index.astro`];
  if (route === '/products') return [`${P}/products.astro`];
  if (route === '/solutions') return [`${P}/solutions/index.astro`];
  if (route === '/docs') return [`${P}/docs/index.astro`];
  if (route.startsWith('/solutions/')) {
    /* Every solution page renders from one template plus its own entry in the
       content registry, so the later of the two is when this page last moved. */
    return [`${P}/solutions/[solution].astro`, 'site/src/lib/product/solution-content.ts'];
  }
  return [`${P}${route}.astro`];
}

const today = new Date().toISOString().slice(0, 10);
let fellBack = 0;

function lastmod(route) {
  let newest = null;
  for (const file of sourceFor(route)) {
    try {
      const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', file], {
        cwd: ROOT,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (out) {
        const day = out.slice(0, 10);
        if (newest === null || day > newest) newest = day;
      }
    } catch {
      /* not a git checkout, or the file has no history yet */
    }
  }
  if (newest === null) fellBack += 1;
  return newest ?? today;
}

/* ── sitemap ─────────────────────────────────────────────────────────────── */

const routes = indexableRoutes();
if (routes.length === 0) {
  console.error('seo-files: no indexable routes, so the sitemap would be empty.');
  process.exit(1);
}

/** Every route in the sitemap must actually exist in dist. */
const missing = routes.filter(
  (r) => !existsSync(join(DIST, r.route === '/' ? 'index.html' : `${r.route.slice(1)}/index.html`)),
);
if (missing.length > 0) {
  console.error(
    `seo-files: the sitemap would list ${missing.length} route(s) that did not build:\n  ` +
      missing.map((r) => r.route).join('\n  '),
  );
  process.exit(1);
}

const urls = routes
  .map(
    (r) =>
      `  <url>\n` +
      `    <loc>${ORIGIN}${r.route === '/' ? '/' : r.route}</loc>\n` +
      `    <lastmod>${lastmod(r.route)}</lastmod>\n` +
      `    <priority>${Number(r.priority).toFixed(1)}</priority>\n` +
      `  </url>`,
  )
  .join('\n');

writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  'utf8',
);

/* ── robots ──────────────────────────────────────────────────────────────── */

writeFileSync(
  join(DIST, 'robots.txt'),
  [
    'User-agent: *',
    'Allow: /',
    '',
    '# THIS IS THE FILE VISITORS RECEIVE, measured 2026-09-14: the live',
    '# robots.txt at payvol.xyz and www.payvol.xyz over https is this file',
    '# byte for byte, for every user agent tried, and http:// redirects to it.',
    '# The edge adds nothing to the body.',
    '#',
    '# It was not always so. Measured on 2026-09-08 and again on 2026-09-13,',
    '# Cloudflare prepended a managed block to this file: a',
    '# `Content-Signal: search=yes,ai-train=no,use=reference` directive and',
    '# `Disallow: /` for nine AI crawlers that appear nowhere in this source.',
    '# On 2026-09-14 the zone setting was changed from "instruct AI bots to not',
    '# scrape" to "Content Signals Policy", and the block disappeared.',
    '# Cloudflare documents that policy text as displayed for domains that have',
    '# no robots.txt of their own; this origin has one, and nothing was added.',
    '#',
    '# `scripts/robots-drift.mjs` fetches all four forms and reports any line',
    '# the live file carries that this source did not write, so if the edge',
    '# starts adding to this file again it is measured rather than assumed.',
    '#',
    '# Every route this file lists is indexable, including the four /app routes,',
    '# opened up by decision on 2026-09-06 and listed in the sitemap below.',
    '',
    `Sitemap: ${ORIGIN}/sitemap.xml`,
    '',
  ].join('\n'),
  'utf8',
);

console.log(
  `seo-files: sitemap.xml lists ${routes.length} routes` +
    (fellBack > 0
      ? `, ${fellBack} with a fallback lastmod of ${today}`
      : ', every lastmod from git') +
    '; robots.txt allows all and points at it',
);
