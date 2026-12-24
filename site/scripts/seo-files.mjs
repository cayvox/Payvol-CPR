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
 * `lastmod` IS READ FROM GIT, the newest commit of what is only this page's (see
 * `page-dates.mjs`). The build clock would restamp every route each time anything
 * shipped and teach a crawler that the dates mean nothing. A page that has no
 * commit yet falls back to today and says so.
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
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pageDates } from './page-dates.mjs';

const SITE = join(dirname(fileURLToPath(import.meta.url)), '..');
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

const today = new Date().toISOString().slice(0, 10);
const dates = pageDates(indexableRoutes().map((r) => r.route));
let fellBack = 0;

function lastmod(route) {
  const day = dates.get(route);
  if (!day) fellBack += 1;
  return day ?? today;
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
    '# Every page here is indexable, and every crawler is welcome, for search and for AI.',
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
